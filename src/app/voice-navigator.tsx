'use client';
import {useEffect,useRef,useState} from 'react';
import {parseVoiceCommand,type VoiceCommand} from './voice-command';
type RecognitionEvent={results:ArrayLike<{isFinal:boolean;0:{transcript:string}}>};
type Recognition={lang:string;continuous:boolean;interimResults:boolean;onresult:((e:RecognitionEvent)=>void)|null;onerror:((e:{error:string})=>void)|null;onend:(()=>void)|null;start:()=>void;abort:()=>void};
type SpeechWindow=Window&{SpeechRecognition?:new()=>Recognition;webkitSpeechRecognition?:new()=>Recognition};
type Session={controller:AbortController;recognition:Recognition|null;utterance:SpeechSynthesisUtterance|null;restart:number|undefined;deadline:number;voice:SpeechSynthesisVoice;allowApps:boolean;errors:number;expiry:number|undefined};
const control='rounded-lg border border-cyan-700 px-4 py-2 text-sm text-cyan-200 hover:bg-cyan-950 disabled:opacity-40';
function closeRecognition(session:Session){
 const rec=session.recognition;session.recognition=null;
 if(rec){rec.onresult=null;rec.onerror=null;rec.onend=null;try{rec.abort();}catch{}}
}
function closeSession(session:Session){
 session.controller.abort();
 closeRecognition(session);
 window.clearTimeout(session.restart);window.clearTimeout(session.expiry);
 if(session.utterance){session.utterance.onend=null;session.utterance.onerror=null;session.utterance=null;window.speechSynthesis?.cancel();}
}
export default function VoiceNavigator({onCommand,onStop}:{onCommand:(command:VoiceCommand,signal:AbortSignal,allowApps:boolean)=>Promise<string>;onStop:()=>void}){
 const [consent,setConsent]=useState(false);
 const [allowApps,setAllowApps]=useState(false);
 const [active,setActive]=useState(false);
 const [status,setStatus]=useState('Off');
 const [heard,setHeard]=useState('');
 const current=useRef<Session|null>(null);
 const handler=useRef(onCommand),stopHandler=useRef(onStop);
 useEffect(()=>{handler.current=onCommand;stopHandler.current=onStop;},[onCommand,onStop]);
 useEffect(()=>()=>{if(current.current){closeSession(current.current);current.current=null;}stopHandler.current();},[]);
 function stop(message='Navigator stopped.'){
  const session=current.current;current.current=null;
  if(session)closeSession(session);
  stopHandler.current();setActive(false);setStatus(message);setHeard('');
 }
 function live(s:Session){return current.current===s&&!s.controller.signal.aborted&&Date.now()<s.deadline;}
 function say(s:Session,text:string):Promise<void>{
  return new Promise(resolve=>{
   if(!live(s)){resolve();return;}
   setStatus(text.slice(0,1200));
   const u=new SpeechSynthesisUtterance(text.slice(0,1200));u.voice=s.voice;u.lang=s.voice.lang;
   s.utterance=u;
   let timer:number|undefined;
   const done=()=>{window.clearTimeout(timer);s.controller.signal.removeEventListener('abort',done);if(s.utterance===u)s.utterance=null;u.onend=null;u.onerror=null;resolve();};
   s.controller.signal.addEventListener('abort',done,{once:true});
   u.onend=done;u.onerror=done;
   timer=window.setTimeout(()=>{if(s.utterance===u)window.speechSynthesis.cancel();done();},45000);
   try{window.speechSynthesis.speak(u);}catch{done();}
  });
 }
 function queue(s:Session,ms=400){
  if(!live(s))return;
  window.clearTimeout(s.restart);
  s.restart=window.setTimeout(()=>listen(s),ms);
 }
 function listen(s:Session){
  if(!live(s)||s.recognition)return;
  const browser=window as SpeechWindow;
  const Constructor=browser.SpeechRecognition||browser.webkitSpeechRecognition;
  if(!Constructor){stop('Speech recognition is unavailable.');return;}
  const rec=new Constructor();s.recognition=rec;
  rec.lang='en-US';rec.continuous=false;rec.interimResults=false;
  rec.onresult=e=>{
   if(!live(s)||s.recognition!==rec)return;
   const final=Array.from(e.results).filter(x=>x.isFinal).map(x=>x[0].transcript).join(' ');
   if(!final)return;
   const command=parseVoiceCommand(final);
   closeRecognition(s);s.errors=0;
   if(!command){queue(s);return;}
   setHeard(final.slice(0,1100));
   if(command.kind==='stop'){stop();return;}
   setStatus('Working…');
   void (async()=>{
    let answer:string;
    try{answer=await handler.current(command,s.controller.signal,s.allowApps);}
    catch{answer='The command could not be completed.';}
    if(!live(s))return;
    await say(s,answer);
    queue(s,650);
   })();
  };
  rec.onerror=e=>{
   if(!live(s)||s.recognition!==rec)return;
   closeRecognition(s);
   if(e.error==='no-speech'){queue(s,700);return;}
   if(e.error==='aborted'){stop('Microphone stopped.');return;}
   if(e.error==='not-allowed'||e.error==='service-not-allowed'||e.error==='audio-capture'){stop('Microphone unavailable or permission denied.');return;}
   if(++s.errors>=3){stop('Recognition service unavailable. Restart manually.');return;}
   queue(s,1500);
  };
  rec.onend=()=>{if(!live(s)||s.recognition!==rec)return;closeRecognition(s);queue(s,700);};
  try{rec.start();setStatus('Listening — say Jarvis followed by a command.');}
  catch{closeRecognition(s);stop('Unable to start microphone.');}
 }
 function start(){
  if(!consent||current.current)return;
  const browser=window as SpeechWindow;
  if(!browser.SpeechRecognition&&!browser.webkitSpeechRecognition){setStatus('Use a browser that supports speech recognition.');return;}
  const synth=window.speechSynthesis;
  const voice=synth?.getVoices().find(v=>v.localService&&v.lang.toLowerCase().startsWith('en'));
  if(!voice){setStatus('Install or enable an English local Windows speech voice first.');return;}
  const s:Session={controller:new AbortController(),recognition:null,utterance:null,restart:undefined,deadline:Date.now()+15*60*1000,voice,allowApps,errors:0,expiry:undefined};
  current.current=s;setActive(true);
  s.expiry=window.setTimeout(()=>{if(current.current===s)stop('15-minute session expired. Start again manually.');},15*60*1000);
  void say(s,'Navigator ready. Say Jarvis help.').then(()=>queue(s));
 }
 return <section className="mb-5 rounded-xl border border-cyan-800 bg-slate-900/70 p-4" aria-label="Hands-free navigator">
  <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold text-cyan-200">JARVIS hands-free navigator</h2><span className="text-xs text-slate-300">{active?'Session active':'Off'}</span></div>
  <p className="my-2 text-xs text-slate-400">Explicit 15-minute session. Browser speech recognition may send ambient microphone audio to its provider, even without the Jarvis prefix. Only prefixed commands are processed by Nexora. Local speech playback pauses recognition. This is not speaker authentication or a system-wide wake word.</p>
  <label className="my-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={consent} disabled={active} onChange={e=>setConsent(e.target.checked)}/>I allow microphone recognition for this session</label>
  <label className="my-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={allowApps} disabled={active} onChange={e=>setAllowApps(e.target.checked)}/>Allow voice requests and separate voice confirmation for Notepad and Calculator</label>
  <div className="flex flex-wrap gap-2"><button className={control} disabled={!consent||active} onClick={start}>Start navigator</button><button className={control} disabled={!active} onClick={()=>stop()}>Stop navigator</button></div>
  <p className="mt-3 text-sm text-cyan-300" role="status">{status}</p>
  {heard&&<p className="mt-1 break-words text-xs text-slate-400">Recognized: {heard}</p>}
  <p className="mt-2 text-xs text-slate-400">Examples: Jarvis show projects · Jarvis run nexora readiness · Jarvis ask explain photosynthesis · Jarvis stop listening. Keep the dashboard open. Stop using the button during a reply or request; a request already accepted by the server can finish.</p>
 </section>;
}
