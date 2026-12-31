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
- Dashboard command search and row persistence: `pnpm exec vitest run src/__tests__/app/dashboard/commands.test.tsx src/components/Dashboard/__tests__/matches-command.test.ts`
- Offline request checks for scheduled delivery counts, Steam callback replay, release note redirects and partial OpenNode notifications: `pnpm exec vitest run src/__tests__/app/api/scheduled-messages.test.ts src/__tests__/app/verify.test.tsx src/__tests__/app/whats-new.test.ts src/__tests__/app/api/webhooks/opennode.test.ts`
- All tests: `pnpm test`
- Lint ratchet: `pnpm lint`
- Typecheck: `pnpm typecheck`
- Fast static gate: `pnpm check`
- Full quality gate: `pnpm quality`
- Format/fix: `pnpm format:fix` and `pnpm lint:fix`
- Merging, watching the deploy, checking the live site and production indexes: [production release](.agents/skills/dotabod-frontend-verification/references/production-release.md)
- Real Twitch sign-in on localhost: [local Twitch login](.agents/skills/local-twitch-login/SKILL.md)
- GitHub CI workflow: `.github/workflows/ci.yml`
- Manually dispatch CI for a pushed branch: `gh workflow run ci.yml --ref <branch>`
- Watch the dispatched run: `gh run watch --exit-status`

Install dependencies only when package or lockfile inputs changed, or when the installed environment is missing or inconsistent.

To fix a vulnerable package that a parent pins, add an override to `pnpm-workspace.yaml` limited to the vulnerable range. A plain `pnpm install` may answer `Already up to date` and ignore it. Use `pnpm install --no-frozen-lockfile --config.optimistic-repeat-install=false`, then check the lockfile diff and `pnpm why <package>`.

## On the Windows PC

- `python` and `python3` are Microsoft Store placeholders that only print an error. Run Python with uv, in UTF-8 mode so names with accents print: `PYTHONUTF8=1 uv run --no-project python script.py`. Add `--with <package>` for a library.
- `pnpm` is not on the PATH. Use `npx -y pnpm@11.2.2` in its place.
- Package scripts that set a variable first, such as `build:vinext`, fail because pnpm runs them in `cmd`. Run the tools directly from Git Bash: see [Worker verification](.agents/skills/dotabod-frontend-verification/references/worker-verification.md).
- Do not strip the environment with `env -i`. Without `SystemDrive`, Chrome and Node tools create a literal `%SystemDrive%` folder in the repository.

## Verification environment

Run tests, builds, and browser checks locally with isolated fixtures and local services. Finish `pnpm build:vinext` before running Node tests in the same checkout. It generates the Worker Prisma client, so run `pnpm exec prisma generate` afterward to restore the Node client before Vitest.

Production runs the vinext Worker build, not `next start`. For changes to routing, layouts, caching, sessions or database access, follow [Worker verification](.agents/skills/dotabod-frontend-verification/references/worker-verification.md). Passing unit tests and `next build` are not enough.

`next dev` and the builds rewrite `tsconfig.json` and `next-env.d.ts`. Review those edits and leave them out of commits. If `pnpm typecheck` fails inside `.next/types` after a build, that file is left over from the build: delete `.next/types` and run it again.

A new worktree has no `node_modules`. Run `npx -y pnpm@11.2.2 install --frozen-lockfile` there first.

For pre-merge verification, push a feature branch, dispatch `ci.yml` for that branch, and wait for a successful conclusion. Do not merge or push the change to `master` until remote CI passes. A merge deploys to dotabod.com straight away, and it does not apply `supabase/migrations`.

## Code conventions

- Use strict TypeScript and React functional components with hooks.
- Use `@/` imports where configured.
- Follow mobile-first Tailwind patterns and prefer existing utilities/components over new custom CSS.
- Formatting uses Oxfmt: two-space indentation, single quotes, and no semicolons.
- Match the surrounding state-management conventions rather than migrating architecture incidentally.

## App Router

Routes live in `src/app`. There is no `src/pages`.

- Every dashboard page calls `requireDashboardAccess()` itself. The layout stays mounted between pages, so a check there runs only once.
- Pages can't set response headers. Call `sharePage()` to cache one in the Worker, only after its data has loaded and only when the page is the same for every visitor.
- Pages stream, so the response is returned before rendering ends. Anything opened per request in `src/cloudflare-worker.ts` must stay open until the body is sent. `holdUntilSent()` does this for the database client.
- Keep `htmlLimitedBots` in `next.config.mjs` and `nameUserAgent()` in the Worker. Without them, pages with `generateMetadata` send their title, canonical and share tags in `<body>`, and some redirects answer 200.
- Do not add `loading.tsx` or a Suspense boundary above a loader that calls `sharePage()`, `notFound()` or `redirect()`. Streaming then sends the headers first, so the status stays 200 and, from reading the code, the page is no longer cached.
- vinext gives `error.tsx` only `error` and `reset`, not the `retry` in the Next.js docs. To try again, call `router.refresh()` and `reset()`.
- Nobody can click on a stream, so the overlay and widget must stay transparent when they fail and reload themselves. See `src/components/Overlay/overlay-error.tsx`.
- OBS 28 to 30 embeds Chromium 103, and streamers keep using it. Overlays must load there and survive reloading themselves. CI checks both with `scripts/check-old-obs.mjs`; passing in current Chrome proves nothing about it. When browser code needs a newer function, add it to `src/lib/old-browser-support.ts`.
- Browser code may import only types from `@prisma/client`. Take the values from `src/utils/subscription-enums.ts`, or the whole Prisma runtime ships to visitors and CI fails.
- Response headers are set in three places: `next.config.mjs`, `public/_headers` for static files, and `src/lib/install-script.ts`. Redirects defined in `next.config.mjs` get none of them.
- Error boundaries must rethrow errors that have a `digest`. That is how `redirect()` and `notFound()` work.
- `HEAD` runs a route's `GET` handler. Use another method for new routes that write.
- Read input with `readQuery()` and `readBody()` from `@/lib/api/request`. Signed webhooks need the raw `request.text()`.
- Anything public that looks up a streamer must filter `bannedAt: null`, so a banned name answers exactly like one that does not exist. `src/__tests__/app/banned-profiles.test.ts` compares the two.
- Public pages show before React runs, except those listed in `src/lib/shows-before-scripts.ts`. Look at a new or changed one with scripts turned off. If it looks wrong, add its antd components to `scripts/generate-antd-styles.mjs` or add the page to that list. No test catches this.
- Usernames are top-level routes. Test for the dashboard with `isDashboardPath()`, because `startsWith('/dashboard')` also matches `/dashboard_guy`.
- Keep `resolveForWorkers` in `vite.config.ts`. Without it the Worker bundles Prisma's Node build and every query fails.
- In tests, wrap components in `Navigation` from `src/__tests__/utils/navigation.tsx` and call route handlers with `apiRequest()` and `routeContext()` from `src/__tests__/app/api/api-fixtures.ts`.

## Tests and verification

- Put tests in adjacent `__tests__` directories and follow nearby test patterns.
- Test through dependency seams and injected fakes. Avoid introducing new module mocks when a dependency seam is practical.
- Use `vi.stubEnv()` for environment changes and reset mocks between tests.
- Add regression tests for behavior changes when they meaningfully demonstrate the result. Use proportionate validation for prose, formatting, generated output, and low-impact configuration changes.
- For visual changes, inspect the rendered result at affected desktop and mobile sizes. Use the project verification skills only when their route/scope matches or production-bundle browser verification is needed.
- When moving or replacing a page, compare it with the live site at desktop and mobile sizes: layout, title, canonical, robots and cache headers. Then click to it from another page as well as loading it directly.
- After an intended change to an Oxlint config, `pnpm lint` reports a policy change. Fix all findings first, delete `tools/quality/oxlint-baseline.json`, then run `OXLINT_BASELINE_BOOTSTRAP=1 node tools/quality/verify-oxlint-baseline.ts --bootstrap`. Never do this to hide findings.
- `.gitignore` hides new folders in `.agents/skills`. Add an exception there, and a pointer in `.claude/skills`, or the skill stays on one machine.
- During implementation, run targeted checks. Before PR readiness, run `pnpm quality` and `pnpm test`, and require the GitHub `CI` workflow to pass; distinguish pre-existing failures from regressions.

Finish when the requested behavior is implemented, the affected surface has been inspected, and relevant checks pass. Report any blocked or unverified requirement with the specific reason and the smallest next step.
