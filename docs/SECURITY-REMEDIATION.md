# Phase 21 — security remediation experiments

The release candidate's integrated test passed; all production audit gates failed. This phase runs compatible lockfile-only remediation against immutable source revisions, preserving the original lockfiles and all release gates. CI publishes proposed package files, audit results and diffs for review; none are installed on the user's workstation or committed automatically.

Gravity additionally tests a minimal isolated runtime with only Fastify, pg and dotenv, copying only the three recovery server entry/module files and two existing test files into a disposable runner directory. It does not start the legacy enterprise engine or run its reset script. The existing repository and local database are unchanged. This is a dependency minimization experiment, not a migration.

The dashboard's unsupported framework requires a separate reviewed Next.js migration if the compatible remediation cannot resolve its critical findings. Do not use npm audit fix --force as a blanket fix. A passing candidate audit and tests are necessary but not sufficient: apply reviewed package changes in dedicated branches, rerun pinned cross-repo tests and Windows acceptance, and rotate legacy exposed credentials before release.

The remediation workflow starts on changes to its own definition and can also be manually dispatched. Read-only checkout permissions; no repository writes, deploys, or release publication. Audit artifacts expire after seven days.
