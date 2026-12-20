# Nexora Dashboard — Phase 9 workspace

This recovery branch uses the local HTTP task and AI APIs instead of the legacy WebSocket interface. The original design remains in Git history. Start the Phase 8 secure JARVIS branch on 127.0.0.1:8082 with a local token. Then run the dashboard:

```powershell
npm.cmd ci --include=dev
npm.cmd run dev -- --hostname 127.0.0.1 --port 3010
```

Open http://127.0.0.1:3010. Enter the same local token generated for JARVIS. The dashboard verifies the expected backend phase and authenticates by listing tasks. Tokens are kept in React state only, never localStorage or environment files. Disconnect clears the session. The same-origin API accepts only fixed loopback hosts/origins and allowlisted operations against 127.0.0.1:8082. No remote deployment is supported.

Features: typed local AI chat, opt-in memory, structured planning, save/approve/start/manual completion/cancel/remove plans, memory count and deletion. No native execution. Voice/WebSocket and Gravity integration remain pending. Docker and PostgreSQL are not required for this workspace.

Run npm.cmd run lint, npx.cmd tsc --noEmit and npm.cmd run build. Dependency security upgrades are required before production. Run only on loopback. Local end-to-end Windows testing remains required.

## Phase 10 diagnostics

The System tab lists the fixed backend capability registry and can read local resources, OS and clock information. Requires the Phase 10 backend (implementationPhase: 10). Existing phase: 8 API compatibility is retained. No native execution, file access, or application launching is enabled.

## Phase 11 approved applications

The Applications tab lists Notepad and Calculator from the local backend. Launching is off by default. On Windows, start the Phase 11 core with JARVIS_APP_LAUNCH_ENABLED=1 if you want to test this feature. Click Request launch, review the expiring confirmation, then click Confirm launch. The API reports a launch request, not proof a window opened. The recent request list is in memory. No arbitrary command, argument, path or automated AI launch is available. Live Windows testing required.

## Phase 12 voice assistant

Voice controls in AI Chat support one-phrase browser speech recognition (English or Kiswahili, depending on browser support) and optional speech playback using installed local system voices only. Microphone permission and explicit opt-in are required before each session; the user starts recognition manually. Browser recognition may process audio remotely, so it is not guaranteed offline. Nexora does not record audio. Transcripts populate the editable question field and require Send question; voice cannot trigger applications or tasks. Microphone and playback stop when leaving Chat, disconnecting, or starting a request. Local voice availability varies by Windows language packs and browser. Typed chat always remains available. Manual tests: deny permission, stop recording, edit transcript, send, read and stop reply, switch tabs while listening, disconnect, and test unsupported browsers. No new backend or packages required.

## Phase 13 local project workspace

Projects tab uses the browser directory picker with explicit user selection. Only relative names and sizes are inspected; file contents are never read. No file handles or metadata are persisted or sent to the backend. Hidden files, common dependency/build folders and common secret names are excluded (not a comprehensive secret scanner). Inventory scans up to 20,000 selected entries, retains up to 2,000 visible paths and reports truncation. Technology hints come from filenames only. Prepare review plan transfers only counts and technology hints into the editable Planner objective; the user must manually generate it. Clear workspace or disconnect removes the inventory from page state. No file editing, deletion, upload, remote scanning, shell access, or automated code analysis. Requires browser directory picker support; test on Windows with a non-sensitive sample folder. CI runs metadata filtering and limits tests.

## Phase 14: GitHub public repository integration

Open Integrations, enter owner/repository or an HTTPS GitHub repository URL, and click Inspect repository. Requires the authenticated local core, internet access, and GitHub's unauthenticated REST API. Only fixed GET requests to api.github.com are used; the local JARVIS token is never forwarded to GitHub. Returns public metadata, up to ten open issues sampled from 30 entries (excluding pull requests), and up to ten workflow runs. Unavailable secondary results are shown separately. No credentials, private repositories, writes, persistent external data, or automatic monitoring. GitHub rate limits apply; a local five-second cooldown also applies. Prepare review plan transfers only summary counts into an editable goal. Live integration testing is required; CI tests identifier validation and response projection.

## Phase 15: Gravity status

The Gravity tab checks the separate read-only status service from nexora-gravity branch feature/local-status-recovery at http://127.0.0.1:8081. It requires local JARVIS authentication, sends no token to Gravity and displays service reachability, optional PostgreSQL connectivity and expected table presence. It does not expose row data, credentials, migrations or enterprise functionality. Without PostgreSQL, the status service is still usable and displays Not configured. Centralized persistence and multi-user accounts remain future work.

## Phase 16 local accounts

Open /accounts or Accounts in the dashboard. Requires the separate Gravity account service with GRAVITY_ACCOUNTS_ENABLED=1 and a locally initialized admin. The portal supports login, logout, member creation, listing and disable/revocation by administrators. Account bearer tokens stay in page state and are forwarded only to Gravity; JARVIS owner tokens are never accepted as account sessions. Members cannot access shared projects or AI through this portal yet. Account data is stored locally as salted password hashes, not PostgreSQL. No public registration, remote hosting or password recovery. Browser and live Windows testing required.

## Phase 17: read-only workflows

Open Workflows after authenticating as the local JARVIS owner. Choose Computer health or Nexora readiness, review the fixed steps and start manually. The server verifies the local owner token, executes bounded read-only checks sequentially against fixed loopback endpoints, and reports pass/attention/failure. No JARVIS token is forwarded to Ollama or Gravity. A single workflow may run at a time per server process. Reports contain only limited status summaries, remain in page state (last ten), and clear on disconnect or reload. No scheduled execution, custom code, arbitrary URLs, file changes or application launch. Ollama model presence does not prove inference works, and table presence does not prove complete database readiness. Local end-to-end tests remain required.

## Phase 18: portable Windows desktop launcher

This is a source-based launcher, not an MSI/EXE installer. Node.js 22 or later and the installed recovery repositories are required. Use the three established folders under your Windows home directory: nexora-dashboard-integrated (this repository), nexora-jarvis-secure (feature/secure-local-core), nexora-gravity-secure (feature/local-status-recovery). Install each repository's dependencies first (Gravity: npm ci --ignore-scripts --include=dev). Build the dashboard with npm.cmd run build. Stop any existing Nexora services manually before launching. Do not start legacy Gravity or the original JARVIS service.

Double-click Launch-Nexora.cmd or run npm.cmd run desktop. The launcher rejects occupied ports 8082, 8081, 3010, starts only the known local entry points, checks health and opens an Edge app-mode window if Edge is installed. Otherwise open http://127.0.0.1:3010. A fresh random JARVIS token is displayed only in the local launcher console; enter it manually, never share it. Keep the console open; Ctrl+C stops the child services it started. Ollama is not started or installed by the launcher; start it separately if needed. Gravity's database is optional. Memory, application launching and Gravity accounts are disabled by default unless the corresponding process environment flags are explicitly set; the Gravity database URL is forwarded only to Gravity. The launcher does not install packages, modify user files, kill pre-existing processes, create startup entries, or use administrator privileges. Optional Create-Nexora-Shortcut.cmd creates one desktop shortcut and refuses to replace an existing one. No automatic updates. Actual Windows app-mode launch and shutdown testing required. Local-only preview; dependency security upgrades are required before distribution.

## Phase 19: cross-repository release review

See docs/RELEASE-READINESS.md. CI integration uses pinned recovery backends, disposable data, mock Ollama and real loopback HTTP. The separate dependency audit gate checks production dependencies across all repositories. Do not run the fixture suite against an existing installation. Linux integration does not prove actual Windows behavior, real model generation, browser audio, real PostgreSQL or production readiness.

## Phase 20: v0.1.0 developer preview candidate

See [release guide](docs/DEVELOPER-PREVIEW.md) and [source manifest](release/preview-manifest.json). The Phase 19 integration job passed, but all three production dependency gates failed. Distribution and local launch of this candidate are blocked pending dependency remediation and Windows acceptance. No public release is published. The manually dispatched remediation workflow produces review-only package patches and audit reports; it never commits, deploys, disables the audit gate, or forces a major dependency upgrade.

## Hands-free navigator

See docs/HANDS-FREE-NAVIGATOR.md. Explicit microphone session and fixed spoken actions; no unrestricted computer automation.


## Source-backed architecture review

```mermaid
flowchart LR
N0["Browser dashboard"] --> N1["Same-origin API"] --> N2["Local JARVIS core"]
```

## Actual selected project structure

```text
nexora-dashboard/
src/app/
  accounts/
  api/
  globals.css
  gravity-workspace.tsx
  layout.tsx
  page.tsx
  project-workspace.tsx
  repository-summary.ts
  repository-workspace.tsx
  voice-command.ts
  voice-controls.tsx
  voice-navigator.tsx
  workflow-definitions.ts
  workflow-runner.ts
  workflow-workspace.tsx
  workspace-inventory.ts
scripts/
  Start-HandsFree.cmd
  desktop-launcher.cjs
  integration-smoke.cjs
  native-wake-word.ps1
  prepare-windows.ps1
  upgrade-candidate/
  whisper-model-compare.py
  whisper-probe.py
  whisper-requirements.txt
docs/
public/
release/
tests/
package.json
package-lock.json
README.md
```

Selected source paths from repository listings; unexpanded directories and ancillary root configuration are omitted.

## Engineering findings and release gates

Page calls /api/jarvis and /api/workflows with bearer token. Review proxy allowlists, voice permission boundaries and Next.js 14.2.3 dependency security. Verify local integration and workflows; do not infer Gravity connectivity from component presence.

```powershell
npm.cmd run lint
npx.cmd tsc --noEmit
npm.cmd run build
```

Follow the existing local installation instructions above. No verified public deployment; preserve loopback-only operation. Capture genuine screenshots and verify live local behavior before claiming completion. This audit inspected source entry points and manifests; no runtime tests or application changes performed.
