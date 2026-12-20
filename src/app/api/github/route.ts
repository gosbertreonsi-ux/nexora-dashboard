import {NextRequest,NextResponse} from 'next/server';
import {parseRepository,summarizeRepository} from '../../repository-summary';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const hosts=new Set(['localhost:3010','127.0.0.1:3010']);
const reply=(value:unknown,status=200)=>NextResponse.json(value,{status,headers:{'Cache-Control':'no-store'}});
let active=false;
let lastRequest=0;
async function github(path:string){
  const result=await fetch('https://api.github.com'+path,{method:'GET',headers:{Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'Nexora-Local-Workspace'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(!result.ok)return {status:result.status,data:null};
  return {status:result.status,data:await result.json() as unknown};
}
export async function POST(request:NextRequest){
  const host=request.headers.get('host')||'';
  const origin=request.headers.get('origin')||'';
  if(!hosts.has(host)||origin!=='http://'+host||(request.headers.has('x-forwarded-host')&&request.headers.get('x-forwarded-host')!==host))return reply({error:'Local dashboard required'},403);
  const authorization=request.headers.get('authorization')||'';
  if(!/^Bearer [a-f0-9]{64}$/i.test(authorization))return reply({error:'Connect JARVIS first'},401);
  let input:unknown;
  try{const declared=request.headers.get('content-length');if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>1024))return reply({error:'Request too large'},413);const raw=await request.text();if(Buffer.byteLength(raw)>1024)return reply({error:'Request too large'},413);input=JSON.parse(raw);}catch{return reply({error:'Invalid request'},400);}
  const selected=parseRepository(input&&typeof input==='object'&&'repository' in input?input.repository:null);
  if(!selected)return reply({error:'Enter owner/repository or a GitHub repository URL'},400);
  try{
    const health=await fetch('http://127.0.0.1:8082/health',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(3000)});
    const state=await health.json();
    if(!health.ok||state.service!=='nexora-jarvis'||state.phase!==8||state.features?.tasks!==true)return reply({error:'Start the compatible local JARVIS core'},503);
    const auth=await fetch('http://127.0.0.1:8082/v1/memory',{headers:{Authorization:authorization},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(3000)});
    if(!auth.ok)return reply({error:'Local authentication failed'},auth.status===401?401:503);
  }catch{return reply({error:'Local core unavailable'},503);}
  if(active||Date.now()-lastRequest<5000)return reply({error:'Please allow five seconds between repository requests'},429);
  active=true;lastRequest=Date.now();
  try{
    const prefix='/repos/'+encodeURIComponent(selected.owner)+'/'+encodeURIComponent(selected.repo);
    const repository=await github(prefix);
    if(repository.status===404)return reply({error:'Public repository not found. Private repositories are not supported yet.'},404);
    if(repository.status===403||repository.status===429)return reply({error:'GitHub request limit or access restriction reached'},429);
    if(!repository.data)return reply({error:'GitHub repository service unavailable'},503);
    const [issues,runs]=await Promise.allSettled([github(prefix+'/issues?state=open&per_page=30'),github(prefix+'/actions/runs?per_page=10')]);
    const read=(r:PromiseSettledResult<{status:number;data:unknown}>)=>r.status==='fulfilled'?r.value.data:null;
    return reply(summarizeRepository(repository.data,read(issues),read(runs)));
  }catch{return reply({error:'GitHub connection failed or timed out'},503);}
  finally{active=false;}
}
