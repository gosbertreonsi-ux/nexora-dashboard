import {NextRequest,NextResponse} from 'next/server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const hosts=new Set(['localhost:3010','127.0.0.1:3010']);
const response=(value:unknown,status=200)=>NextResponse.json(value,{status,headers:{'Cache-Control':'no-store'}});
const local={cache:'no-store' as const,redirect:'error' as const};
export async function POST(request:NextRequest){
 const host=request.headers.get('host')||'';
 if(!hosts.has(host)||request.headers.get('origin')!=='http://'+host||(request.headers.has('x-forwarded-host')&&request.headers.get('x-forwarded-host')!==host))return response({error:'Local dashboard required'},403);
 const authorization=request.headers.get('authorization')||'';
 if(!/^Bearer [a-f0-9]{64}$/i.test(authorization))return response({error:'Connect JARVIS first'},401);
 try{
   const health=await fetch('http://127.0.0.1:8082/health',{...local,signal:AbortSignal.timeout(3000)});
   const state=await health.json();
   if(!health.ok||state.service!=='nexora-jarvis'||state.phase!==8||state.features?.tasks!==true)return response({error:'Start the compatible local JARVIS core'},503);
   const auth=await fetch('http://127.0.0.1:8082/v1/memory',{...local,headers:{Authorization:authorization},signal:AbortSignal.timeout(3000)});
   if(!auth.ok)return response({error:'Local authentication failed'},auth.status===401?401:503);
 }catch{return response({error:'Local JARVIS unavailable'},503);}
 try{
   // No JARVIS credentials are forwarded to Gravity.
   const health=await fetch('http://127.0.0.1:8081/health',{...local,signal:AbortSignal.timeout(3000)});
   const state=await health.json();
   if(!health.ok||state.service!=='nexora-gravity-status'||state.phase!==15||state.mode!=='read-only')return response({service:'incompatible',database:'unknown',schema:'unknown'});
   const ready=await fetch('http://127.0.0.1:8081/ready',{...local,signal:AbortSignal.timeout(6000)});
   const result=await ready.json();
   if(![200,503].includes(ready.status)||result.service!=='nexora-gravity-status')return response({service:'online',database:'unknown',schema:'unknown'});
   const database=['not_configured','connected','unavailable'].includes(result.database?.status)?result.database.status:'unknown';
   const schema=['tables_present','tables_missing'].includes(result.database?.schema)?result.database.schema:'unknown';
   return response({service:'online',database,schema});
 }catch{return response({service:'unreachable',database:'unknown',schema:'unknown'});}
}
