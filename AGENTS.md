# Dotabod frontend agent guidance

This repository contains the Dotabod website, dashboard, and OBS overlay. It is a Next.js application using TypeScript, React, Tailwind CSS, Redux, Prisma/Postgres, and the MongoDB driver for notable players.

## Work safely

- Inspect `git status --short` before editing and preserve unrelated changes.
- Follow the user's requested scope. Do not commit, deploy, send external messages, delete data, or mutate production unless that action is authorized.
- Before database work, identify the schema source of truth and effective target without printing credentials. Use disposable local databases for experiments.
- Keep secrets and real user data out of source, tests, logs, and reports.

## Commands

- Local production build: `pnpm build-local`
- Targeted test: `pnpm exec vitest run <test file or pattern>`
- Dashboard command search and row persistence: `pnpm exec vitest run src/__tests__/pages/dashboard/commands.test.tsx src/components/Dashboard/__tests__/matches-command.test.ts`
- Offline request checks for scheduled delivery counts, Steam callback replay, release note redirects and partial OpenNode notifications: `pnpm exec vitest run src/__tests__/pages/api/scheduled-messages.test.ts src/__tests__/pages/verify.test.tsx src/__tests__/pages/whats-new.test.ts src/__tests__/pages/api/webhooks/opennode.test.ts`
- All tests: `pnpm test`
- Lint ratchet: `pnpm lint`
- Typecheck: `pnpm typecheck`
- Fast static gate: `pnpm check`
- Full quality gate: `pnpm quality`
- Format/fix: `pnpm format:fix` and `pnpm lint:fix`
- GitHub CI workflow: `.github/workflows/ci.yml`
- Manually dispatch CI for a pushed branch: `gh workflow run ci.yml --ref <branch>`
- Watch the dispatched run: `gh run watch --exit-status`

Install dependencies only when package or lockfile inputs changed, or when the installed environment is missing or inconsistent.

## On the Windows PC

- `python` and `python3` are Microsoft Store placeholders that only print an error. Run Python with uv, in UTF-8 mode so names with accents print: `PYTHONUTF8=1 uv run --no-project python script.py`. Add `--with <package>` for a library.
- `pnpm` is not on the PATH. Use `npx -y pnpm@11.2.2` in its place.

## Verification environment

Run tests, builds, and browser checks locally with isolated fixtures and local services. Finish `pnpm build:vinext` before running Node tests in the same checkout. It generates the Worker Prisma client, so run `pnpm exec prisma generate` afterward to restore the Node client before Vitest.

For pre-merge verification, push a feature branch, dispatch `ci.yml` for that branch, and wait for a successful conclusion. Do not merge or push the change to `master` until remote CI passes.

## Code conventions

- Use strict TypeScript and React functional components with hooks.
- Use `@/` imports where configured.
- Follow mobile-first Tailwind patterns and prefer existing utilities/components over new custom CSS.
- Formatting uses Oxfmt: two-space indentation, single quotes, and no semicolons.
- Match the surrounding state-management and pages/app-router conventions rather than migrating architecture incidentally.

## Tests and verification

- Put tests in adjacent `__tests__` directories and follow nearby test patterns.
- Test through dependency seams and injected fakes. Avoid introducing new module mocks when a dependency seam is practical.
- Use `vi.stubEnv()` for environment changes and reset mocks between tests.
- Add regression tests for behavior changes when they meaningfully demonstrate the result. Use proportionate validation for prose, formatting, generated output, and low-impact configuration changes.
- For visual changes, inspect the rendered result at affected desktop and mobile sizes. Use the project verification skills only when their route/scope matches or production-bundle browser verification is needed.
- During implementation, run targeted checks. Before PR readiness, run `pnpm quality` and `pnpm test`, and require the GitHub `CI` workflow to pass; distinguish pre-existing failures from regressions.

Finish when the requested behavior is implemented, the affected surface has been inspected, and relevant checks pass. Report any blocked or unverified requirement with the specific reason and the smallest next step.
