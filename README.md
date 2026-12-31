# Dotabod Frontend 👨‍💻

Welcome to the open source UI for Dotabod! This repository includes the overlay used in OBS, a dashboard to manage all settings, and the https://dotabod.com homepage.

## About Dotabod 🎮

Dotabod is a platform designed to enhance the experience of Dota 2 streamers and viewers. By providing real-time stats, twitch bets, mmr tracking, and more, Dotabod allows viewers to engage with Dota 2 streams in new and exciting ways.

## Installation 🛠️

1. Clone the repository & copy the example environment file

```bash
git clone https://github.com/dotabod/frontend.git
cd frontend

# Fill out the values in .env with your own
cp .env.example .env
```

1. Install dependencies

```bash
pnpm install
```

1. Setup your postgres database

```bash
pnpm prisma db push
```

1. Start the development server

```bash
pnpm dev
```

1. Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

1. [Alter the frontend to use moderator scopes](https://github.com/dotabod/frontend/blob/3d884389f4b448fcf67ce5c149f265bbe9394ee4/src/lib/auth.ts#L42), then login with your chatbot

1. Undo the moderator scope changes and login with a normal twitch user that you want to stream on

## Signing in locally

Run `node scripts/local-login.mjs` to use real Twitch sign-in on <http://localhost:3000> with a throwaway database. Setup, checks and cleanup are in the [local Twitch login guide](.agents/skills/local-twitch-login/SKILL.md).

## Homepage verification

Run `pnpm verify:homepage` after installing dependencies. This builds and serves the production homepage locally, then checks the header, footer, Pricing link and keyboard billing selection in Chromium at 1440, 390 and 320 pixels. It needs no database or login. Set `CHROMIUM_BIN` if Chrome or Chromium is installed outside the standard macOS or Linux locations.

Inspect the six screenshots and `homepage-audit.json` in `artifacts/homepage/`. The accessibility checks cover the header navigation and billing period selector. See the [verification harness](.agents/skills/dotabod-frontend-verification/references/verification-harness.md) for port overrides and build reuse.

## Cloudflare Preview authentication

### Production and development

`frontend` is the production Worker, with production Hyperdrive and `NEXTAUTH_URL=https://dotabod.com`. `frontend-dev` is a separate Worker for development, built with `pnpm run build:vinext:dev` and deployed with `pnpm exec wrangler deploy --name frontend-dev`. Cloudflare's Vite plugin selects `env.dev` at **build time**, not at deploy time.

The public dev site has been off since December 2026: `dev.dotabod.com` is detached, the Worker's `workers.dev` and preview URLs are disabled, and its Workers Builds trigger watches the placeholder branch `dev-deploys-disabled`. Before bringing it back, put it behind Cloudflare Access. Then attach the custom domain to `frontend-dev` again and point the build trigger at `cloudflare-dev`.

Run `pnpm exec vitest run scripts/__tests__/cloudflare-dev.test.mjs` to check the effective dev configuration offline. The test catches inherited public URLs and configured routes. Check DNS, custom domains, Access and build triggers separately in Cloudflare.

To run the production bundle locally, build it with `pnpm run build:vinext`, then start it with `pnpm run start:vinext`. Pages that need no data work without a database. For the rest, the Worker connects to `dotabod_test` on `127.0.0.1:5432` as `postgres`. To use another database, set `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE` to a URL that includes a password, even if the server ignores it. Stop the old Worker before starting a new build, or the port keeps serving the old one.

Development uses Doppler's `preview` configuration, preview Hyperdrive, test payments, and `NEXTAUTH_URL=https://dev.dotabod.com`. Sync its runtime secrets with `pnpm run cloudflare:dev-secrets:sync`. Production users/settings are not copied into the development database. Some third-party integration credentials remain shared; separate deployments do not imply every external service is sandboxed.

The production auth URL must be set in both Workers runtime secrets and Workers Builds variables. Do not change the public `dotabod.com`/`www` DNS until cutover is approved and verified. Keep the existing Twitch callbacks for production and dev.

### Branch previews

Previews of the `frontend` Worker sit behind Cloudflare Access, through the `frontend Worker previews` application. Opening one takes a one-time PIN sign-in with an allowed email. Automated callers, including payment provider callbacks, stop at the login page.

Set the Workers Builds **Preview deploy command** to `pnpm run cloudflare:preview:deploy` after this script is available on the deployed branch. Keep the build command as `pnpm run build:vinext`.

The deploy script reads Cloudflare's stable Preview URL and updates `NEXTAUTH_URL` on that Preview in a second deployment. It does not change production or Preview Base secrets. Do not treat the first deployment as ready until the command completes; a failed secret update fails the command. Unique deployment URLs use the stable branch URL for authentication.

Twitch requires the exact `${NEXTAUTH_URL}/api/auth/callback/twitch` URL to be registered in the Twitch application used by Preview credentials. The script prints that URL. New branch URLs are not automatically authorized by Twitch. Use registered branches for authenticated testing; arbitrary branches need callback registration first. Do not derive `NEXTAUTH_URL` from untrusted request headers or mutate it per request.

## Refreshing the queue blocker art 🖼️

The queue blocker draws a fake main menu over a streamer's real one, so its two background images have to keep matching whatever Valve is currently shipping:

- `public/images/overlay/finding-match.png` — the client searching for a match
- `public/images/overlay/finding-match-old.png` — the client idle on the main menu

Both are refreshed from the Dota 2 client installed on your own machine. This is Windows-only, and needs the client running and visible (not exclusive fullscreen) at any 16:9 resolution:

```bash
pnpm overlay:finding-match
```

The command screenshots the client, scales the frame to 1080p, crops the fixed 840x355 region the overlay covers, and works out which of the two states the menu is in — so **whichever state the client is in decides which file it writes**. Sit on the main menu to refresh the idle art; press Find Match, run the command, then cancel the queue to refresh the searching art. It never touches matchmaking itself. The overlay serves a WebP copy of each file, which the command writes next to the PNG.

For the searching state it also paints out the client's baked-in "Finding Match" caption, because the overlay draws that label itself in each streamer's own language. Capture with your client set to English: the mask that erases the caption covers the English string's footprint, and a longer translation can run past it.

`node scripts/update-finding-match-overlay.mjs --help` covers the rest — feeding in a screenshot you already have, keeping the full frame to debug a bad crop, and forcing a particular state.

For the picks, strategy and minimap blockers, run `node scripts/encode-blocker-art.mjs <file.png>` after replacing a PNG to rewrite the WebP the overlay serves. Keep the PNGs: existing OBS sources may link to them. The Photoshop sources are in `design/overlay/`, outside `public/` so the site does not serve them.

The homepage, `/streamers` and dashboard previews serve WebP copies of the rank medals and screenshots, because production does not resize images. Run `node scripts/encode-page-images.mjs` after changing one of those PNGs.

## Contributing 🤝

For bug reports, include the steps to reproduce, the expected result, and what happened instead. Remove account details and stream keys from screenshots and logs. For code changes, describe how you tested the affected dashboard or overlay.

## License 📝

This project is licensed under the [MIT License](LICENSE).

![Alt](https://repobeats.axiom.co/api/embed/ea30ccaa0e412de306ca98de53ea20d18cfdfa37.svg 'Repobeats analytics image')

<img alt="Vercel Logo" width="132" height="26" src="public/images/vercel.svg">
