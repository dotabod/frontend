# Verify the Cloudflare Worker build

Production runs the vinext Worker, not `next start`. Use this for changes to routing, layouts, caching, sessions, database access or `src/cloudflare-worker.ts`. `next build` and the unit tests do not catch bugs that only exist there. It also works on Windows, where the [harness](verification-harness.md) does not run.

Run the blocks in order from the repository root, in one Bash shell (Git Bash on Windows). They need Docker, and Chrome for the browser audits.

## 1. Settings and database

Every value is a dummy or local. Do not load Doppler here.

```bash
export WORKER=http://127.0.0.1:8787 OUT="$PWD/artifacts/worker"
export DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:55435/dotabod_test
export DIRECT_URL=$DATABASE_URL CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE=$DATABASE_URL
export IS_IN_MAINTENANCE_MODE=false MONGO_URL=mongodb://127.0.0.1:27017/dotabod
export NEXTAUTH_SECRET=local-build-secret NEXTAUTH_URL=$WORKER NEXT_TELEMETRY_DISABLED=1
export OPENNODE_API_KEY=dummy STRIPE_SECRET_KEY=sk_test_dummy
export TWITCH_CLIENT_ID=dummy TWITCH_CLIENT_SECRET=dummy
export NEXT_PUBLIC_GSI_WEBSOCKET_URL=http://127.0.0.1:9
pn() { npx -y pnpm@11.2.2 "$@"; }
mkdir -p "$OUT/home"
docker run --detach --name dotabod-worker-pg --publish 127.0.0.1:55435:5432 \
  --env POSTGRES_PASSWORD=postgres --env POSTGRES_DB=dotabod_test postgres:17
docker exec dotabod-worker-pg sh -c 'until pg_isready -h 127.0.0.1; do sleep 1; done'
pn exec prisma db push
```

## 2. Build

Call the tools directly. `pnpm build:vinext` fails on Windows with `Unknown command: =1`, because `cmd` reads its `VINEXT=1` prefix as the `vinext` command.

```bash
pn run generate:assets && pn exec prisma generate && VINEXT=1 VERCEL=1 VERCEL_ENV=production pn exec vinext build
pn exec prisma generate
```

The second `prisma generate` restores the Node client that the fixtures and Vitest need.

## 3. Start

```bash
pn exec wrangler dev --port 8787 --inspector-port 9332 \
  --var DATABASE_URL:$DATABASE_URL --var DIRECT_URL:$DIRECT_URL --var IS_IN_MAINTENANCE_MODE:false \
  --var MONGO_URL:$MONGO_URL --var NEXTAUTH_SECRET:$NEXTAUTH_SECRET --var NEXTAUTH_URL:$WORKER \
  --var OPENNODE_API_KEY:dummy --var STRIPE_SECRET_KEY:sk_test_dummy \
  --var TWITCH_CLIENT_ID:dummy --var TWITCH_CLIENT_SECRET:dummy --var VERCEL_ENV:production \
  --var SENTRY_DSN:http://public@127.0.0.1:9322/1 \
  --var NEXT_PUBLIC_SENTRY_DSN:http://public@127.0.0.1:9322/1 >"$OUT/wrangler.log" 2>&1 &
curl --silent --fail --output /dev/null --retry 60 --retry-connrefused --retry-delay 1 $WORKER/maintenance
```

## 4. Request checks

```bash
node scripts/check-worker-sentry.mjs $WORKER 9322
node .agents/skills/dotabod-profile-nav-workflow/scripts/seed-profile-fixture.mjs
for page in streamers maxid1337 maxid1337/matches maxid1337/set; do
  curl --silent --header 'RSC: 1' --output "$OUT/rsc.txt" "$WORKER/$page?_rsc"
  if grep -qaE '^[0-9a-f]+:E\{' "$OUT/rsc.txt"; then echo "FAILED $page"; else echo "ok $page"; fi
done
for page in '' streamers maxid1337; do
  for attempt in 1 2; do
    curl --silent --output /dev/null --write-out "%{http_code} [%header{cache-control}] %header{cf-cache-status}\n" "$WORKER/$page"
    sleep 1
  done
done
```

- Always check the `?_rsc` form. Links load pages that way, and a page that fails while streaming still answers 200 with an `E{` row. A plain `curl` of the page passed while every click showed an error.
- Send both `RSC: 1` and `?_rsc`. With the header alone vinext answers 307.
- The second request for each public page must say `HIT`. `/` must send browsers no `Cache-Control`.
- For a change that could affect caching, compare the same headers with `https://dotabod.com`.

## 5. Browser audits

Give each audit its own headless Chrome, then run them side by side.

```bash
CHROME="${CHROMIUM_BIN:-/c/Program Files/Google/Chrome/Application/chrome.exe}"
PROFILES=$(mktemp -d)
command -v cygpath >/dev/null && { OUT=$(cygpath -m "$OUT"); PROFILES=$(cygpath -m "$PROFILES"); }
curl --silent --fail --output "$OUT/axe.min.js" https://cdn.jsdelivr.net/npm/axe-core@4.10.3/axe.min.js
node .agents/skills/verify-dotabod/scripts/seed-overlay-fixture.mjs --output "$OUT/overlay-fixture.json"
for port in 9401 9402 9403; do
  "$CHROME" --headless=new --no-first-run --disable-extensions --remote-debugging-port=$port \
    --user-data-dir="$PROFILES/$port" about:blank >/dev/null 2>&1 &
  curl --silent --output /dev/null --retry 20 --retry-connrefused --retry-delay 1 http://127.0.0.1:$port/json/version
done
node .agents/skills/dotabod-profile-nav-workflow/scripts/audit-profile-navigation.mjs --base-url $WORKER \
  --cdp-url http://127.0.0.1:9401 --axe-script "$OUT/axe.min.js" --output-dir "$OUT/profile" >"$OUT/profile.log" 2>&1 &
profile=$!
node .agents/skills/verify-dotabod/scripts/audit-overlay-dev-mode.mjs --base-url $WORKER \
  --cdp-url http://127.0.0.1:9402 --axe-script "$OUT/axe.min.js" --output-dir "$OUT/overlay" \
  --fixture "$OUT/overlay-fixture.json" --expected-socket-origin http://127.0.0.1:9 >"$OUT/overlay.log" 2>&1 &
overlay=$!
FRONTEND_BASE_URL=$WORKER FRONTEND_CDP_URL=http://127.0.0.1:9403 FRONTEND_AXE_SCRIPT="$OUT/axe.min.js" \
  FRONTEND_OUTPUT_DIR="$OUT/home" \
  node .agents/skills/dotabod-frontend-verification/scripts/audit-homepage.mjs >"$OUT/home.log" 2>&1 &
home=$!
wait $profile; echo "profile audit exit $?"
wait $overlay; echo "overlay audit exit $?"
wait $home; echo "homepage audit exit $?"
```

Exit 0 means passed. Look at the screenshots in `artifacts/worker/` too. A timeout on a click between pages is a real failure until proven otherwise: check that page's `?_rsc` response and `wrangler.log`.

For anything behind sign-in, use the [local Twitch login](../../local-twitch-login/SKILL.md).

## 6. Clean up

Stop only what you started. On Windows, killing the shell job leaves `workerd` and Chrome running, so stop them by port.

```bash
for port in 8787 9401 9402 9403; do
  if command -v taskkill >/dev/null; then
    pid=$(netstat -ano | awk -v address="127.0.0.1:$port" '$2 == address && $4 == "LISTENING" { print $5; exit }')
    [ -z "$pid" ] || MSYS_NO_PATHCONV=1 taskkill /F /T /PID "$pid" >/dev/null
  else
    lsof -ti "tcp:$port" -s tcp:listen | xargs kill
  fi
done
docker rm --force --volumes dotabod-worker-pg
git status --short tsconfig.json next-env.d.ts
```

Builds and `next dev` rewrite `tsconfig.json`. Restore it unless the change is intended.
