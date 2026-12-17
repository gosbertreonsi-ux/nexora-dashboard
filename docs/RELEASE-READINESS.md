# Nexora Phase 19 release review

## Verified before this change

JARVIS, Gravity and dashboard unit/build CI passed on their respective recovery branches. This does not establish complete integration or production security. The integration workflow pins the backend commits and runs real HTTP services in an isolated Linux runner with synthetic fixture credentials, temporary data, and a mock Ollama endpoint.

## Release blockers

- Dashboard Next.js 14.2.3 is old and previous local audit reported high/critical findings. Upgrade through a reviewed lockfile change; run production dependency audits. The dependency-release-gate job fails on high/critical advisories (or audit service errors).
- Legacy Gravity contains committed credentials, broad network exposure and destructive provisioning. Rotate exposed credentials; do not use the legacy startup, compose or init-db path. This branch does not erase repository history.
- Real Windows installation: previous esbuild EPERM prevented dependency installation. Verify npm ci, TSX, all service starts and graceful shutdown without killing unrelated projects.
- Live Ollama generation and speech recognition/playback are not verified by Linux fixture tests. Voice recognition may use a browser provider; local speech voices depend on installation.
- PostgreSQL readiness checks are read-only table-presence probes. No migration or tenant isolation is validated; account data and JARVIS task/memory data remain local files.
- Real Windows launch of Notepad/Calculator and shortcut/app-mode behavior require manual user testing. Default is disabled.
- Public GitHub integration requires network access; no private repo access. Browser folder inventory does not read source files.
- Production auth, TLS, tenant-scoped AI, shared workspaces, recovery, installer signing and updates are not implemented.

## Acceptance

Do not claim production-ready or publish a public binary until dependency gate and local acceptance tests pass and legacy credential exposure is remediated. A local developer preview can be considered after the owner verifies the local setup. Test-only data is isolated; no existing DB tables or user files are changed.

## Windows manual acceptance checklist

1. Verify installed Node and dependency installation, stop existing secured services and check ports 3010, 8081, 8082 are free.
2. Start Ollama and check qwen2.5:3b is available; exercise real chat, memory and draft planning.
3. Build dashboard, start the portable launcher, enter the displayed token privately and run both diagnostic workflows.
4. Test authorized app launching only if explicitly enabled; verify cancellation, expiry and actual windows.
5. Verify folder selection, excluded files, browser microphone denial/stop behavior and local playback.
6. Verify optional Gravity accounts with isolated sample credentials; test member denied owner access.
7. Configure authorized local PostgreSQL connection only if desired; never run destructive legacy initialization. Check readiness.
8. Stop via Ctrl+C, confirm only intended child services stop; verify data persists if enabled.

## Phase 20 result

Integrated HTTP testing passed (job 153867279737), but all dependency-release-gate jobs failed. The developer preview candidate is documented, not distributed. See docs/DEVELOPER-PREVIEW.md for current evidence and release conditions.
