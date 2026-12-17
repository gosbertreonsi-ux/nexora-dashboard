# Phase 27 — native Windows wake-word listener

The native listener is independent of the dashboard and browser microphone APIs. It uses the installed Windows desktop System.Speech recognizer and an installed English speech synthesis voice. It uses no paid API, new npm or Python packages, cloud endpoint, transcript logging, or audio recording. Availability depends on Windows speech components, language settings and microphone access.

Run in Windows PowerShell 5.1 (powershell.exe), using the script at scripts/native-wake-word.ps1.

- -Check: lists English recognition engines and voices without opening the microphone.
- -SelfTest: tests fixed phrase routing without opening the microphone.
- Default: asks for explicit START consent, opens the microphone, and listens for "Jarvis" or "Hey Jarvis". The default session is 30 minutes; -SessionMinutes accepts 5 to 120. Say "Jarvis stop listening", press Ctrl+C or close the console to stop. Only one native listener is allowed per Windows session. Keep the console process alive; the browser can be minimized or closed. Do not run the browser microphone navigator at the same time.
- After wake and spoken acknowledgement, say "what time is it", "check Nexora", "help", "cancel", or "stop listening" within approximately 12 seconds. The listener returns to wake-word mode after one command. Speech playback is synchronous and the recognition input is detached during playback.
- The service check uses fixed loopback GET endpoints on ports 3010, 8082, 8081 and 11434; no token, arbitrary URL or data modification. It checks the dashboard/core/Gravity health identities and Ollama expected model presence, not inference or database readiness.

The confidence cutoff is a heuristic, not identity authentication. Ambient speech is processed by the installed recognizer during the session. A person or television may accidentally trigger it; no privileged actions are supported. Session deadlines are checked between recognition operations; the synchronous recognizer may finish a phrase before returning. Windows microphone hardware and real acoustic wake-word accuracy must be tested on the user's computer. The native CI tests cover script parsing, phrase routing and assembly availability, not microphone or playback. Open-ended local speech recognition and Ollama conversation from the native listener are future work.
