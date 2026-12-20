import {NextRequest,NextResponse} from 'next/server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const hosts=new Set(['localhost:3010','127.0.0.1:3010']);
const reply=(value:unknown,status=200)=>NextResponse.json(value,{status,headers:{'Cache-Control':'no-store'}});
const core='http://127.0.0.1:8081';
export async function POST(request:NextRequest){
 const host=request.headers.get('host')||'';
 if(!hosts.has(host)||request.headers.get('origin')!=='http://'+host||(request.headers.has('x-forwarded-host')&&request.headers.get('x-forwarded-host')!==host))return reply({error:'Local dashboard required'},403);
 let input:Record<string,unknown>;
 try{const declared=request.headers.get('content-length');if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>2048))return reply({error:'Request too large'},413);const raw=await request.text();if(Buffer.byteLength(raw)>2048)return reply({error:'Request too large'},413);const parsed:unknown=JSON.parse(raw);if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw new Error();input=parsed as Record<string,unknown>;}catch{return reply({error:'Invalid request'},400);}
 const authorization=request.headers.get('authorization')||'';
 if(input.operation!=='login'&&!/^Bearer [a-f0-9]{64}$/.test(authorization))return reply({error:'Account session required'},401);
 let path:string,method='GET',body:unknown;
 switch(input.operation){
 case 'login':path='/login';method='POST';body={username:input.username,password:input.password};break;
 case 'me':path='/me';break;
 case 'list':path='/members';break;
 case 'create':path='/members';method='POST';body={username:input.username,password:input.password};break;
 case 'disable':path='/disable';method='POST';body={id:input.id};break;
 case 'logout':path='/logout';method='POST';break;
 default:return reply({error:'Unsupported account operation'},400);
 }
 try{
  const health=await fetch(core+'/health',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(3000)});
  const state=await health.json();
  if(!health.ok||state.service!=='nexora-gravity-status'||state.phase!==15||state.implementationPhase!==16||state.accounts!==true)return reply({error:'Start Gravity with local accounts enabled'},503);
  const result=await fetch(core+'/v1/accounts'+path,{method,headers:{...(input.operation==='login'?{}:{Authorization:authorization}),...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
  return reply(await result.json(),result.status);
 }catch{return reply({error:'Local account service unavailable'},503);}
}
