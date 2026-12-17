'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

type RecognitionResult = {isFinal:boolean;0:{transcript:string}};
type RecognitionEvent = {resultIndex:number;results:ArrayLike<RecognitionResult>};
type Recognition = {
  lang:string;continuous:boolean;interimResults:boolean;
  onresult:((event:RecognitionEvent)=>void)|null;
  onerror:((event:{error:string})=>void)|null;
  onend:(()=>void)|null;
  start:()=>void;stop:()=>void;abort:()=>void;
};
type SpeechWindow = Window & {
  SpeechRecognition?:new()=>Recognition;
  webkitSpeechRecognition?:new()=>Recognition;
};

const subscribeSupport = () => () => {};
const getSupport = () => { const browser = window as SpeechWindow; return !!(browser.SpeechRecognition || browser.webkitSpeechRecognition); };
const getServerSupport = () => false;

export default function VoiceControls({disabled, onTranscript, reply}:{
  disabled:boolean;onTranscript:(text:string)=>void;reply:string;
}) {
  const supported=useSyncExternalStore(subscribeSupport,getSupport,getServerSupport);
  const [consent,setConsent]=useState(false);
  const [language,setLanguage]=useState('en-US');
  const [listening,setListening]=useState(false);
  const [speaking,setSpeaking]=useState(false);
  const [status,setStatus]=useState('');
  const [voices,setVoices]=useState<SpeechSynthesisVoice[]>([]);
  const recognition=useRef<Recognition|null>(null);
  const utterance=useRef<SpeechSynthesisUtterance|null>(null);

  const cancelRecognition=useCallback(()=>{
    const current=recognition.current;
    recognition.current=null;
    if(current){
      current.onresult=null;current.onerror=null;current.onend=null;
      try{current.abort();}catch{/* already stopped */}
    }
  },[]);
  const cancelSpeech=useCallback(()=>{
    const current=utterance.current;
    utterance.current=null;
    if(current){
      current.onend=null;current.onerror=null;
      window.speechSynthesis?.cancel();
    }
  },[]);
  useEffect(()=>{
    const synth=window.speechSynthesis;
    const load=()=>setVoices((synth?.getVoices()||[]).filter(v=>v.localService));
    const timer=window.setTimeout(load,0);
    synth?.addEventListener('voiceschanged',load);
    return()=>{window.clearTimeout(timer);synth?.removeEventListener('voiceschanged',load);cancelRecognition();cancelSpeech();};
  },[cancelRecognition,cancelSpeech]);
  useEffect(()=>{
    if(disabled){
      cancelRecognition();cancelSpeech();
      const timer=window.setTimeout(()=>{setListening(false);setSpeaking(false);},0);
      return()=>window.clearTimeout(timer);
    }
  },[disabled,cancelRecognition,cancelSpeech]);

  function start(){
    if(disabled||!consent||recognition.current)return;
    const browser=window as SpeechWindow;
    const Constructor=browser.SpeechRecognition||browser.webkitSpeechRecognition;
    if(!Constructor){setStatus('Speech recognition is unavailable. Type your question instead.');return;}
    cancelSpeech();setSpeaking(false);
    const current=new Constructor();
    current.lang=language;current.continuous=false;current.interimResults=false;
    current.onresult=event=>{
      if(recognition.current!==current)return;
      const parts:string[]=[];
      for(let i=event.resultIndex;i<event.results.length;i++){
        const result=event.results[i];
        if(result.isFinal)parts.push(result[0].transcript);
      }
      const text=parts.join(' ').trim().slice(0,1000);
      if(text){onTranscript(text);setStatus('Transcript ready. Review it, then send manually.');}
    };
    current.onerror=event=>{
      if(recognition.current!==current)return;
      setStatus(event.error==='not-allowed'?'Microphone permission denied. You can still type.':'Speech recognition failed: '+event.error);
      cancelRecognition();setListening(false);
    };
    current.onend=()=>{
      if(recognition.current!==current)return;
      recognition.current=null;setListening(false);
    };
    recognition.current=current;
    try{current.start();setListening(true);setStatus('Listening for one phrase…');}
    catch{cancelRecognition();setListening(false);setStatus('Could not start microphone. Try again or type.');}
  }
  const localVoice=voices.find(v=>v.lang.toLowerCase()===language.toLowerCase())||
    voices.find(v=>v.lang.toLowerCase().split('-')[0]===language.toLowerCase().split('-')[0]);

  function speak(){
    if(disabled||!reply.trim()||!localVoice||!window.speechSynthesis)return;
    cancelRecognition();setListening(false);cancelSpeech();
    const current=new SpeechSynthesisUtterance(reply.slice(0,4000));
    current.voice=localVoice;current.lang=localVoice.lang;current.rate=1;
    utterance.current=current;
    current.onend=()=>{if(utterance.current===current){utterance.current=null;setSpeaking(false);}};
    current.onerror=()=>{if(utterance.current===current){utterance.current=null;setSpeaking(false);setStatus('Speech playback failed. Read the text reply instead.');}};
    try{window.speechSynthesis.speak(current);setSpeaking(true);setStatus('Playing reply using a local system voice.');}
    catch{cancelSpeech();setSpeaking(false);setStatus('Speech playback unavailable.');}
  }

  const control='rounded-lg border border-slate-600 px-3 py-2 text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-40';
  return <section className="my-4 space-y-3 rounded-xl border border-slate-700 p-3" aria-label="Voice assistant">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold text-cyan-200">Voice assistant</h3><span className="text-xs text-slate-400">{listening?'Listening':speaking?'Speaking':'Idle'}</span></div>
    <p className="text-xs text-slate-400">Browser speech recognition may send microphone audio to its provider. Nexora does not record audio or send transcripts to the AI until you press Send question. Playback uses a local system voice only.</p>
    <label className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={consent} disabled={disabled||!supported} onChange={e=>{setConsent(e.target.checked);if(!e.target.checked){cancelRecognition();setListening(false);}}}/>Allow browser speech recognition for this session</label>
    <div className="flex flex-wrap items-center gap-2">
      <label className="text-xs text-slate-400">Voice language <select className="ml-2 rounded-md border border-slate-700 bg-slate-950 p-2 text-slate-200" value={language} disabled={disabled||listening||speaking} onChange={e=>setLanguage(e.target.value)}><option value="en-US">English</option><option value="sw-TZ">Kiswahili</option></select></label>
      <button type="button" className={control} disabled={disabled||!supported||!consent||listening} onClick={start}>Start microphone</button>
      <button type="button" className={control} disabled={!listening} onClick={()=>{cancelRecognition();setListening(false);setStatus('Microphone stopped.');}}>Stop microphone</button>
      <button type="button" className={control} disabled={disabled||!reply.trim()||!localVoice||speaking} onClick={speak}>Read last reply</button>
      <button type="button" className={control} disabled={!speaking} onClick={()=>{cancelSpeech();setSpeaking(false);setStatus('Playback stopped.');}}>Stop speaking</button>
    </div>
    {!supported&&<p className="text-xs text-amber-300">Speech recognition is not supported by this browser.</p>}
    {!localVoice&&<p className="text-xs text-slate-400">No local voice installed for this language. Spoken replies are disabled.</p>}
    <p role="status" className="text-xs text-cyan-300">{status}</p>
  </section>;
}
