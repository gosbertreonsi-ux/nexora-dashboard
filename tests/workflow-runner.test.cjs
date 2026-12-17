const test=require('node:test');
const assert=require('node:assert/strict');
const ts=require('typescript');
const fs=require('node:fs');
const path=require('node:path');
const cache={};
function load(name){
 if(cache[name])return cache[name];
 const source=fs.readFileSync(path.join(__dirname,'../src/app/'+name+'.ts'),'utf8');
 const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
 const compiled={exports:{}};
 new Function('module','exports','require',js)(compiled,compiled.exports,id=>load(id.replace('./','')));
 return cache[name]=compiled.exports;
}
const {runWorkflow}=load('workflow-runner');
const auth='Bearer '+'a'.repeat(64);
const response=(data,status=200)=>new Response(JSON.stringify(data),{status});
function fake(calls,denied=false){
 return async(url,init)=>{
  calls.push({url,init});
  if(url.endsWith(':8082/health'))return response({service:'nexora-jarvis',phase:8,features:{tasks:true,nativeExecution:false}});
  if(url.endsWith('/v1/memory'))return denied?response({},401):response({enabled:false,messages:0});
  if(url.endsWith('/v1/tasks'))return response({tasks:[{goal:'private'}]});
  if(url.endsWith('/api/tags'))return response({models:[{name:'qwen2.5:3b'}]});
  if(url.endsWith(':8081/health'))return response({service:'nexora-gravity-status',phase:15,mode:'read-only'});
  if(url.endsWith('/ready'))return response({service:'nexora-gravity-status',database:{status:'not_configured'}},503);
  throw Error('unexpected request');
 };
}
test('workflow checks fixed endpoints in sequence and does not forward token outside JARVIS',async()=>{
 const calls=[];
 const report=await runWorkflow('workspace-readiness',fake(calls),auth);
 assert.equal(report.status,'attention');assert.equal(report.steps.length,4);assert.equal(report.steps[2].status,'passed');
 assert.ok(!JSON.stringify(report).includes('private'));
 for(const call of calls){assert.equal(call.init.redirect,'error');if(!call.url.includes(':8082'))assert.equal(call.init.headers.Authorization,undefined);}
 assert.deepEqual(calls.map(c=>c.url),['http://127.0.0.1:8082/health','http://127.0.0.1:8082/v1/memory','http://127.0.0.1:8082/v1/tasks','http://127.0.0.1:8082/v1/memory','http://127.0.0.1:11434/api/tags','http://127.0.0.1:8081/health','http://127.0.0.1:8081/ready']);
});
test('unknown workflow and unauthorized token cannot start checks',async()=>{
 const calls=[];
 await assert.rejects(runWorkflow('arbitrary',fake(calls),auth),e=>e.status===400);assert.equal(calls.length,0);
 await assert.rejects(runWorkflow('computer-health',fake(calls,true),auth),e=>e.status===401);assert.equal(calls.length,2);
});
test('unavailable diagnostics are reported rather than invented',async()=>{
 const calls=[];
 const report=await runWorkflow('computer-health',fake(calls),auth);
 assert.equal(report.status,'failed');assert.ok(report.steps.every(s=>s.status==='failed'));
});
