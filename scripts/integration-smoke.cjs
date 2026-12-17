'use strict';
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {createServer}=require('node:http');
const {randomBytes}=require('node:crypto');
const {mkdtempSync,rmSync,existsSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join,resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
const {setTimeout:delay}=require('node:timers/promises');
const {assertFree,baseEnvironment}=require('./desktop-launcher.cjs');
const dashboard=resolve(__dirname,'..');
const origin='http://127.0.0.1:3010';
const token=randomBytes(32).toString('hex');
const password=randomBytes(24).toString('hex');
const memberPassword=randomBytes(24).toString('hex');
const children=[];
let fixture,server;
const env=baseEnvironment(process.env);
function start(name,args,cwd,extra={}){
 const child=spawn(process.execPath,args,{cwd,env:{...env,...extra},stdio:['ignore','inherit','inherit'],shell:false});
 child.once('error',()=>console.error(name+' process failed to start'));
 children.push(child);
 return child;
}
function ended(child){return child.exitCode!==null||child.signalCode!==null;}
function waitExit(child){return new Promise((ok,fail)=>{
 child.once('error',fail);child.once('exit',code=>code===0?ok():fail(new Error('Fixture initialization failed')));
});}
async function ready(child,url,service){
 const deadline=Date.now()+35000;
 while(Date.now()<deadline&&!ended(child)){
  try{const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(1500)});if(r.ok&&(await r.json()).service===service)return;}catch{}
  await delay(300);
 }
 throw Error('Service not ready: '+service);
}
function mockOllama(){
 return new Promise((ok,fail)=>{
  server=createServer(async(req,res)=>{
   res.setHeader('Content-Type','application/json');
   try{
    if(req.method==='GET'&&req.url==='/api/tags'){res.end(JSON.stringify({models:[{name:'qwen2.5:3b'}]}));return;}
    if(req.method!=='POST'||req.url!=='/api/chat'){res.statusCode=404;res.end('{}');return;}
    let raw='';
    for await(const chunk of req){raw+=chunk;if(raw.length>65536){res.statusCode=413;res.end('{}');return;}}
    const input=JSON.parse(raw);
    assert.equal(input.model,'qwen2.5:3b');
    assert.equal(req.headers.authorization,undefined);
    const content=input.format?JSON.stringify({steps:[{title:'Review test',description:'Read test results',successCriteria:'Results reviewed'}]}):'Mock local AI response';
    res.end(JSON.stringify({message:{content}}));
   }catch{res.statusCode=400;res.end('{}');}
  });
  server.once('error',fail);server.listen(11434,'127.0.0.1',ok);
 });
}
async function post(path,payload,auth,expected=200,requestOrigin=origin){
 const response=await fetch(origin+path,{method:'POST',headers:{Origin:requestOrigin,'Content-Type':'application/json',...(auth?{Authorization:'Bearer '+auth}:{})},body:JSON.stringify(payload),redirect:'error',signal:AbortSignal.timeout(20000)});
 const data=await response.json();
 assert.equal(response.status,expected,path+' '+(payload.operation||payload.id||''));
 return data;
}
async function main(){
 if(process.env.CI!=='true'||process.env.NEXORA_ISOLATED_E2E!=='1')throw Error('This fixture suite runs only in an explicitly isolated CI job; do not run against existing services.');
 const jarvis=resolve(process.argv[2]||'');
 const gravity=resolve(process.argv[3]||'');
 for(const file of [join(jarvis,'src/server/index.ts'),join(gravity,'src/server/local-status.cjs'),join(dashboard,'.next/BUILD_ID')])assert.ok(existsSync(file),'Missing prepared fixture '+file);
 for(const port of [8082,8081,3010,11434])await assertFree(port);
 fixture=mkdtempSync(join(tmpdir(),'nexora-e2e-'));
 await mockOllama();
 const init=start('Fixture admin',[join(gravity,'src/server/init-accounts.cjs')],fixture,{GRAVITY_ADMIN_USERNAME:'testadmin',GRAVITY_ADMIN_PASSWORD:password});
 await waitExit(init);
 const j=start('JARVIS',['--import',pathToFileURL(join(jarvis,'node_modules/tsx/dist/loader.mjs')).href,join(jarvis,'src/server/index.ts')],fixture,{PORT:'8082',JARVIS_TOKEN:token,JARVIS_MEMORY_ENABLED:'1',JARVIS_APP_LAUNCH_ENABLED:'0'});
 await ready(j,'http://127.0.0.1:8082/health','nexora-jarvis');
 const g=start('Gravity',[join(gravity,'src/server/local-status.cjs')],fixture,{GRAVITY_STATUS_PORT:'8081',GRAVITY_STATUS_DATABASE_URL:'',GRAVITY_ACCOUNTS_ENABLED:'1'});
 await ready(g,'http://127.0.0.1:8081/health','nexora-gravity-status');
 const d=start('Dashboard',[join(dashboard,'node_modules/next/dist/bin/next'),'start','--hostname','127.0.0.1','--port','3010'],dashboard,{NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1'});
 await ready(d,origin+'/api/desktop-health','nexora-dashboard');
 const jar=(operation,params={},expected=200,auth=token)=>post('/api/jarvis',{operation,...params},auth,expected);
 const acc=(operation,params={},auth,expected=200)=>post('/api/accounts',{operation,...params},auth,expected);
 await post('/api/jarvis',{operation:'connect'},undefined,401);
 await post('/api/jarvis',{operation:'connect'},token,403,'https://example.invalid');
 await jar('connect',{},401,'b'.repeat(64));
 assert.equal((await jar('connect')).tasks.length,0);
 console.log('PASS: owner authentication and origin rejection');
 assert.equal((await jar('ask',{question:'Fixture question',remember:true})).text,'Mock local AI response');
 assert.equal((await jar('memory')).messages,2);
 const plan=(await jar('plan',{goal:'Review fixtures'})).plan;
 assert.equal(plan.executionEnabled,false);
 let task=await jar('save',{plan},201);
 assert.equal(task.status,'draft');
 task=await jar('transition',{id:task.id,action:'approve',expectedVersion:task.version});
 task=await jar('transition',{id:task.id,action:'start',expectedVersion:task.version});
 task=await jar('transition',{id:task.id,action:'complete-step',stepId:1,expectedVersion:task.version});
 assert.equal(task.status,'completed');
 await jar('remove',{id:task.id,version:task.version});
 assert.equal((await jar('tasks')).tasks.length,0);
 await jar('clear-memory');
 assert.equal((await jar('memory')).messages,0);
 console.log('PASS: mocked AI, planner, memory and task lifecycle');
 assert.equal((await jar('apps')).enabled,false);
 await jar('prepare-app',{appId:'notepad'},403);
 const gravityStatus=await post('/api/gravity',{},token);
 assert.equal(gravityStatus.service,'online');
 assert.equal(gravityStatus.database,'not_configured');
 const diagnostics=await post('/api/workflows',{id:'computer-health'},token);
 assert.equal(diagnostics.steps.length,3);
 assert.ok(diagnostics.steps.every(s=>s.status!=='failed'));
 const readiness=await post('/api/workflows',{id:'workspace-readiness'},token);
 assert.equal(readiness.status,'attention');
 assert.equal(readiness.steps.find(s=>s.id==='ollama').status,'passed');
 console.log('PASS: safe diagnostics, workflow and Gravity status');
 const admin=await acc('login',{username:'testadmin',password});
 assert.equal(admin.user.role,'admin');
 const member=await acc('create',{username:'testmember',password:memberPassword},admin.token,201);
 const session=await acc('login',{username:'testmember',password:memberPassword});
 assert.equal(session.user.role,'member');
 await acc('list',{},session.token,403);
 await jar('connect',{},401,session.token);
 await acc('me',{},token,401);
 await acc('disable',{id:member.id},admin.token);
 await acc('me',{},session.token,401);
 await acc('logout',{},admin.token);
 await acc('me',{},admin.token,401);
 console.log('PASS: account isolation, RBAC and session revocation');
 console.log('INTEGRATION PASS (mock Ollama, no real PostgreSQL, no Windows GUI)');
}
async function cleanup(){
 for(const child of children.slice().reverse()){
  if(!ended(child)&&child.pid){
   const done=new Promise(ok=>{const timeout=setTimeout(ok,3000);child.once('close',()=>{clearTimeout(timeout);ok();});});
   try{child.kill();}catch{}
   await done;
   if(!ended(child)){try{child.kill('SIGKILL');}catch{}}
  }
 }
 if(server){server.closeAllConnections();await new Promise(ok=>server.close(ok));}
 if(fixture)rmSync(fixture,{recursive:true,force:true});
}
main().catch(e=>{console.error(e instanceof Error?e.message:'Integration failed');process.exitCode=1;}).finally(cleanup).catch(()=>{console.error('Fixture cleanup failed');process.exitCode=1;});
