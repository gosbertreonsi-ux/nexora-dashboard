# Nexora v0.1.0 Developer Preview — release candidate

**Distribution status: BLOCKED.** This is a source-based engineering candidate on recovery branches, not a published release, supported installer, or production deployment.

## Included

Local Qwen chat, optional local memory, manual planning and task lifecycle, read-only computer diagnostics, optional confirmed Notepad/Calculator launching, opt-in browser speech input and local voice playback, user-selected folder metadata inventory, public GitHub inspection, optional Gravity/PostgreSQL readiness, separate local accounts, fixed diagnostic workflows, and a portable Windows launcher.

## Evidence

Phase 19 run 49923267228: integrated HTTP test job passed using the pinned backends, temporary data and mock Ollama. Dashboard validation run 49923266736 passed. The production dependency audit jobs failed:
- Dashboard: 3 findings (2 high, 1 critical), including Next.js, PostCSS and source-map-js.
- JARVIS: 4 findings (3 moderate, 1 high), including ws.
- Gravity: 30 findings (10 moderate, 18 high, 2 critical), including legacy transitive dependencies.

These are package audit counts, not evidence of successful exploitation. The integration success does not override the security gate. Legacy Gravity contains exposed credential defaults and destructive provisioning; rotate previously exposed credentials and never run the legacy reset script.

## Reproducible source layout

Use the recovery refs in release/preview-manifest.json. The dashboard candidate is the commit containing this manifest; the two backend commits are pinned. Do not replace existing working directories or check out over uncommitted work. Prefer fresh clones if needed. Keep this source layout isolated from other projects. Node.js 22 or later, the three source directories and their reviewed dependency lockfiles are required. Docker is optional; the recovery services bind only to 127.0.0.1.

## Security remediation before startup or distribution

1. Resolve package advisories on separate reviewed branches, without blindly forcing breaking updates. Dashboard needs a reviewed supported Next.js migration, matching React and ESLint changes, and a regenerated lockfile. JARVIS requires patched runtime WebSocket/server dependencies. Gravity needs to minimize unused legacy dependencies or update them with regression tests.
2. Run npm audit --omit=dev --audit-level=high in each repository. An audit error, timeout or nonzero exit is a failed gate, not a pass.
3. Run the individual unit/build checks and the pinned cross-repository suite again against the revised commits. Update the manifest and workflow pins together.
4. Rotate any exposed legacy credentials; review Windows installation, actual Ollama, PostgreSQL and local browser/desktop behavior using docs/RELEASE-READINESS.md.

## Local developer installation after the gates are resolved

Run the following separately in each verified source folder after reviewing the lockfiles:
- JARVIS: npm.cmd ci --include=dev; npm.cmd test.
- Gravity: npm.cmd ci --ignore-scripts --include=dev; npm.cmd run test:status. Never execute legacy init-db.
- Dashboard: npm.cmd ci --include=dev; npm.cmd run lint; npx.cmd tsc --noEmit; npm.cmd run build.
- Start Ollama separately and verify the expected model qwen2.5:3b. Real inference is not covered by the mock test.
- Stop old Nexora services manually. Run npm.cmd run desktop in the dashboard folder, or use Launch-Nexora.cmd. Enter the freshly generated local token privately. Do not use a public tunnel or bind the services to a public interface.
- Use Workflows > Nexora readiness and Computer health, then complete the manual acceptance checklist. Optional Windows app launching, memory, Gravity accounts and database configuration remain opt-in.

Do not run the isolated integration fixture script on an existing workstation. Do not share token/credentials. No public release tag, installer or binary is authorized by this candidate.

## Known limitations

No signed installer, shared multi-tenant AI, centralized task or account storage, offline speech recognition, private GitHub OAuth, autonomous OS actions or scheduled workflow engine. Local Windows and real model/database testing are outstanding. Account data is separate from the owner's local JARVIS access. The original repository main branches and production systems are outside this release candidate.
