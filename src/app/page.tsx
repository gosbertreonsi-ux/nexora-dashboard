'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Terminal, Mic, Radio, Cpu } from 'lucide-react';

type Recognition = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: (() => void) | null;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

const CORE_URL = process.env.NEXT_PUBLIC_JARVIS_WS_URL || 'ws://127.0.0.1:8080/jarvis-core';

function localCoreUrl(): string {
  const url = new URL(CORE_URL);
  if (!['ws:', 'wss:'].includes(url.protocol) ||
      !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
      url.username || url.password || url.search || url.hash) {
    throw new Error('JARVIS must use a local WebSocket URL without credentials.');
  }
  return url.href;
}

export default function JarvisConsole() {
  const [isListening, setIsListening] = useState(false);
  const [terminalLogs, setTerminalLogs] = useState<string[]>([]);
  const [jarvisThought, setJarvisOpeningText] = useState('Start the secured local JARVIS core, then connect.');
  const [isConnected, setIsConnected] = useState(false);
  const [connectRequested, setConnectRequested] = useState(false);
  const [systemAction, setSystemAction] = useState('STANDBY');
  const [tokenInput, setTokenInput] = useState('');
  const [typedCommand, setTypedCommand] = useState('');
  const [metrics, setMetrics] = useState<{freeMemoryGiB: number; totalMemoryGiB: number; cpuCores: number} | null>(null);
  const tokenRef = useRef('');
  const authenticatedRef = useRef(false);
  const socketRef = useRef<WebSocket | null>(null);
  const recognitionRef = useRef<Recognition | null>(null);

  const addLog = (message: string) => setTerminalLogs(prev => [message, ...prev].slice(0, 100));

  useEffect(() => {
    if (!connectRequested) return;
    let socket: WebSocket;
    try {
      socket = new WebSocket(localCoreUrl());
    } catch {
      addLog('Invalid local JARVIS WebSocket configuration.');
      setJarvisOpeningText('Check NEXT_PUBLIC_JARVIS_WS_URL.');
      setConnectRequested(false);
      return;
    }
    socketRef.current = socket;
    authenticatedRef.current = false;
    const authTimer = window.setTimeout(() => {
      if (!authenticatedRef.current) socket.close(4000, 'Authentication timed out');
    }, 6000);
    socket.onopen = () => {
      socket.send(JSON.stringify({ type: 'auth', token: tokenRef.current }));
      tokenRef.current = '';
      addLog('Local transport connected; authenticating.');
    };
    socket.onmessage = event => {
      try {
        if (typeof event.data !== 'string') return;
        const data: unknown = JSON.parse(event.data);
        if (!data || typeof data !== 'object') return;
        const packet = data as Record<string, unknown>;
        if (packet.status === 'READY') {
          authenticatedRef.current = true;
          window.clearTimeout(authTimer);
          setIsConnected(true);
          addLog('Local JARVIS authentication succeeded.');
        }
        if (!authenticatedRef.current) return;
        if (packet.status === 'TELEMETRY') {
          const m = packet.metrics as Record<string, unknown> | undefined;
          if (m && typeof m.freeMemoryGiB === 'number' && typeof m.totalMemoryGiB === 'number' && typeof m.cpuCores === 'number') {
            setMetrics({ freeMemoryGiB: m.freeMemoryGiB, totalMemoryGiB: m.totalMemoryGiB, cpuCores: m.cpuCores });
          }
          return;
        }
        if (typeof packet.text !== 'string' || !packet.text.trim()) return;
        setJarvisOpeningText(packet.text);
        if (typeof packet.action === 'string') setSystemAction(packet.action);
        addLog('[JARVIS] ' + packet.text);
        if ('speechSynthesis' in window) {
          window.speechSynthesis.cancel();
          const utterance = new SpeechSynthesisUtterance(packet.text);
          utterance.rate = 1.05;
          utterance.pitch = 0.9;
          window.speechSynthesis.speak(utterance);
        }
      } catch {
        addLog('Ignored an invalid message from the local core.');
      }
    };
    socket.onerror = () => addLog('Unable to reach local JARVIS. Check the backend and port.');
    socket.onclose = () => {
      window.clearTimeout(authTimer);
      authenticatedRef.current = false;
      setMetrics(null);
      setIsConnected(false);
      setConnectRequested(false);
      setSystemAction('STANDBY');
      setJarvisOpeningText('Local core disconnected. Reconnect when ready.');
      addLog('JARVIS pipeline disconnected.');
      recognitionRef.current?.abort();
    };
    return () => {
      window.clearTimeout(authTimer);
      authenticatedRef.current = false;
      tokenRef.current = '';
      setMetrics(null);
      socket.onopen = socket.onmessage = socket.onerror = socket.onclose = null;
      socket.close();
      socketRef.current = null;
      recognitionRef.current?.abort();
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      setIsConnected(false);
      setIsListening(false);
      setSystemAction('STANDBY');
    };
  }, [connectRequested]);

  useEffect(() => {
    const speechWindow = window as Window & {
      webkitSpeechRecognition?: new () => Recognition;
      SpeechRecognition?: new () => Recognition;
    };
    const SpeechConfig = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!SpeechConfig) return;
    const recognizer = new SpeechConfig();
    recognizer.continuous = false;
    recognizer.interimResults = false;
    recognizer.lang = 'en-US';
    recognizer.onstart = () => {
      setIsListening(true);
      setSystemAction('LISTENING');
    };
    recognizer.onresult = event => {
      const command = event.results[0]?.[0]?.transcript?.trim();
      if (!command) return;
      const socket = socketRef.current;
      if (!authenticatedRef.current || !socket || socket.readyState !== WebSocket.OPEN) {
        addLog('Command not sent: local core disconnected.');
        return;
      }
      socket.send(JSON.stringify({ command }));
      addLog('[COMMAND] ' + command);
    };
    recognizer.onerror = () => {
      setIsListening(false);
      setSystemAction('STANDBY');
      addLog('Speech recognition failed. Check microphone permissions.');
    };
    recognizer.onend = () => {
      setIsListening(false);
      setSystemAction(current => current === 'LISTENING' ? 'STANDBY' : current);
    };
    recognitionRef.current = recognizer;
    return () => {
      recognizer.onstart = recognizer.onresult = recognizer.onerror = recognizer.onend = null;
      recognizer.abort();
      recognitionRef.current = null;
    };
  }, []);

  const toggleConnection = () => {
    if (connectRequested) {
      setConnectRequested(false);
      return;
    }
    if (!/^[a-f0-9]{64}$/i.test(tokenInput.trim())) {
      addLog('Enter the local 64-character JARVIS token.');
      return;
    }
    tokenRef.current = tokenInput.trim();
    setTokenInput('');
    setConnectRequested(true);
  };

  const submitCommand = (event: React.FormEvent) => {
    event.preventDefault();
    const command = typedCommand.trim();
    const socket = socketRef.current;
    if (!command || !authenticatedRef.current || !socket || socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify({ command }));
    addLog('[COMMAND] ' + command);
    setTypedCommand('');
  };

  const triggerVoiceCaptureSession = () => {
    if (!isConnected) return;
    const recognizer = recognitionRef.current;
    if (!recognizer) {
      addLog('Speech recognition is unavailable in this browser. Try Chrome or Edge.');
      return;
    }
    try {
      if (isListening) recognizer.stop();
      else {
        window.speechSynthesis?.cancel();
        recognizer.start();
      }
    } catch {
      addLog('Could not start microphone capture.');
    }
  };

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-4 sm:p-8 font-mono flex flex-col justify-between selection:bg-cyan-500/30">
      {/* HUD HEADER PANEL SECTION */}
      <header className="flex flex-wrap gap-3 justify-between items-center border-b border-slate-800 pb-4">
        <div className="flex items-center gap-3">
          <Cpu className={`h-6 w-6 ${isConnected ? 'text-cyan-400 animate-spin [animation-duration:10s]' : 'text-slate-600'}`} />
          <div>
            <h1 className="text-sm font-bold tracking-widest text-cyan-400">NEXORA :: JARVIS v2.0</h1>
            <p className="text-[10px] text-slate-500 uppercase mt-0.5">Tactical Command Platform Node // Commander Lee</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 bg-slate-900 border border-slate-800 px-3 py-1.5 rounded text-xs">
          <Radio className={`h-3 w-3 ${isConnected ? 'text-cyan-400 animate-pulse' : 'text-rose-500'}`} />
          <span className="text-slate-400 text-[11px] font-bold uppercase tracking-wider">{isConnected ? 'Neural Sync Active' : connectRequested ? 'Connecting' : 'Offline State'}</span>
          {!connectRequested && <input type="password" aria-label="Local JARVIS token" autoComplete="off" spellCheck={false} placeholder="Local access token" value={tokenInput} onChange={event => setTokenInput(event.target.value)} className="min-w-0 max-w-48 rounded bg-slate-950 border border-slate-700 px-2 py-1" />}
          <button type="button" onClick={toggleConnection} className="rounded border border-slate-700 px-2 py-1 hover:border-cyan-400 focus-visible:outline focus-visible:outline-cyan-400">{connectRequested ? 'Disconnect' : 'Connect local core'}</button>
        </div>
      </header>

      {/* CENTER COGNITIVE RING INTERFACE COMPONENT */}
      <section className="flex flex-col items-center justify-center my-12 flex-1 gap-8">
        <div className="relative flex items-center justify-center">
          
          {/* Outer Visual Homing Holographic Ring Elements */}
          <div className="absolute rounded-full border border-dashed border-cyan-500/20 h-60 w-60 sm:h-72 sm:w-72 animate-spin [animation-duration:40s]"></div>
          <div className="absolute rounded-full border border-double border-cyan-400/10 h-56 w-56 sm:h-64 sm:w-64 animate-spin [animation-duration:15s] [animation-direction:reverse]"></div>

          {/* Core Pulsing Geometric Command Ring */}
          <button 
            type="button"
            onClick={triggerVoiceCaptureSession}
            disabled={!isConnected}
            aria-label={isListening ? "Stop listening" : "Start voice command"}
            className={`relative rounded-full h-48 w-48 bg-slate-900 border border-slate-800 flex flex-col items-center justify-center shadow-2xl transition-all duration-500 cursor-pointer group disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-cyan-400 ${
              systemAction === "LISTENING" ? 'border-cyan-400 shadow-[0_0_40px_rgba(34,211,238,0.25)] scale-105' :
              systemAction.startsWith("LAUNCH") ? 'border-emerald-400 shadow-[0_0_40px_rgba(52,211,153,0.25)]' :
              'hover:border-cyan-500/50 shadow-[0_0_20px_rgba(0,0,0,0.5)]'
            }`}
          >
            {systemAction === "LISTENING" ? (
              <Mic className="h-12 w-12 text-cyan-400 animate-pulse" />
            ) : (
              <Mic className="h-12 w-12 text-slate-400 group-hover:text-cyan-400 transition-colors" />
            )}
            <span className="text-[9px] uppercase tracking-widest text-slate-500 font-bold mt-2 group-hover:text-cyan-400/70 transition-colors">
              {isListening ? 'Intercepting' : 'Initialize'}
            </span>
          </button>
        </div>

        {/* Dynamic Thought Ticker Text Card */}
        <div className="w-full max-w-xl text-center bg-slate-900/40 border border-slate-900 p-4 rounded-xl min-h-16 flex items-center justify-center">
          <p aria-live="polite" className={`text-xs tracking-wide leading-relaxed font-sans ${systemAction === "LISTENING" ? 'text-cyan-300 italic' : 'text-slate-300'}`}>
            {jarvisThought}
          </p>
        </div>
        <form onSubmit={submitCommand} className="flex w-full max-w-xl gap-2">
          <input aria-label="Type command" maxLength={500} disabled={!isConnected} placeholder="Try system status, current time or help" value={typedCommand} onChange={event => setTypedCommand(event.target.value)} className="flex-1 min-w-0 rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm disabled:opacity-50" />
          <button type="submit" disabled={!isConnected || !typedCommand.trim()} className="rounded-lg border border-cyan-600 px-3 text-sm disabled:opacity-50">Send</button>
        </form>
        {metrics && <div aria-label="System metrics" className="flex flex-wrap gap-4 text-xs text-cyan-300"><span>CPU cores: {metrics.cpuCores}</span><span>Free RAM: {metrics.freeMemoryGiB} / {metrics.totalMemoryGiB} GiB</span></div>}
      </section>

      {/* MATRIX TERMINAL ACTIVITY FEED CONTAINER */}
      <section className="bg-slate-900 border border-slate-800 p-4 rounded-xl max-h-48 overflow-y-auto flex flex-col gap-1.5 scrollbar-thin">
        <div className="flex items-center gap-1.5 border-b border-slate-800 pb-2 mb-1 text-[11px] text-slate-500 font-bold uppercase tracking-wider">
          <Terminal className="h-3.5 w-3.5 text-cyan-500" /> Command Line Log Stream
        </div>
        {terminalLogs.map((log, index) => (
          <div key={index} className="text-[11px] text-slate-400 font-mono tracking-wide leading-none truncate select-all hover:bg-slate-900/50 py-0.5 rounded px-1">
            {log}
          </div>
        ))}
      </section>
    </main>
  );
}
