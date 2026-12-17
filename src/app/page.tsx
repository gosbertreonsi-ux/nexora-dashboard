'use client';

import { useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import VoiceNavigator from './voice-navigator';
import type {VoiceCommand} from './voice-command';
import ProjectWorkspace from './project-workspace';
import RepositoryWorkspace from './repository-workspace';
import GravityWorkspace from './gravity-workspace';
import WorkflowWorkspace from './workflow-workspace';
import type {WorkflowReport} from './workflow-definitions';
import type { Inventory } from './workspace-inventory';
import { Cpu, MessageSquare, ListChecks, Database, ShieldCheck } from 'lucide-react';

type Step = {id:number;title:string;description:string;successCriteria:string;status:string};
type Plan = {goal:string;status:string;steps:Step[];executionEnabled:false};
type Task = Plan & {id:string;version:number;completionSource:string};
type Tab = 'chat'|'plan'|'tasks'|'memory'|'system'|'apps'|'projects'|'integrations'|'gravity'|'workflows';
type AppItem = {id:string;label:string;description:string};
type AppTicket = {ticketId:string;appId:string;label:string;expiresAt:string};
type AppStatus = {enabled:boolean;applications:AppItem[];recent:{appId:string;status:string;timestamp:string}[]};
type Capability = {id:string;label:string;description:string;available:boolean;access:string};
type Reply = {error?:string;text?:string;tasks?:Task[];plan?:Plan;enabled?:boolean;messages?:number;capabilities?:Capability[];result?:Record<string,unknown>;applications?:AppItem[];recent?:AppStatus['recent'];ticketId?:string;appId?:string;label?:string;expiresAt?:string};

const panel = 'rounded-xl border border-slate-800 bg-slate-900/70 p-4 sm:p-6';
const field = 'w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm focus:border-cyan-500 focus:outline-none';
const button = 'rounded-lg border border-cyan-700 px-4 py-2 text-sm font-medium text-cyan-200 hover:bg-cyan-950 disabled:opacity-40 disabled:cursor-not-allowed';
const tabs: {id:Tab;label:string;icon:typeof Cpu}[] = [
  {id:'chat',label:'AI chat',icon:MessageSquare},{id:'plan',label:'Planner',icon:Cpu},
  {id:'tasks',label:'Tasks',icon:ListChecks},{id:'memory',label:'Memory',icon:Database},{id:'system',label:'System',icon:ShieldCheck},{id:'apps',label:'Applications',icon:Cpu},{id:'projects',label:'Projects',icon:ListChecks},{id:'integrations',label:'Integrations',icon:Database},{id:'gravity',label:'Gravity',icon:Database},{id:'workflows',label:'Workflows',icon:ListChecks}
];

export default function Dashboard() {
  const actionLock=useRef(false);
  const voiceTicket=useRef<AppTicket|null>(null);
  const [reports,setReports]=useState<WorkflowReport[]>([]);
  const [inventory,setInventory] = useState<Inventory|null>(null);
  const [token,setToken] = useState('');
  const [connected,setConnected] = useState(false);
  const [tab,setTab] = useState<Tab>('chat');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const [question,setQuestion] = useState('');
  const [remember,setRemember] = useState(false);
  const [messages,setMessages] = useState<{role:'user'|'assistant';text:string}[]>([]);
  const [goal,setGoal] = useState('');
  const [draft,setDraft] = useState<Plan|null>(null);
  const [tasks,setTasks] = useState<Task[]>([]);
  const [capabilities,setCapabilities] = useState<Capability[]>([]);
  const [diagnostic,setDiagnostic] = useState<{label:string;result:Record<string,unknown>}|null>(null);
  const [apps,setApps] = useState<AppStatus|null>(null);
  const [ticket,setTicket] = useState<AppTicket|null>(null);
  const [memory,setMemory] = useState<{enabled:boolean;messages:number}|null>(null);

  async function call(operation:string, data:Record<string,unknown> = {}):Promise<Reply> {
    const response = await fetch('/api/jarvis',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({operation,...data}),cache:'no-store'});
    const payload = await response.json() as Reply;
    if (!response.ok) throw new Error(payload.error || payload.text || 'Request failed');
    return payload;
  }
  async function run(work:()=>Promise<void>) {
    if (actionLock.current) return;
    actionLock.current=true;setBusy(true);setError('');setNotice('');
    try { await work(); } catch(e) { setError(e instanceof Error ? e.message : 'Request failed'); }
    finally { actionLock.current=false;setBusy(false); }
  }
  function connect(e:FormEvent) {
    e.preventDefault();
    void run(async()=>{const result=await call('connect');setTasks(result.tasks || []);setConnected(true);setNotice('Authenticated local core connected.');});
  }
  function disconnect() {
    voiceTicket.current=null;
    setConnected(false);setReports([]);setInventory(null);setToken('');setMessages([]);setQuestion('');setRemember(false);
    setGoal('');setDraft(null);setTasks([]);setMemory(null);setCapabilities([]);setDiagnostic(null);setApps(null);setTicket(null);setError('');setNotice('');
  }
  async function refreshTasks() {const result=await call('tasks');setTasks(result.tasks||[]);}
  async function refreshApps() {const result=await call('apps');setApps({enabled:result.enabled===true,applications:result.applications||[],recent:result.recent||[]});}
  async function refreshCapabilities() {const result=await call('capabilities');setCapabilities(result.capabilities||[]);}
  async function refreshMemory() {const result=await call('memory');setMemory({enabled:result.enabled===true,messages:result.messages||0});}

  async function handleVoice(command:VoiceCommand,signal:AbortSignal,allowApps:boolean):Promise<string>{
    if(!connected||signal.aborted)return 'Navigator is not connected.';
    if(actionLock.current)return 'Another operation is running. Try again.';
    if(command.kind==='help')return 'Say Jarvis show projects, show tasks, system status, current time, read my tasks, run computer health, run Nexora readiness, ask followed by a question, or make a plan for a goal. Say Jarvis stop listening to end the session.';
    if(command.kind==='unknown')return 'I did not recognize a supported command. Say Jarvis help, or Jarvis ask followed by a question.';
    actionLock.current=true;setBusy(true);setError('');setNotice('');
    try{
      if(command.kind==='navigate'){
        setTab(command.tab);
        if(command.tab==='tasks')await refreshTasks();
        if(command.tab==='memory')await refreshMemory();
        if(command.tab==='system')await refreshCapabilities();
        if(command.tab==='apps')await refreshApps();
        return 'Showing '+(tabs.find(t=>t.id===command.tab)?.label||command.tab)+'.';
      }
      if(command.kind==='ask'){
        setTab('chat');
        const result=await call('ask',{question:command.text,remember:false});
        const answer=result.text||'No answer returned.';
        if(!signal.aborted)setMessages(prev=>[...prev,{role:'user' as const,text:command.text},{role:'assistant' as const,text:answer}].slice(-40));
        return answer;
      }
      if(command.kind==='plan'){
        setTab('plan');setGoal(command.text);setDraft(null);
        const result=await call('plan',{goal:command.text});
        if(!result.plan)throw Error('No draft plan returned');
        if(!signal.aborted)setDraft(result.plan);
        return 'Draft plan ready. '+result.plan.steps.map(s=>s.id+'. '+s.title).join('. ')+'. This is a draft, not executed work.';
      }
      if(command.kind==='tasks'){
        const result=await call('tasks');const items=result.tasks||[];
        setTasks(items);setTab('tasks');
        return 'You have '+items.length+' saved plans, including '+items.filter(t=>t.status==='in_progress').length+' in progress.';
      }
      if(command.kind==='status'||command.kind==='time'){
        const capabilityId=command.kind==='status'?'system.resources':'system.clock';
        const result=await call('diagnostics',{capabilityId});
        const d=result.result||{};setTab('system');setDiagnostic({label:command.kind==='status'?'System resources':'Local clock',result:d});
        return command.kind==='status'?'Computer reports '+String(d.cpuCores??'unknown')+' CPU cores and '+String(d.freeMemoryGiB??'unknown')+' gigabytes of available memory.':'Local time is '+String(d.localTime??'unavailable')+'.';
      }
      if(command.kind==='workflow'){
        setTab('workflows');
        const response=await fetch('/api/workflows',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({id:command.id}),cache:'no-store',signal});
        const report=await response.json() as WorkflowReport&{error?:string};
        if(!response.ok)throw Error(report.error||'Workflow failed');
        if(!signal.aborted)setReports(previous=>[report,...previous].slice(0,10));
        return report.title+' finished with status '+report.status+'. '+report.steps.map(s=>s.label+': '+s.status+'. '+s.detail).join('. ');
      }
      if(command.kind==='cancel'){
        const current=voiceTicket.current;voiceTicket.current=null;
        if(!current)return 'No voice launch request is pending.';
        await call('cancel-app',{ticketId:current.ticketId});setTicket(null);
        return 'Launch request cancelled.';
      }
      if(command.kind==='app-request'||command.kind==='app-confirm'){
        if(!allowApps)return 'Voice application launching is disabled for this session.';
        const appId=command.appId;
        if(command.kind==='app-request'){
          voiceTicket.current=null;setTicket(null);
          const result=await call('prepare-app',{appId});
          if(!result.ticketId||!result.expiresAt||result.appId!==appId||!result.label)throw Error('Invalid application ticket');
          if(signal.aborted){await call('cancel-app',{ticketId:result.ticketId});return 'Request cancelled.';}
          const pending={ticketId:result.ticketId,appId,label:result.label,expiresAt:result.expiresAt};
          voiceTicket.current=pending;setTicket(pending);setTab('apps');
          return 'To open '+result.label+', say Jarvis confirm open '+appId+'. Confirmation expires in thirty seconds.';
        }
        const pending=voiceTicket.current;
        if(!pending||pending.appId!==appId||Date.parse(pending.expiresAt)<=Date.now()){voiceTicket.current=null;return 'No matching unexpired voice launch request. Ask to open the app first.';}
        voiceTicket.current=null;setTicket(null);
        if(signal.aborted)return 'Navigator stopped.';
        const result=await call('confirm-app',{ticketId:pending.ticketId,approved:true});
        return result.text||'Windows launch requested.';
      }
      return 'Command unavailable.';
    }catch(e){const message=e instanceof Error?e.message:'Request failed';if(!signal.aborted)setError(message);return 'Request failed. '+message;}
    finally{actionLock.current=false;setBusy(false);}
  }

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-4 py-6 sm:px-8">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div className="flex items-center gap-3"><Cpu className="h-9 w-9 text-cyan-400"/><div><h1 className="font-mono text-xl font-bold tracking-widest text-cyan-300">NEXORA / JARVIS</h1><p className="text-xs text-slate-400">LOCAL INTELLIGENCE WORKSPACE · HANDS-FREE PREVIEW</p></div></div>
        <div className="flex items-center gap-2 text-xs"><Link href="/accounts" className={button}>Accounts</Link><ShieldCheck className="h-5 w-5 text-cyan-400"/>{connected?'Authenticated':'Disconnected'}{connected&&<button className={button} disabled={busy} onClick={disconnect}>Disconnect</button>}</div>
      </header>
      {!connected ? <section className={panel+' mx-auto max-w-lg'}>
        <h2 className="mb-2 text-lg font-semibold">Connect secured local core</h2>
        <p className="mb-4 text-sm text-slate-400">Start the compatible secured JARVIS backend on port 8082. Enter its local access token. The token stays in page memory, not browser storage.</p>
        <form onSubmit={connect} className="space-y-3"><input type="password" aria-label="Local access token" autoComplete="off" spellCheck={false} className={field} value={token} onChange={e=>setToken(e.target.value.trim())} placeholder="64-character local token"/><button className={button} disabled={busy||!/^[a-f0-9]{64}$/i.test(token)}>{busy?'Connecting…':'Connect'}</button></form>
      </section> : <>
        <VoiceNavigator onCommand={handleVoice} onStop={()=>{voiceTicket.current=null;}}/>
        <nav className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-10" aria-label="Workspace">
          {tabs.map(t=><button key={t.id} aria-pressed={tab===t.id} disabled={busy} onClick={()=>{setTab(t.id);setNotice('');setError('');if(t.id==='tasks')void run(refreshTasks);if(t.id==='memory')void run(refreshMemory);if(t.id==='system')void run(refreshCapabilities);if(t.id==='apps')void run(refreshApps);}} className={'flex items-center justify-center gap-2 rounded-lg border p-3 text-sm '+(tab===t.id?'border-cyan-500 bg-cyan-950 text-cyan-200':'border-slate-800 bg-slate-900 text-slate-400')}><t.icon className="h-4 w-4"/>{t.label}</button>)}
        </nav>
        {tab==='chat'&&<section className={panel}><h2 className="mb-3 text-lg font-semibold">Local AI conversation</h2><div className="mb-4 min-h-40 max-h-96 space-y-3 overflow-y-auto" aria-live="polite">{messages.length===0&&<p className="text-sm text-slate-500">Ask your local Qwen model a question.</p>}{messages.map((m,i)=><div key={i} className={'rounded-lg p-3 text-sm whitespace-pre-wrap break-words '+(m.role==='user'?'bg-cyan-950/60':'bg-slate-800')}><p className="mb-1 text-xs uppercase text-slate-400">{m.role==='user'?'You':'JARVIS'}</p>{m.text}</div>)}</div>
          <form className="space-y-3" onSubmit={e=>{e.preventDefault();const q=question.trim();if(!q)return;void run(async()=>{const result=await call('ask',{question:q,remember});setMessages(prev=>[...prev,{role:'user',text:q},{role:'assistant',text:result.text||''}].slice(-40) as typeof prev);setQuestion('');});}}><textarea aria-label="Question" className={field} rows={3} maxLength={1000} value={question} onChange={e=>setQuestion(e.target.value)} placeholder="Ask JARVIS…"/><label className="flex items-center gap-2 text-sm text-slate-300"><input type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)}/>Use and save local memory for this question</label><button className={button} disabled={busy||!question.trim()}>{busy?'Working…':'Send question'}</button></form>
        </section>}
        {tab==='workflows'&&<WorkflowWorkspace token={token} reports={reports} onReport={report=>setReports(previous=>[report,...previous].slice(0,10))}/>}
        {tab==='gravity'&&<GravityWorkspace token={token}/>}
        {tab==='integrations'&&<RepositoryWorkspace token={token} onPlan={value=>{setGoal(value);setDraft(null);setTab('plan');setNotice('Review the objective before generating a plan.');}}/>}
        {tab==='projects'&&<ProjectWorkspace inventory={inventory} onInventory={setInventory} disabled={busy} onPlan={value=>{setGoal(value);setDraft(null);setTab('plan');setNotice('Review the objective before generating a plan.');}}/>}
        {tab==='plan'&&<section className={panel}><h2 className="mb-3 text-lg font-semibold">Intelligent planner</h2><form className="space-y-3" onSubmit={e=>{e.preventDefault();void run(async()=>{const result=await call('plan',{goal:goal.trim()});if(!result.plan)throw new Error('No plan returned');setDraft(result.plan);});}}><textarea className={field} aria-label="Objective" rows={3} maxLength={1000} value={goal} onChange={e=>setGoal(e.target.value)} placeholder="Describe your objective"/><button className={button} disabled={busy||!goal.trim()}>Generate draft</button></form>
          {draft&&<div className="mt-5 space-y-3"><h3 className="font-semibold">{draft.goal}</h3>{draft.steps.map(s=><div className="rounded-lg border border-slate-800 p-3" key={s.id}><strong>{s.id}. {s.title}</strong><p className="mt-1 text-sm text-slate-300">{s.description}</p><p className="mt-2 text-xs text-cyan-300">Success: {s.successCriteria}</p></div>)}<button className={button} disabled={busy} onClick={()=>void run(async()=>{await call('save',{plan:draft});setDraft(null);setTab('tasks');await refreshTasks();setNotice('Draft saved for manual review.');})}>Save draft</button></div>}
        </section>}
        {tab==='tasks'&&<section className={panel}><div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold">Task management</h2><button className={button} disabled={busy} onClick={()=>void run(refreshTasks)}>Refresh</button></div>{tasks.length===0&&<p className="text-sm text-slate-400">No saved plans yet.</p>}{tasks.map(t=><article key={t.id} className="mb-4 rounded-lg border border-slate-700 p-4"><div className="flex flex-wrap justify-between gap-2"><h3 className="font-semibold">{t.goal}</h3><span className="text-xs uppercase text-cyan-300">{t.status.replace('_',' ')}</span></div><p className="my-2 text-xs text-slate-400">{t.steps.filter(s=>s.status==='completed').length} / {t.steps.length} steps manually confirmed</p><progress className="w-full accent-cyan-500" max={t.steps.length} value={t.steps.filter(s=>s.status==='completed').length}/><div className="my-3 space-y-2">{t.steps.map(s=><div key={s.id} className="border-b border-slate-800 pb-2 text-sm"><span>{s.status==='completed'?'✓':'○'} {s.title}</span><p className="text-xs text-slate-400">{s.successCriteria}</p></div>)}</div><div className="flex flex-wrap gap-2">
          {t.status==='draft'&&<button className={button} disabled={busy} onClick={()=>void run(async()=>{await call('transition',{id:t.id,action:'approve',expectedVersion:t.version});await refreshTasks();})}>Approve plan</button>}
          {t.status==='approved'&&<button className={button} disabled={busy} onClick={()=>void run(async()=>{await call('transition',{id:t.id,action:'start',expectedVersion:t.version});await refreshTasks();})}>Start tracking</button>}
          {t.status==='in_progress'&&<button className={button} disabled={busy} onClick={()=>{if(!window.confirm('Confirm that you personally completed the next step?'))return;void run(async()=>{await call('transition',{id:t.id,action:'complete-step',expectedVersion:t.version,stepId:t.steps.find(s=>s.status==='pending')?.id});await refreshTasks();});}}>Confirm next step</button>}
          {['draft','approved','in_progress'].includes(t.status)&&<button className={button} disabled={busy} onClick={()=>{if(window.confirm('Cancel this plan?'))void run(async()=>{await call('transition',{id:t.id,action:'cancel',expectedVersion:t.version});await refreshTasks();});}}>Cancel</button>}
          {['completed','cancelled'].includes(t.status)&&<button className={button} disabled={busy} onClick={()=>{if(window.confirm('Remove this saved plan?'))void run(async()=>{await call('remove',{id:t.id,version:t.version});await refreshTasks();});}}>Remove</button>}
        </div></article>)}</section>}
        {tab==='system'&&<section className={panel}><div className="mb-4 flex items-center justify-between gap-2"><h2 className="text-lg font-semibold">System capabilities</h2><button className={button} disabled={busy} onClick={()=>void run(refreshCapabilities)}>Refresh</button></div><p className="mb-4 text-sm text-slate-400">Read-only diagnostics. For approved application launching, use the Applications tab. File operations are not enabled.</p><div className="space-y-3">{capabilities.map(c=><article key={c.id} className="rounded-lg border border-slate-800 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><strong>{c.label}</strong><span className="text-xs text-slate-400">{c.available?c.access:'Disabled'}</span></div><p className="my-2 text-sm text-slate-400">{c.description}</p><button className={button} disabled={busy||!c.available||c.access!=='read-only'} onClick={()=>void run(async()=>{const result=await call('diagnostics',{capabilityId:c.id});setDiagnostic({label:c.label,result:result.result||{}});})}>Read diagnostics</button></article>)}</div>{diagnostic&&<div className="mt-4 rounded-lg bg-slate-950 p-4" aria-live="polite"><h3 className="mb-2 font-semibold">{diagnostic.label}</h3><dl className="space-y-2 text-sm">{Object.entries(diagnostic.result).map(([key,value])=><div key={key} className="flex flex-wrap justify-between gap-2"><dt className="text-slate-400">{key}</dt><dd className="break-all">{String(value)}</dd></div>)}</dl></div>}</section>}
        {tab==='apps'&&<section className={panel}><div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold">Approved applications</h2><button className={button} disabled={busy} onClick={()=>void run(refreshApps)}>Refresh</button></div><p className="mb-4 text-sm text-slate-400">Only two fixed Windows applications are supported. Every launch requires your separate confirmation. No AI or task can launch applications.</p>{apps&&!apps.enabled&&<p className="mb-4 text-sm text-amber-300">Application launching is disabled in the local backend.</p>}
        {apps?.applications.map(a=><article key={a.id} className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 p-3"><div><strong>{a.label}</strong><p className="text-sm text-slate-400">{a.description}</p></div><button className={button} disabled={busy||!apps.enabled||!!ticket} onClick={()=>void run(async()=>{const result=await call('prepare-app',{appId:a.id});if(!result.ticketId||!result.label||!result.appId||!result.expiresAt)throw new Error('No valid confirmation ticket');setTicket({ticketId:result.ticketId,appId:result.appId,label:result.label,expiresAt:result.expiresAt});})}>Request launch</button></article>)}
        {ticket&&<div className="my-4 rounded-lg border border-cyan-700 p-4" role="group" aria-label="Application launch confirmation"><h3 className="mb-2 font-semibold">Open {ticket.label} on this computer?</h3><p className="mb-3 text-xs text-slate-400">Confirmation expires at {new Date(ticket.expiresAt).toLocaleTimeString()}. No app has been opened yet.</p><div className="flex flex-wrap gap-2"><button className={button} disabled={busy} onClick={()=>void run(async()=>{const current=ticket;setTicket(null);const result=await call('confirm-app',{ticketId:current.ticketId,approved:true});setNotice(result.text||'Launch requested. Check the Windows desktop.');await refreshApps();})}>Confirm launch</button><button className={button} disabled={busy} onClick={()=>void run(async()=>{const current=ticket;setTicket(null);await call('cancel-app',{ticketId:current.ticketId});setNotice('Launch request cancelled.');})}>Cancel</button></div></div>}
        <h3 className="mt-5 mb-2 text-sm font-semibold">Recent launch requests</h3>{apps?.recent.length?apps.recent.map((entry,i)=><p key={i} className="text-sm text-slate-400">{entry.appId} · {entry.status} · {new Date(entry.timestamp).toLocaleTimeString()}</p>):<p className="text-xs text-slate-500">No recent requests.</p>}</section>}
        {tab==='memory'&&<section className={panel}><h2 className="mb-3 text-lg font-semibold">Local conversation memory</h2><p className="mb-4 text-sm text-slate-400">Optional plaintext history on your computer. Do not save secrets. Clearing this history does not clear task plans.</p><p className="mb-4 text-sm">{memory? (memory.enabled?'Enabled · '+memory.messages+' saved messages':'Disabled on backend'):'Status not loaded'}</p><div className="flex flex-wrap gap-2"><button className={button} disabled={busy} onClick={()=>void run(refreshMemory)}>Refresh</button><button className={button} disabled={busy||!memory?.enabled} onClick={()=>{if(window.confirm('Clear saved conversation history?'))void run(async()=>{await call('clear-memory');await refreshMemory();setNotice('Saved conversation history cleared.');});}}>Clear memory</button></div></section>}
      </>}
      {error&&<p role="alert" className="mt-4 rounded-lg border border-rose-900 p-3 text-sm text-rose-300">{error}</p>}
      {notice&&<p role="status" className="mt-4 text-sm text-cyan-300">{notice}</p>}
      <footer className="mt-8 border-t border-slate-800 pt-4 text-xs text-slate-500">Developer preview candidate · local-only · dependency remediation required. Plans track human-confirmed work; arbitrary command execution is disabled. No cloud AI configured.</footer>
    </main>
  );
}
