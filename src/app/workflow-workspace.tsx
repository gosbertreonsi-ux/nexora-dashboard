'use client';
import {useRef,useEffect,useState} from 'react';
import {workflows,type WorkflowReport,type WorkflowId} from './workflow-definitions';
const button='rounded-lg border border-cyan-700 px-4 py-2 text-sm text-cyan-200 hover:bg-cyan-950 disabled:opacity-40';
export default function WorkflowWorkspace({token,reports,onReport}:{token:string;reports:WorkflowReport[];onReport:(report:WorkflowReport)=>void}){
 const [selected,setSelected]=useState<WorkflowId>('computer-health');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const active=useRef<AbortController|null>(null);
 useEffect(()=>()=>active.current?.abort(),[]);
 const workflow=workflows.find(w=>w.id===selected)!;
 async function run(){
  if(active.current)return;
  const controller=new AbortController();active.current=controller;setBusy(true);setError('');
  try{
   const response=await fetch('/api/workflows',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({id:selected}),cache:'no-store',signal:controller.signal});
   const data=await response.json();
   if(!response.ok)throw new Error(data.error||'Workflow failed');
   if(!controller.signal.aborted)onReport(data as WorkflowReport);
  }catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Workflow failed');}
  finally{if(active.current===controller){active.current=null;if(!controller.signal.aborted)setBusy(false);}}
 }
 return <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 sm:p-6">
  <h2 className="mb-2 text-lg font-semibold">Automated workflows</h2>
  <p className="mb-4 text-sm text-slate-400">Run a fixed sequence of local read-only checks with one request. Review the steps before starting. No background schedule, AI-triggered actions, file changes or application launching.</p>
  <div className="grid gap-3 sm:grid-cols-2">{workflows.map(w=><button key={w.id} aria-pressed={selected===w.id} disabled={busy} onClick={()=>setSelected(w.id)} className={'rounded-lg border p-4 text-left '+(selected===w.id?'border-cyan-500 bg-cyan-950':'border-slate-700')}><strong>{w.title}</strong><p className="mt-1 text-xs text-slate-300">{w.description}</p></button>)}</div>
  <ol className="my-4 list-decimal space-y-1 pl-6 text-sm text-slate-300">{workflow.steps.map(s=><li key={s.id}>{s.label}</li>)}</ol>
  <button className={button} disabled={busy} onClick={()=>void run()}>{busy?'Running checks…':'Run selected workflow'}</button>
  {error&&<p role="alert" className="mt-3 text-sm text-rose-300">{error}</p>}
  <h3 className="mt-6 mb-3 font-semibold">Session reports</h3>
  {!reports.length&&<p className="text-sm text-slate-400">No workflow runs yet.</p>}
  {reports.map((report,i)=><article key={report.startedAt+'-'+i} className="mb-3 rounded-lg border border-slate-700 p-4"><div className="flex flex-wrap justify-between gap-2"><strong>{report.title}</strong><span className={report.status==='passed'?'text-emerald-300':report.status==='attention'?'text-amber-300':'text-rose-300'}>{report.status}</span></div><p className="my-2 text-xs text-slate-400">{new Date(report.finishedAt).toLocaleString()}</p>{report.steps.map(s=><div key={s.id} className="border-t border-slate-800 py-2 text-sm"><span className="font-medium">{s.label} · {s.status}</span><p className="text-xs text-slate-400">{s.detail}</p></div>)}</article>)}
  <p className="mt-4 text-xs text-slate-500">Last ten reports stay in page memory until disconnect or reload. Leaving this tab stops waiting for the response; a running read-only check may finish on the server.</p>
 </section>;
}
