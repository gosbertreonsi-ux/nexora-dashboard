import {workflows,type WorkflowReport,type StepResult,type StepId} from './workflow-definitions';
type Fetcher=typeof fetch;
type Data=Record<string,unknown>;
const record=(value:unknown):Data=>value&&typeof value==='object'&&!Array.isArray(value)?value as Data:{};
const core='http://127.0.0.1:8082';
const gravity='http://127.0.0.1:8081';
const ollama='http://127.0.0.1:11434';
const number=(value:unknown)=>typeof value==='number'&&Number.isFinite(value)?value:null;
const text=(value:unknown)=>typeof value==='string'?value.slice(0,120):'unknown';
export class WorkflowError extends Error{constructor(public status:number,message:string){super(message);}}
async function get(fetcher:Fetcher,url:string,authorization?:string,body?:object){
 const response=await fetcher(url,{method:body?'POST':'GET',headers:{...(authorization?{Authorization:authorization}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(4500)});
 return {ok:response.ok,status:response.status,data:record(await response.json())};
}
export async function authenticateWorkflow(fetcher:Fetcher,auth:string){
 if(!/^Bearer [a-f0-9]{64}$/i.test(auth))throw new WorkflowError(401,'Owner token required');
 const h=await get(fetcher,core+'/health');
 if(!h.ok||h.data.service!=='nexora-jarvis'||h.data.phase!==8||record(h.data.features).tasks!==true||record(h.data.features).nativeExecution!==false)throw new WorkflowError(503,'Compatible local JARVIS unavailable');
 const user=await get(fetcher,core+'/v1/memory',auth);
 if(!user.ok)throw new WorkflowError(user.status===401?401:503,'Local owner authentication failed');
}
async function check(id:StepId,fetcher:Fetcher,auth:string):Promise<Pick<StepResult,'status'|'detail'>>{
 const passed=(detail:string)=>({status:'passed' as const,detail});
 const attention=(detail:string)=>({status:'attention' as const,detail});
 const failed=(detail:string)=>({status:'failed' as const,detail});
 if(id==='resources'||id==='platform'||id==='clock'){
   const res=await get(fetcher,core+'/v1/capabilities/read',auth,{id:'system.'+id});
   if(!res.ok||res.data.id!=='system.'+id||res.data.access!=='read-only')return failed('Diagnostic unavailable');
   const d=record(res.data.result);
   if(id==='resources'){
     const total=number(d.totalMemoryGiB),free=number(d.freeMemoryGiB),cores=number(d.cpuCores);
     if(total===null||free===null||cores===null||total<=0||free<0||free>total||cores<1)return failed('Resource values unavailable');
     const detail=cores+' CPU cores · '+free+' / '+total+' GiB free memory';
     return free/total<0.1?attention(detail+' · low available memory'):passed(detail);
   }
   if(id==='platform')return typeof d.platform==='string'&&typeof d.architecture==='string'?passed(text(d.platform)+' · '+text(d.architecture)):failed('Platform data unavailable');
   return typeof d.isoTime==='string'&&Number.isFinite(Date.parse(d.isoTime))?passed(text(d.localTime)+' · '+text(d.timeZone)):failed('Clock data unavailable');
 }
 if(id==='tasks'){
   const res=await get(fetcher,core+'/v1/tasks',auth);
   return res.ok&&Array.isArray(res.data.tasks)?passed(res.data.tasks.length+' saved task plans; storage readable'):failed('Task storage unavailable');
 }
 if(id==='memory'){
   const res=await get(fetcher,core+'/v1/memory',auth);
   if(!res.ok||typeof res.data.enabled!=='boolean')return failed('Memory status unavailable');
   return res.data.enabled?passed('Optional memory enabled'):passed('Optional memory disabled');
 }
 if(id==='ollama'){
   const res=await get(fetcher,ollama+'/api/tags');
   if(!res.ok||!Array.isArray(res.data.models))return failed('Ollama model inventory unavailable');
   const found=res.data.models.some(item=>record(item).name==='qwen2.5:3b'||record(item).model==='qwen2.5:3b');
   return found?passed('qwen2.5:3b installed; inference not tested'):attention('Ollama reachable; expected qwen2.5:3b model not found');
 }
 const health=await get(fetcher,gravity+'/health');
 if(!health.ok||health.data.service!=='nexora-gravity-status'||health.data.phase!==15||health.data.mode!=='read-only')return failed('Compatible Gravity status service unavailable');
 const res=await get(fetcher,gravity+'/ready');
 const db=record(res.data.database);
 if(res.data.service!=='nexora-gravity-status')return failed('Gravity readiness unavailable');
 if(res.ok&&db.status==='connected'&&db.schema==='tables_present')return passed('Gravity online; expected PostgreSQL tables present');
 if(db.status==='not_configured')return attention('Gravity online; optional PostgreSQL not configured');
 return attention('Gravity online; database or expected tables not ready');
}
export async function runWorkflow(id:unknown,fetcher:Fetcher,auth:string):Promise<WorkflowReport>{
 const workflow=workflows.find(w=>w.id===id);
 if(!workflow)throw new WorkflowError(400,'Unknown workflow');
 await authenticateWorkflow(fetcher,auth);
 const startedAt=new Date().toISOString(),steps:StepResult[]=[];
 for(const step of workflow.steps){
   let result:Pick<StepResult,'status'|'detail'>;
   try{result=await check(step.id,fetcher,auth);}catch{result={status:'failed',detail:'Local service unavailable or timed out'};}
   steps.push({...step,...result});
 }
 return {id:workflow.id,title:workflow.title,startedAt,finishedAt:new Date().toISOString(),status:steps.some(s=>s.status==='failed')?'failed':steps.some(s=>s.status==='attention')?'attention':'passed',steps};
}
