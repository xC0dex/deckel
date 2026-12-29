# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev      # http://localhost:4180, no HMR: reload after changes
npm run check    # typecheck + tests + build
npx vitest run test/worker/sync.test.ts -t "part of name"  # single test
```

When a task is finished, always commit and push to `main`. The push deploys to production via `.github/workflows/production.yml`; check that the run succeeds. The commit count is the version shown in the app. Renovate also merges into `main`, so pull before starting.

## Conventions

- No comments in code.
- Code and test names are English, documents and commit messages German.
- `KONZEPT.md` explains sync, settlement and security (section 8 has the tricky cases). `DESIGN.md` covers the UI; its sections 9 and 10 override the rest and the prototype. Update both when behaviour changes.

## Invariants

- **Key:** The group key is the only access control. Never store it on the server, log it or put it in a URL the server sees. That is why `invocation_logs` is `false`.
- **Sync:** Every change to a group goes through `commit()` in `src/worker/group.ts`. A `Delta` always contains all changes after `since`, including deleted rows. Repeated requests must stay harmless.
- **Settlement:** Payments with the current `plan_rev` are ticks and not part of the calculation, so ticking never changes other rows.
- **Money:** Calculate only in whole euro cents. Foreign amounts live in `original`.

## Pitfalls

- **Schema:** Change `SCHEMA`, `SCHEMA_VERSION` and `MIGRATIONS` in `group.ts` together. Inserts are positional, so new columns go last.
- **wrangler.jsonc:** Environments do not inherit `durable_objects`, `vars` and `ratelimits`; change them everywhere. A new `JURISDICTION` or Worker `name` makes existing groups unreachable.
- **Build:** Everything is inlined into one page with CSP hashes. Code splitting or a second stylesheet fails the build.
- **Navigation:** Page changes render synchronously (`atOnce`), otherwise the iPhone keyboard does not open on focus.
