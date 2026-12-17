'use client';
import {useState,useRef,type FormEvent} from 'react';
import Link from 'next/link';
type User={id:string;username:string;role:'admin'|'member';enabled:boolean;createdAt:string};
type Session={token:string;expiresAt:string;user:User};
type Reply={error?:string;user?:User;token?:string;expiresAt?:string;users?:User[]};
const button='rounded-lg border border-cyan-700 px-4 py-2 text-sm text-cyan-200 hover:bg-cyan-950 disabled:opacity-40';
const field='w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm';
export default function AccountPortal(){
 const [session,setSession]=useState<Session|null>(null);
 const [username,setUsername]=useState('');
 const [password,setPassword]=useState('');
 const [member,setMember]=useState('');
 const [memberPassword,setMemberPassword]=useState('');
 const [users,setUsers]=useState<User[]>([]);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const lock=useRef(false);
 async function call(operation:string,data:Record<string,unknown>={},token=session?.token):Promise<Reply>{
  const response=await fetch('/api/accounts',{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify({operation,...data}),cache:'no-store'});
  const result=await response.json() as Reply;
  if(!response.ok){if(response.status===401&&operation!=='login'){setSession(null);setUsers([]);setMemberPassword('');setMember('');}throw new Error(result.error||'Request failed');}
  return result;
 }
 async function run(work:()=>Promise<void>){
  if(lock.current)return;lock.current=true;setBusy(true);setError('');setNotice('');
  try{await work();}catch(e){setError(e instanceof Error?e.message:'Request failed');}finally{lock.current=false;setBusy(false);}
 }
 async function refresh(token=session?.token){setUsers((await call('list',{},token)).users||[]);}
 function login(e:FormEvent){e.preventDefault();const secret=password;setPassword('');void run(async()=>{const data=await call('login',{username,password:secret});if(!data.token||!data.user||!data.expiresAt)throw new Error('Invalid session');setSession({token:data.token,user:data.user,expiresAt:data.expiresAt});setUsername('');if(data.user.role==='admin')await refresh(data.token);});}
 function logout(){void run(async()=>{try{await call('logout');setNotice('Signed out.');}finally{setSession(null);setUsers([]);setMember('');setMemberPassword('');}});}
 return <main className="mx-auto min-h-screen max-w-3xl p-6">
  <header className="mb-6 border-b border-slate-800 pb-4"><p className="text-xs tracking-widest text-cyan-400">NEXORA · GRAVITY ACCOUNTS</p><h1 className="mt-2 text-2xl font-semibold">Account portal</h1><Link href="/" className="mt-2 inline-block text-sm text-cyan-300">Owner workspace</Link></header>
  <p className="mb-6 text-sm text-slate-400">Local account sessions are separate from the computer owner token. Neither member nor administrator accounts grant access to the owner AI, files, tasks or Windows actions.</p>
  {!session?<form className="space-y-3 rounded-xl border border-slate-800 p-5" onSubmit={login}><h2 className="font-semibold">Sign in</h2><label className="block text-sm">Username<input className={field} autoComplete="username" maxLength={32} value={username} onChange={e=>setUsername(e.target.value)} required disabled={busy}/></label><label className="block text-sm">Password<input className={field} type="password" autoComplete="current-password" maxLength={256} value={password} onChange={e=>setPassword(e.target.value)} required disabled={busy}/></label><button className={button} disabled={busy||!username||!password}>Sign in</button></form>:<>
  <section className="mb-4 rounded-xl border border-slate-800 p-5"><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-semibold">{session.user.username}</h2><p className="text-sm text-slate-400">Role: {session.user.role} · Session expires {new Date(session.expiresAt).toLocaleTimeString()}</p></div><button className={button} disabled={busy} onClick={logout}>Sign out</button></div><button className={button+' mt-3'} disabled={busy} onClick={()=>void run(async()=>{await call('me');setNotice('Session is valid.');})}>Verify session</button></section>
  {session.user.role==='admin'?<section className="rounded-xl border border-slate-800 p-5"><h2 className="mb-3 font-semibold">Member management</h2><form className="mb-5 space-y-3" onSubmit={e=>{e.preventDefault();const secret=memberPassword;setMemberPassword('');void run(async()=>{await call('create',{username:member,password:secret});setMember('');await refresh();setNotice('Member created.');});}}><label className="block text-sm">New member username<input className={field} value={member} maxLength={32} required onChange={e=>setMember(e.target.value)} disabled={busy}/></label><label className="block text-sm">Initial password (12+ characters)<input className={field} type="password" autoComplete="new-password" maxLength={256} minLength={12} required value={memberPassword} onChange={e=>setMemberPassword(e.target.value)} disabled={busy}/></label><button className={button} disabled={busy||!member||memberPassword.length<12}>Create member</button></form><div className="mb-3 flex items-center justify-between"><h3 className="text-sm font-semibold">Accounts</h3><button className={button} disabled={busy} onClick={()=>void run(()=>refresh())}>Refresh</button></div>{users.map(u=><article key={u.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 py-3"><div><p className="text-sm">{u.username}</p><p className="text-xs text-slate-400">{u.role} · {u.enabled?'Enabled':'Disabled'}</p></div>{u.role==='member'&&u.enabled&&<button className={button} disabled={busy} onClick={()=>{if(window.confirm('Disable this member and revoke their sessions?'))void run(async()=>{await call('disable',{id:u.id});await refresh();});}}>Disable member</button>}</article>)}</section>:<p className="rounded-xl border border-slate-800 p-5 text-sm">Your member account is active. Shared project and AI features are not available in this prototype.</p>}
  </>}
  {error&&<p role="alert" className="mt-4 text-sm text-rose-300">{error}</p>}
  {notice&&<p role="status" className="mt-4 text-sm text-cyan-300">{notice}</p>}
  <p className="mt-6 text-xs text-slate-500">Local development only. No self-registration, password recovery or remote access. Account sessions are not saved to browser storage.</p>
 </main>;
}
