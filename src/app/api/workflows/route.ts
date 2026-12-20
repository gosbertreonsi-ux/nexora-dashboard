import {NextRequest,NextResponse} from 'next/server';
import {runWorkflow,WorkflowError} from '../../workflow-runner';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const hosts=new Set(['localhost:3010','127.0.0.1:3010']);
const response=(value:unknown,status=200)=>NextResponse.json(value,{status,headers:{'Cache-Control':'no-store'}});
let active=false;
export async function POST(request:NextRequest){
 const host=request.headers.get('host')||'';
 if(!hosts.has(host)||request.headers.get('origin')!=='http://'+host||(request.headers.has('x-forwarded-host')&&request.headers.get('x-forwarded-host')!==host))return response({error:'Local dashboard required'},403);
 const auth=request.headers.get('authorization')||'';
 if(!/^Bearer [a-f0-9]{64}$/i.test(auth))return response({error:'Owner token required'},401);
 let input:unknown;
 try{const declared=request.headers.get('content-length');if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>1024))return response({error:'Request too large'},413);const raw=await request.text();if(Buffer.byteLength(raw)>1024)return response({error:'Request too large'},413);input=JSON.parse(raw);}catch{return response({error:'Invalid request'},400);}
 if(!input||typeof input!=='object'||!('id' in input))return response({error:'Unknown workflow'},400);
 if(active)return response({error:'A workflow is already running'},429);
 active=true;
 try{return response(await runWorkflow(input.id,fetch,auth));}
 catch(e){return response({error:e instanceof WorkflowError?e.message:'Local workflow unavailable'},e instanceof WorkflowError?e.status:503);}
 finally{active=false;}
}
