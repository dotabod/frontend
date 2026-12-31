---
name: local-twitch-login
description: Run Dotabod on localhost with real Twitch sign-in and a throwaway database. Use to test login, logout, sessions, the signed-in dashboard, or anything that needs a real Twitch account locally.
---

# Local Twitch login

```bash
node scripts/local-login.mjs            # next dev
node scripts/local-login.mjs --worker   # the production Worker build in dist/
```

Then open <http://localhost:3000/login>. The script reads the Twitch app from Doppler, starts Postgres 17 in Docker on port 55434, applies the Prisma schema and starts the server.

If the page only needs a signed-in user, not Twitch, use `sign-in-fixture.mjs` from step 5 of [Worker verification](../dotabod-frontend-verification/references/worker-verification.md) instead.

## Why it works

- The development Twitch app has `http://localhost:3000/api/auth/callback/twitch` registered. Use exactly `localhost` and port 3000. `127.0.0.1` or another port fails at Twitch.
- Its credentials are in Doppler project `dotabod-frontend`, config `preview_matt_local`. The `prd` config is a different Twitch app with live Stripe and PayPal keys, so never run locally with it.
- Sign-in writes the user to the database. The database URLs in `preview` and `prd` can't be reached from outside, so sign-in through them fails after Twitch returns.

The script takes only the Twitch client ID, client secret and bot ID from Doppler. The config also holds shared HubSpot, Sentry and bot tokens, which a local run should not use.

## First-time setup

1. Start Docker.
2. Install the Doppler CLI: `winget install Doppler.doppler`, or `brew install dopplerhq/cli/doppler`. On Windows, open a new terminal afterwards.
3. From the repository root, run `doppler login --scope .`. It prints a code and opens a page asking for it. Doppler signs in with GitHub.

If the credentials ever go missing, search the T3 threads on the linked machines for `doppler` before creating a new Twitch app.

## Worker build

Build it with steps 1 and 2 of [Worker verification](../dotabod-frontend-verification/references/worker-verification.md), then run `node scripts/local-login.mjs --worker` in a new shell. The script replaces the build's dummy Twitch values. Rebuild after every code change, because `dist/` does not update itself. Step 1 also starts a database that this login does not use; remove it with `docker rm --force --volumes dotabod-worker-pg`.

## What to check

1. Signed out, `/dashboard/commands` redirects to `/login`.
2. **Sign in with Twitch** returns to `/dashboard`. Twitch skips its consent screen if the account already approved the app.
3. Reload, change a setting, reload again. The session and the setting both stay.
4. Avatar menu, then **Logout**, returns to `/` signed out.
5. Signed out, pick Annual under `/#pricing` and sign in. It returns to billing with Annual still chosen.

Check the saved account without printing tokens:

```bash
docker exec dotabod-login-pg psql -U postgres -d dotabod_login -c 'select provider, requires_refresh, access_token is not null as has_token from accounts'
```

## Driving it with a browser tool

- Reject the cookie banner first. It covers the lower sidebar links.
- Sign out before opening `/login`. With a live session it redirects to the dashboard, so the Twitch button never appears.
- Hover the avatar, then click the **Logout** menu item, and wait for `/` before going on.
- Twitch must already be signed in there. If it asks for a password, hand over to the user.
- To test a cancelled sign-in, open `/api/auth/callback/twitch?error=access_denied` while signed out.

## Expected failures

- Checkout says it couldn't open, because Stripe is a dummy key and no prices are set.
- `/api/get-language-progress` returns 500 without a Crowdin token.
- The account starts empty and on the free plan. Production data is not copied.

## Clean up

- Stop the server with Ctrl+C. The database holds real Twitch tokens for whoever signed in, so remove it when done: `docker rm --force --volumes dotabod-login-pg`
- `next dev` rewrites `tsconfig.json` and `next-env.d.ts`, and appends Next.js notes to `AGENTS.md`. Leave those edits out of commits.
