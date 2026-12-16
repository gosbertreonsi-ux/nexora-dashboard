'use client';
import {useRef,useState} from 'react';
import {inspectMetadata,type Inventory} from './workspace-inventory';

const button='rounded-lg border border-cyan-700 px-4 py-2 text-sm text-cyan-200 hover:bg-cyan-950 disabled:opacity-40';
const field='w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm';
const format=(bytes:number)=>bytes>=1048576?(bytes/1048576).toFixed(1)+' MiB':bytes>=1024?(bytes/1024).toFixed(1)+' KiB':bytes+' B';
export default function ProjectWorkspace({inventory,onInventory,onPlan,disabled}:{inventory:Inventory|null;onInventory:(value:Inventory|null)=>void;onPlan:(goal:string)=>void;disabled:boolean}){
  const picker=useRef<HTMLInputElement|null>(null);
  const [query,setQuery]=useState('');
  const [limit,setLimit]=useState(100);
  const [status,setStatus]=useState('');
  const matches=inventory?.entries.filter(e=>e.path.toLowerCase().includes(query.toLowerCase()))||[];
  return <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 sm:p-6">
    <h2 className="mb-2 text-lg font-semibold">Project workspace</h2>
    <p className="mb-4 text-sm text-slate-400">Select a project folder you own or have permission to inspect. Nexora reads only file names and sizes through the browser picker, not file contents. The inventory stays in page memory and is never uploaded or written to disk by Nexora.</p>
    <input type="file" multiple hidden aria-label="Select project folder" ref={el=>{picker.current=el;el?.setAttribute('webkitdirectory','');}} onChange={e=>{
      const files=e.target.files;
      if(files?.length){
        onInventory(inspectMetadata(files));setQuery('');setLimit(100);setStatus('Project metadata loaded locally.');
      }
      e.target.value='';
    }}/>
    <div className="mb-4 flex flex-wrap gap-2"><button type="button" className={button} disabled={disabled} onClick={()=>picker.current?.click()}>Choose project folder</button><button type="button" className={button} disabled={!inventory||disabled} onClick={()=>{onInventory(null);setQuery('');setStatus('Workspace cleared.');}}>Clear workspace</button></div>
    <p role="status" className="mb-3 text-xs text-cyan-300">{status}</p>
    {inventory&&<>
      <h3 className="mb-3 break-all font-semibold">{inventory.root}</h3>
      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[['Included files',String(inventory.total)],['Included size',format(inventory.bytes)],['Excluded',String(inventory.excluded)],['Scanned',String(inventory.scanned)]].map(([label,value])=><div key={label} className="rounded-lg border border-slate-800 p-3"><p className="text-xs text-slate-400">{label}</p><p className="mt-1 font-mono text-lg">{value}</p></div>)}
      </div>
      {inventory.truncated&&<p className="mb-3 text-xs text-amber-300">Partial inventory: at most 20,000 selected files scanned and 2,000 retained for display. Counts refer to the scanned subset.</p>}
      <p className="mb-3 text-xs text-slate-400">Technology hints (inferred from filenames, not verified): {inventory.technologies.join(', ')||'None detected'}. Hidden folders, common generated folders and common secret filenames are excluded; this is not a complete secret scanner.</p>
      <label className="text-xs text-slate-400">Search included files<input className={field+' mt-1 mb-3'} value={query} onChange={e=>{setQuery(e.target.value);setLimit(100);}} placeholder="Search relative paths"/></label>
      <div className="max-h-80 overflow-auto rounded-lg border border-slate-800"><table className="w-full text-left text-xs"><thead className="sticky top-0 bg-slate-900"><tr><th className="p-2">Relative file path</th><th className="p-2 text-right">Size</th></tr></thead><tbody>{matches.slice(0,limit).map(e=><tr key={e.path} className="border-t border-slate-800"><td className="break-all p-2">{e.path}</td><td className="whitespace-nowrap p-2 text-right text-slate-400">{format(e.size)}</td></tr>)}</tbody></table>{matches.length===0&&<p className="p-3 text-xs text-slate-400">No matching included files.</p>}</div>
      <p className="my-2 text-xs text-slate-400">Showing {Math.min(limit,matches.length)} of {matches.length} retained matches.</p>
      {matches.length>limit&&<button type="button" className={button} onClick={()=>setLimit(v=>v+100)}>Show more</button>}
      <div className="mt-5 border-t border-slate-800 pt-4"><p className="mb-2 text-xs text-slate-400">Prepare an editable planning prompt using only counts and technology hints, not file names or content. Nothing is sent until you generate the draft in Planner.</p><button type="button" className={button} disabled={disabled} onClick={()=>onPlan('Prepare a manual project review and testing plan. Metadata only: '+inventory.total+' included files in the scanned subset; technology hints: '+(inventory.technologies.join(', ')||'unknown')+'. Verify requirements and technologies before making changes.')}>Prepare review plan</button></div>
    </>}
  </section>;
}
