# Phase 22 — framework security upgrade candidate

Phase 21 remediation run 50034340843 verified zero production dependency findings and passing tests for the JARVIS compatible candidate and the isolated minimal Gravity package. Their exact tested package artifacts are now committed on separate branches:
- JARVIS feature/security-dependencies: 056532ee5b0794dc4ea7e26b91bc303e0038e76a
- Gravity feature/minimal-secure-runtime: cef4a3b8413f3014fa4058226f18021b96d4b9f1

The dashboard's compatible remediation still had two production findings (one high, one critical). This experimental branch generates a Next.js 16 / React 19 candidate with matching ESLint 9 and React type definitions, using the official framework migration approach. Next.js 16 replaces next lint with ESLint CLI; the flat config retains Next core web vitals rules. It resolves stable versions within the selected major lines and captures the exact lockfile in the review artifact. No candidate lockfile is applied automatically. The prior recovery branch is unchanged.

CI tests the candidate dashboard, builds it, checks the production dependency audit and runs the isolated HTTP integration suite against the two pinned remediated backend commits if the preceding tests succeed. Failed checks remain failures. Generated package files must be reviewed and applied to a dedicated branch only after verification. There is no deployment, public release or actual Windows acceptance in this workflow.

Official migration guide: https://nextjs.org/docs/app/guides/upgrading/version-16

## Phase 23 migration corrections

The first Next 16.5.3 / React 19.3.1 candidate reported zero production dependency findings and passed unit tests, but React effect lint rules failed in the voice controls and unused legacy AuthContext. This branch removes the unused legacy provider (which persisted old API credentials in localStorage), replaces direct state updates for browser support with a hydration-safe external snapshot, and defers initial speech voice enumeration and disabled-control state cleanup. Microphone and speech cancellation remain immediate in the effect. Existing browser localStorage entries are not accessed or removed. The framework candidate pins the previously tested direct framework versions; generated transitive lockfiles remain review-only until validation. Re-run all tests before installation.
