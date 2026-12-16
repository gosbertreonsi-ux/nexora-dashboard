# NEXORA Gravity — Dashboard

Next.js / TypeScript command console for the local JARVIS core.

## Services

| Service | Repository | Local address |
| --- | --- | --- |
| Dashboard | [nexora-dashboard](https://github.com/gosbertreonsi-ux/nexora-dashboard) | http://localhost:3010 |
| JARVIS | [nexora-jarvis](https://github.com/gosbertreonsi-ux/nexora-jarvis) | ws://localhost:8080/jarvis-core |
| Gravity enterprise engine | [nexora-gravity](https://github.com/gosbertreonsi-ux/nexora-gravity) | http://localhost:8081 (separate service) |

Gravity is not yet integrated into this dashboard. Docker is not required for running the dashboard alone.

## Windows development (PowerShell)

Use a maintained Node.js release compatible with the locked dependencies (Node 22 recommended).

```powershell
npm.cmd ci
if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }
npm.cmd run dev -- --hostname 127.0.0.1 --port 3010
```

Open http://localhost:3010. The dashboard starts offline. Do not connect to the original JARVIS backend until it has been secured: it currently exposes native Windows actions through an unauthenticated WebSocket and binds to all interfaces. Restrict the backend to loopback, validate the dashboard origin, authenticate requests and confirm sensitive actions before use. No remote access or production deployment is supported by this configuration.

The public WebSocket configuration accepts only localhost, 127.0.0.1 or ::1 and contains no credentials. Use the Connect local core button after the secured backend is running. Microphone commands are enabled only when connected. The browser's speech-recognition service may process audio externally depending on the browser.

## Checks

```powershell
npm.cmd run lint
npx.cmd tsc --noEmit
npm.cmd run build
npm.cmd audit
```

The locked Next.js version is retained for recovery; review and update dependencies before deployment. The dashboard ignores non-text telemetry messages rather than synthesizing them. Live telemetry UI and enterprise authentication are separate future tasks. Do not store production API keys in browser storage or NEXT_PUBLIC environment variables.
