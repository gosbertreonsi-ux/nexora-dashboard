# Nexora hands-free assistant — combined phases 29–35

The assistant is a native Windows PowerShell 5.1 console process. It can operate while the browser is closed, but authenticated local operations need the relevant Nexora services running. This is an interactive session, not a Windows service, persistent always-on agent, or general autonomous computer-control system.

## Session options
- `-EnableAI`: native dictation to authenticated local Qwen via JARVIS, stateless.
- `-EnableVision`: one primary screen capture after explicit spoken confirmation, resized JPEG held in memory and sent only to the configured local Ollama moondream:latest endpoint. No screenshots saved, no automatic monitoring. Hide sensitive information; model may still describe it or misread it. Keep other model requests idle. Requires actual local model and compatible GPU/CPU.
- `-EnableNavigation`: open fixed local dashboard/accounts pages with the default browser, and use the existing authenticated, separately confirmed Notepad/Calculator launch tickets. Requires JARVIS_APP_LAUNCH_ENABLED=1 for app launches. No arbitrary OS mouse/keyboard injection or window focus manipulation.
- `-EnableWeb`: confirm a dictated public search phrase before opening Google search in the browser; confirmed lookup of the public Nexora dashboard repository via its local proxy. Internet queries are not private. No auto-clicking, form submission, login, or spoken result scraping.
- `-EnableNotes`: confirm short dictated text and create a new UTF-8 .txt file in VoiceNotes next to the listener; never overwrite existing files. Read the last saved note from this session's memory. Notes are plaintext. No external file writes, reading arbitrary documents, or document deletion.
- `-ProjectRoot`: explicitly choose one local fixed-drive folder. Review only presence of known project markers, not source contents or secret files. Coding advice uses that metadata plus the dictated question. No edits, commits, installs, build execution or source transfer.
- Authenticated workflows: existing two read-only HTTP workflows and task summary. Daily briefing checks fixed services, task count, computer health, and optional selected project markers, with partial failures reported. It runs only on request, not on a schedule.
- Start-HandsFree.cmd provides a manual Windows launcher. It does not install anything, elevate privileges, create startup entries or start services. One session, max 120 minutes, explicit START and hidden current owner token. Voice confirmation is not speaker authentication; only enable optional capabilities in a trusted environment.

## Commands
Say Jarvis, wait for acknowledgement, then: describe screen; open Nexora; open accounts; open Notepad; open Calculator; search the web; check public repository; take a note; read last note; review project; coding advice; run computer health; run Nexora readiness; read my tasks; daily briefing; ask a question; check Nexora; help; stop listening. Commands requiring sensitive scope must be enabled at session startup; use a distinct "confirm action" phrase when prompted.

## Deferred broad capabilities
Unrestricted clicking/typing, arbitrary app/browser interaction, unattended autonomous agent execution, rich Word/Excel editing, arbitrary source-code modification and full native GUI/tray packaging are not implemented. Direct allowlisted actions intentionally substitute for risky blind mouse/keyboard control. Native recognition is English only, microphone is detached during requests and replies, and a voice stop is unavailable during those intervals. Stop the console to interrupt; already accepted server requests may finish.

## Validation
Windows CI parses PowerShell and runs fixed phrase, endpoint-policy and response tests. It does not use a real microphone, display, vision model, local filesystem note writes or live desktop launches. The prior Windows integration and dependency audit remain distinct. Follow the local acceptance checklist after development.

## Wake-word troubleshooting

Stop the listener, then run `-MicTest` for an isolated 25-second microphone/recognizer test. It requires no token or service, reports audio levels and fixed test phrase confidence, and does not save audio. The alternate wake phrase `Hey computer` is supported. Wake threshold is 0.55; a small safe read-only command set uses 0.65; all other command and action-confirmation thresholds stay at 0.85. `-TraceSpeech` prints fixed-phrase decisions (not dictation). The listener retains its microphone between idle recognition cycles and detaches it before executing or speaking. Real hardware recognition remains subject to Windows settings and microphone quality.

## Continuous recognition stages

Wake and command stages now use bounded asynchronous multiple recognition, matching the working microphone test. The assistant waits for recognition cancellation to complete before detaching the microphone and speaking or executing a fixed action. The command stage has a 40-second window and a visible COMMAND READY indicator; say TIME or SYSTEM CHECK as short read-only aliases. JARVIS TIME and JARVIS HELP are direct read-only phrases even from wake mode. Other commands still require wake, their existing confidence thresholds and any existing confirmation. TraceSpeech reports accepted/rejected fixed phrases and peak audio levels. Actual hardware behavior requires local validation.

## Recognition refinement

Use HELP ME, TELL ME THE TIME, or SYSTEM CHECK after wake; JARVIS HELP ME, JARVIS COMMANDS, and JARVIS SYSTEM CHECK also work directly. The awake grammar now excludes disabled features. Safe read-only phrases accept confidence >=0.55, direct prefixed read-only phrases >=0.60, and question/note input requests >=0.60. All other command thresholds and the separate action confirmation threshold remain 0.85. Note saving still requires confirmation; no rejected hypothesis is executed. Windows engine-level recognition rejections can still occur; local acoustic tests are needed. TraceSpeech lists enabled phrases without logging free-form dictation.
