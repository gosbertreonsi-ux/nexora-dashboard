'use client';
import {useState,useRef,useEffect} from 'react';
import type {RepositorySummary} from './repository-summary';
const button='rounded-lg border border-cyan-700 px-4 py-2 text-sm text-cyan-200 hover:bg-cyan-950 disabled:opacity-40';
export default function RepositoryWorkspace({token,onPlan}:{token:string;onPlan:(goal:string)=>void}){
  const [repository,setRepository]=useState('');
  const [result,setResult]=useState<RepositorySummary|null>(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const active=useRef<AbortController|null>(null);
  useEffect(()=>()=>active.current?.abort(),[]);
  async function load(){
    if(active.current||!repository.trim())return;
    const controller=new AbortController();active.current=controller;setBusy(true);setError('');setResult(null);
    try{
      const response=await fetch('/api/github',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({repository}),cache:'no-store',signal:controller.signal});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||'Repository request failed');
      if(!controller.signal.aborted)setResult(data);
    }catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Request failed');}
    finally{if(active.current===controller){active.current=null;if(!controller.signal.aborted)setBusy(false);}}
  }
  return <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 sm:p-6">
    <h2 className="mb-2 text-lg font-semibold">GitHub integration</h2>
    <p className="mb-4 text-sm text-slate-400">Inspect public repositories using GitHub&apos;s public API. This requires internet access and shares the selected repository name with GitHub. No GitHub token is required. No private repository access or changes are supported.</p>
    <form className="flex flex-wrap gap-2" onSubmit={e=>{e.preventDefault();void load();}}><input className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm" value={repository} onChange={e=>setRepository(e.target.value)} maxLength={220} disabled={busy} aria-label="GitHub repository" placeholder="owner/repository"/><button className={button} disabled={busy||!repository.trim()}>{busy?'Loading…':'Inspect repository'}</button></form>
    {error&&<p role="alert" className="mt-3 text-sm text-rose-300">{error}</p>}
    {result&&<div className="mt-5 space-y-5">
      <div className="rounded-lg border border-slate-700 p-4"><h3 className="break-all font-semibold text-cyan-200">{result.repository.name}</h3><p className="my-2 text-sm text-slate-300">{result.repository.description||'No description'}</p><div className="grid grid-cols-2 gap-2 text-xs text-slate-400"><span>Language: {result.repository.language||'Unknown'}</span><span>Branch: {result.repository.branch}</span><span>Stars: {result.repository.stars}</span><span>Forks: {result.repository.forks}</span><span>Last push: {result.repository.updatedAt||'Unknown'}</span><span>{result.repository.archived?'Archived':'Not archived'}</span></div></div>
      <section><h3 className="mb-2 font-semibold">Recent open issues</h3>{result.issues===null?<p className="text-xs text-amber-300">Issue information unavailable.</p>:result.issues.length===0?<p className="text-xs text-slate-400">No open issues in the returned sample.</p>:result.issues.map(issue=><div key={issue.number} className="border-b border-slate-800 py-2 text-sm">#{issue.number} {issue.title}</div>)}<p className="mt-2 text-xs text-slate-500">Up to 10 issues from the first 30 open entries; pull requests excluded.</p></section>
      <section><h3 className="mb-2 font-semibold">Recent workflow runs</h3>{result.runs===null?<p className="text-xs text-amber-300">Workflow information unavailable.</p>:result.runs.length===0?<p className="text-xs text-slate-400">No workflow runs returned.</p>:result.runs.map(run=><div key={run.id} className="flex flex-wrap justify-between gap-2 border-b border-slate-800 py-2 text-sm"><span>{run.name} · {run.branch}</span><span className="text-slate-400">{run.conclusion||run.status}</span></div>)}</section>
      <p className="text-xs text-slate-400">A review plan includes only summary counts. Issue titles and repository text are not sent to the AI.</p><button className={button} onClick={()=>onPlan('Prepare a manual GitHub repository review checklist. Sample: '+(result.issues===null?'issue data unavailable':result.issues.length+' open issues returned')+'; '+(result.runs===null?'workflow data unavailable':result.runs.length+' recent workflow runs returned, '+result.runs.filter(r=>r.conclusion==='failure').length+' failed')+'. Include checks for CI, issues and documentation.')}>Prepare review plan</button>
    </div>}
  </section>;
}
