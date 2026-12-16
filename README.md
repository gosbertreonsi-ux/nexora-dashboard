# NEXORA Gravity — Dashboard

Next.js / TypeScript command console for the local JARVIS core.

## Services

| Service | Repository | Local address |
| --- | --- | --- |
| Dashboard | [nexora-dashboard](https://github.com/gosbertreonsi-ux/nexora-dashboard) | http://127.0.0.1:3010 |
| JARVIS | [nexora-jarvis](https://github.com/gosbertreonsi-ux/nexora-jarvis) | ws://127.0.0.1:8080/jarvis-core |
| Gravity enterprise engine | [nexora-gravity](https://github.com/gosbertreonsi-ux/nexora-gravity) | http://localhost:8081 (separate service) |

Gravity is not yet integrated into this dashboard. Docker is not required for running the dashboard alone.

## Windows development (PowerShell)

Use a maintained Node.js release compatible with the locked dependencies (Node 22 recommended).

```powershell
npm.cmd ci
if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }
npm.cmd run dev -- --hostname 127.0.0.1 --port 3010
```

Open http://127.0.0.1:3010. The dashboard starts offline. Use only the JARVIS feature/secure-local-core branch, which requires a 64-character hexadecimal token generated locally. Paste it into the password field, click Connect local core, and clear the clipboard. The dashboard marks the session connected only after READY. Never use the original unauthenticated native-control backend. No remote access or production deployment is supported by this configuration.

The public WebSocket configuration accepts only localhost, 127.0.0.1 or ::1 and contains no credentials. Use the Connect local core button after the secured backend is running. Microphone commands are enabled only when connected. The browser's speech-recognition service may process audio externally depending on the browser.

## Checks

```powershell
npm.cmd run lint
npx.cmd tsc --noEmit
npm.cmd run build
npm.cmd audit
```

The locked Next.js version is retained for recovery; review and update dependencies before deployment. The dashboard shows read-only RAM and CPU core telemetry without synthesizing it. Typed and microphone commands are supported after authentication. Enterprise authentication is a separate future task. Do not store production API keys in browser storage or NEXT_PUBLIC environment variables.
