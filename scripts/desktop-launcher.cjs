'use strict';
const {spawn}=require('node:child_process');
const {randomBytes}=require('node:crypto');
const {existsSync}=require('node:fs');
const {join,resolve}=require('node:path');
const {homedir}=require('node:os');
const net=require('node:net');
const {setTimeout:delay}=require('node:timers/promises');

const dashboard=resolve(__dirname,'..');
const baseNames=new Set(['systemroot','windir','systemdrive','path','pathext','comspec','temp','tmp','home','userprofile','appdata','localappdata','programfiles','programfiles(x86)','programw6432','commonprogramfiles','os','processor_architecture','number_of_processors','homedrive','homepath']);
function baseEnvironment(source){
 return Object.fromEntries(Object.entries(source).filter(([key,value])=>baseNames.has(key.toLowerCase())&&typeof value==='string'));
}
function serviceSpecs(root,home,source,token){
 const env=baseEnvironment(source);
 const jarvis=join(home,'nexora-jarvis-secure');
 const gravity=join(home,'nexora-gravity-secure');
 return [
  {name:'JARVIS',port:8082,cwd:jarvis,args:['--import','tsx','src/server/index.ts'],required:['node_modules/tsx/package.json','src/server/index.ts'],env:{...env,PORT:'8082',JARVIS_TOKEN:token,JARVIS_MEMORY_ENABLED:source.JARVIS_MEMORY_ENABLED==='1'?'1':'0',JARVIS_APP_LAUNCH_ENABLED:source.JARVIS_APP_LAUNCH_ENABLED==='1'?'1':'0'},valid:v=>v.service==='nexora-jarvis'&&v.phase===8&&v.implementationPhase>=11&&v.features?.tasks===true&&v.features?.nativeExecution===false,health:'/health'},
  {name:'Gravity',port:8081,cwd:gravity,args:['src/server/local-status.cjs'],required:['node_modules/fastify/package.json','node_modules/pg/package.json','src/server/local-status.cjs'],env:{...env,GRAVITY_STATUS_PORT:'8081',GRAVITY_ACCOUNTS_ENABLED:source.GRAVITY_ACCOUNTS_ENABLED==='1'?'1':'0',GRAVITY_STATUS_DATABASE_URL:source.GRAVITY_STATUS_DATABASE_URL||''},valid:v=>v.service==='nexora-gravity-status'&&v.phase===15&&v.implementationPhase>=16&&v.mode==='read-only',health:'/health'},
  {name:'Dashboard',port:3010,cwd:root,args:['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3010'],required:['node_modules/next/dist/bin/next','.next/BUILD_ID'],env:{...env,NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1',PORT:'3010'},valid:v=>v.service==='nexora-dashboard'&&v.phase===18,health:'/api/desktop-health'}
 ];
}
function assertFiles(specs){
 for(const spec of specs)for(const relative of spec.required){
  if(!existsSync(join(spec.cwd,relative)))throw new Error(spec.name+' is not prepared: missing '+relative+' in '+spec.cwd);
 }
}
function assertFree(port){
 return new Promise((res,rej)=>{
  const socket=net.createConnection({host:'127.0.0.1',port});
  const done=error=>{socket.destroy();error?rej(error):res();};
  socket.once('connect',()=>done(new Error('Port '+port+' is already in use. Stop its existing service manually.')));
  socket.once('error',e=>done(e.code==='ECONNREFUSED'?null:new Error('Cannot check port '+port)));
  socket.setTimeout(1000,()=>done(new Error('Port check timed out: '+port)));
 });
}
async function health(spec,fetcher=fetch){
 const response=await fetcher('http://127.0.0.1:'+spec.port+spec.health,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(1500)});
 return response.ok&&spec.valid(await response.json());
}
async function awaitReady(spec,child,isStopping){
 const deadline=Date.now()+30000;
 while(Date.now()<deadline&&!isStopping()&&child.exitCode===null&&!child.signalCode){
  try{if(await health(spec)&&child.exitCode===null&&!isStopping())return;}catch{}
  await delay(500);
 }
 throw new Error(spec.name+' did not become ready. Check the service output.');
}
function openDesktop(){
 const candidates=[process.env['ProgramFiles(x86)'],process.env.ProgramFiles].filter(Boolean).map(root=>join(root,'Microsoft','Edge','Application','msedge.exe'));
 const browser=candidates.find(existsSync);
 if(!browser){console.log('Open http://127.0.0.1:3010 in your browser.');return;}
 const child=spawn(browser,['--app=http://127.0.0.1:3010'],{shell:false,detached:true,stdio:'ignore',windowsHide:true});
 child.once('error',()=>console.log('Open http://127.0.0.1:3010 in your browser.'));
 child.unref();
}
async function main(){
 if(process.platform!=='win32')throw new Error('This launcher is for Windows.');
 if(Number(process.versions.node.split('.')[0])<22)throw new Error('Node.js 22 or newer is required.');
 const token=randomBytes(32).toString('hex');
 const specs=serviceSpecs(dashboard,homedir(),process.env,token);
 assertFiles(specs);
 for(const spec of specs)await assertFree(spec.port);
 const children=[];
 let stopping=false;
 let failure=false;
 const stop=(failed=false)=>{
  if(failed)failure=true;
  if(stopping)return;
  stopping=true;
  for(const child of children.slice().reverse())if(child.exitCode===null&&!child.signalCode){try{child.kill();}catch{}}
 };
 process.on('SIGINT',()=>stop());
 process.on('SIGTERM',()=>stop());
 try{
  for(const spec of specs){
   if(stopping)break;
   console.log('Starting '+spec.name+' on port '+spec.port+'...');
   const child=spawn(process.execPath,spec.args,{cwd:spec.cwd,env:spec.env,stdio:['ignore','inherit','inherit'],shell:false,windowsHide:true});
   children.push(child);
   child.once('error',()=>{console.error(spec.name+' failed to start.');stop(true);});
   child.once('exit',(code,signal)=>{if(!stopping){console.error(spec.name+' exited unexpectedly ('+(code??signal)+').');stop(true);}});
   await awaitReady(spec,child,()=>stopping);
   console.log(spec.name+' ready.');
  }
  if(!stopping){
   try{
    const response=await fetch('http://127.0.0.1:11434/api/tags',{redirect:'error',signal:AbortSignal.timeout(1500)});
    const data=await response.json();
    console.log(response.ok&&Array.isArray(data.models)&&data.models.some(m=>m.name==='qwen2.5:3b'||m.model==='qwen2.5:3b')?'Ollama model available (inference not verified).':'Ollama model not ready; start Ollama separately.');
   }catch{console.log('Ollama unavailable; start Ollama separately.');}
   console.log('\nNexora is ready: http://127.0.0.1:3010');
   console.log('Local owner token (enter in Nexora; never share): '+token);
   console.log('Keep this console open. Press Ctrl+C to stop Nexora services.\n');
   if(!stopping)openDesktop();
   while(!stopping)await delay(250);
  }
 }catch(e){if(!stopping)console.error(e instanceof Error?e.message:'Nexora launch failed');stop(true);}
 finally{
  stop();
  await Promise.all(children.map(child=>child.exitCode!==null||child.signalCode?Promise.resolve():new Promise(res=>{const timer=setTimeout(res,3000);child.once('close',()=>{clearTimeout(timer);res();});})));
  if(failure)process.exitCode=1;
 }
}
if(require.main===module)main().catch(e=>{console.error(e instanceof Error?e.message:'Nexora launch failed');process.exitCode=1;});
module.exports={baseEnvironment,serviceSpecs,assertFree,health};
