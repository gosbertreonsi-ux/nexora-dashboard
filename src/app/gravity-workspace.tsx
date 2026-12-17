'use client';
import {useState,useRef,useEffect} from 'react';
type Status={service:string;database:string;schema:string};
const labels:Record<string,string>={online:'Online',unreachable:'Unreachable',incompatible:'Different service or incompatible version',not_configured:'Not configured',connected:'Connected',unavailable:'Unavailable',unknown:'Unknown',tables_present:'Expected tables present',tables_missing:'Expected tables missing'};
export default function GravityWorkspace({token}:{token:string}){
 const [status,setStatus]=useState<Status|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const active=useRef<AbortController|null>(null);
 useEffect(()=>()=>active.current?.abort(),[]);
 async function check(){
   if(active.current)return;
   const controller=new AbortController();active.current=controller;setBusy(true);setError('');setStatus(null);
   try{
     const response=await fetch('/api/gravity',{method:'POST',headers:{Authorization:'Bearer '+token},cache:'no-store',signal:controller.signal});
     const data=await response.json();
     if(!response.ok)throw new Error(data.error||'Status request failed');
     if(!controller.signal.aborted)setStatus(data);
   }catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Status request failed');}
   finally{if(active.current===controller){active.current=null;if(!controller.signal.aborted)setBusy(false);}}
 }
 return <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 sm:p-6">
 <h2 className="mb-2 text-lg font-semibold">Gravity database status</h2>
 <p className="mb-4 text-sm text-slate-400">Inspect the isolated local status service on port 8081. Database configuration is optional. This checks connectivity and the presence of two expected tables, not enterprise readiness. No database credentials or records enter the dashboard.</p>
 <button className="rounded-lg border border-cyan-700 px-4 py-2 text-sm text-cyan-200 disabled:opacity-40" disabled={busy} onClick={()=>void check()}>{busy?'Checking…':'Check Gravity status'}</button>
 {error&&<p role="alert" className="mt-3 text-sm text-rose-300">{error}</p>}
 {status&&<div className="mt-4 grid gap-3 sm:grid-cols-3" aria-live="polite">{[['Status service',status.service],['PostgreSQL',status.database],['Schema check',status.schema]].map(([label,value])=><div key={label} className="rounded-lg border border-slate-700 p-4"><p className="text-xs text-slate-400">{label}</p><p className="mt-2 text-sm font-medium">{labels[value]||'Unknown'}</p></div>)}</div>}
 <p className="mt-4 text-xs text-slate-500">Read-only status. Enterprise authentication, billing, database migrations and centralized task storage are not enabled.</p>
 </section>;
}
