# Verify the Cloudflare Worker build

Production runs the vinext Worker, not `next start`. Use this for changes to routing, layouts, caching, sessions, database access or `src/cloudflare-worker.ts`. `next build` and the unit tests do not catch bugs that only exist there. It also works on Windows, where the [harness](verification-harness.md) does not run.

Run the blocks in order from the repository root, in one Bash shell (Git Bash on Windows). They need Docker, and Chrome for the browser audits. If each command you run gets a new shell, save the blocks to files and `source` them from one script.

## 1. Settings and database

If another agent might run this guide on the same computer, first give your run its own ports, container name (`dotabod-worker-pg`) and output folder everywhere they appear in the blocks. Also `export WRANGLER_REGISTRY_PATH=<private folder> MINIFLARE_REGISTRY_PATH=<the same folder>`: all `wrangler dev` processes share one registry file otherwise, and that crashed a Worker.

Every value is a dummy or local. Do not load Doppler here. If this prints `STOP`, do not run any more blocks, including the cleanup: another run or program is using that port.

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
busy() { (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; }
# The PID that stops a background job. Git Bash numbers jobs differently from Windows.
remember() { cat "/proc/$1/winpid" 2>/dev/null || echo "$1"; }
for port in 8787 9322 9332 9401 9402 9403 55435; do busy $port && echo "STOP: port $port is in use"; done
mkdir -p "$OUT/home"
# Chained, so an existing container is never reused.
docker run --detach --name dotabod-worker-pg --publish 127.0.0.1:55435:5432 \
  --env POSTGRES_PASSWORD=postgres --env POSTGRES_DB=dotabod_test postgres:17 &&
  docker exec dotabod-worker-pg sh -c 'until pg_isready -h 127.0.0.1; do sleep 1; done' &&
  pn exec prisma db push
```

## 2. Build

Call the tools directly. `pnpm build:vinext` fails on Windows with `Unknown command: =1`, because `cmd` reads its `VINEXT=1` prefix as the `vinext` command.

```bash
pn run generate:assets && pn exec prisma generate && VINEXT=1 VERCEL=1 VERCEL_ENV=production pn exec vinext build || echo "STOP: the build failed"
pn exec prisma generate
```

After `STOP`, do not start the Worker: it would serve the previous build. The second `prisma generate` is a safeguard for the fixtures and Vitest; in a Windows check the build left their client unchanged.

## 3. Start

Start Wrangler with `node`, not `pn exec`. On Windows, stopping the process tree of a `pn exec` job leaves the Worker running.

```bash
node node_modules/wrangler/bin/wrangler.js dev --port 8787 --inspector-port 9332 \
  --var DATABASE_URL:$DATABASE_URL --var DIRECT_URL:$DIRECT_URL --var IS_IN_MAINTENANCE_MODE:false \
  --var MONGO_URL:$MONGO_URL --var NEXTAUTH_SECRET:$NEXTAUTH_SECRET --var NEXTAUTH_URL:$WORKER \
  --var OPENNODE_API_KEY:dummy --var STRIPE_SECRET_KEY:sk_test_dummy \
  --var TWITCH_CLIENT_ID:dummy --var TWITCH_CLIENT_SECRET:dummy --var VERCEL_ENV:production \
  --var SENTRY_DSN:http://public@127.0.0.1:9322/1 \
  --var NEXT_PUBLIC_SENTRY_DSN:http://public@127.0.0.1:9322/1 >"$OUT/wrangler.log" 2>&1 &
wrangler=$!
curl --silent --fail --output /dev/null --retry 60 --retry-connrefused --retry-delay 1 $WORKER/maintenance
remember $wrangler >"$OUT/pids"
```

## 4. Request checks

```bash
node scripts/check-worker-sentry.mjs $WORKER 9322
node .agents/skills/dotabod-profile-nav-workflow/scripts/seed-profile-fixture.mjs
for page in streamers maxid1337 maxid1337/matches maxid1337/set; do
  status=$(curl --silent --header 'RSC: 1' --output "$OUT/rsc.txt" --write-out '%{http_code}' "$WORKER/$page?_rsc")
  if [ "$status" = 200 ] && ! grep -qaE '^[0-9a-f]+:E\{' "$OUT/rsc.txt"; then echo "ok $page"; else echo "FAILED $page ($status)"; fi
done
for page in '' streamers maxid1337; do
  for attempt in 1 2; do
    curl --silent --output /dev/null --write-out "%{http_code} [%header{cache-control}] %header{cf-cache-status}\n" "$WORKER/$page"
    sleep 1
  done
done
```

- It passes when it prints `Worker reports errors to Sentry and sends no traces`, `ok` for all four pages and `HIT` on every second request.
- Run the Sentry check first, on a Worker you just started. It fails on one that has already reported errors, because Sentry drops an error identical to the last one.
- Always check the `?_rsc` form. Links load pages that way, and a page that fails while streaming still answers 200, with an `E{` row. A plain `curl` of the page passed while every click showed an error.
- Send both `RSC: 1` and `?_rsc`. With the header alone vinext answers 307.
- The second request for each public page must say `HIT`. `/` must send browsers no `Cache-Control`.
- For a change that could affect caching, compare the same headers with `https://dotabod.com`. Only 200 responses are stored, so a 404 never shows `HIT`, and any cookie skips the cache. Do not time how long a page stays cached here: the local cache keeps it for the `stale-while-revalidate` time as well, while production drops it at `s-maxage`.
- For a change to page metadata, check that the title, canonical and share tags come before `</head>`, not only that they exist. Request the page with a normal browser user agent first, then as `Discordbot`. vinext places them by user agent, but the Worker cache gives everyone the first copy.

## 5. Browser audits

Give each audit its own headless Chrome, then run them side by side. Set `CHROMIUM_BIN` if Chrome is somewhere else, as on macOS and Linux.

```bash
CHROME="${CHROMIUM_BIN:-/c/Program Files/Google/Chrome/Application/chrome.exe}"
WORKER_PROFILES=$(mktemp -d)
command -v cygpath >/dev/null && { OUT=$(cygpath -m "$OUT"); WORKER_PROFILES=$(cygpath -m "$WORKER_PROFILES"); }
curl --silent --fail --output "$OUT/axe.min.js" https://cdn.jsdelivr.net/npm/axe-core@4.10.3/axe.min.js
node .agents/skills/verify-dotabod/scripts/seed-overlay-fixture.mjs --output "$OUT/overlay-fixture.json"
for port in 9401 9402 9403; do
  "$CHROME" --headless=new --no-first-run --disable-extensions --remote-debugging-port=$port \
    --user-data-dir="$WORKER_PROFILES/$port" about:blank >/dev/null 2>&1 &
  curl --silent --output /dev/null --retry 20 --retry-connrefused --retry-delay 1 http://127.0.0.1:$port/json/version
  remember $! >>"$OUT/pids"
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

Exit 0 means passed. If one audit fails while they run side by side, run it alone before looking for a bug: on a busy computer the homepage audit failed several times and then passed alone. If it still fails, run it on a build of `master` to see whether your change caused it. Look at the screenshots in `artifacts/worker/` too. A timeout on a click between pages is a real failure until proven otherwise: check that page's `?_rsc` response and `wrangler.log`.

Most public pages show before React takes over, and clicks before that are lost or reload the whole page. Before it clicks or takes a screenshot, a browser script must wait until the element has a property starting with `__reactProps`.

For dashboard pages, sign the audit's Chrome in as the seeded user, then open them in that tab. Without `--cdp-url` it prints a `Cookie` header for curl.

```bash
node .agents/skills/dotabod-frontend-verification/scripts/sign-in-fixture.mjs --base-url $WORKER --cdp-url http://127.0.0.1:9401
```

It adds the Twitch account row that the fixture lacks. A session without one is signed out as soon as the dashboard loads, which looks like a bug in your change. To test signing in itself, use the [local Twitch login](../../local-twitch-login/SKILL.md).

### The browser inside old OBS

CI runs this on every pull request. Run it here for changes to the overlay, the root layout, global styles or shared browser code. Use the real Chromium 103: current Chrome with functions removed misses its bugs, such as a freeze when a page reloads itself.

On Windows, download `https://commondatastorage.googleapis.com/chromium-browser-snapshots/Win_x64/1002927/chrome-win.zip` into a new empty folder and extract it with `/c/Windows/System32/tar.exe -xf`. On Linux, use the build in `ci.yml`.

```bash
"$CHROMIUM_103" --headless --disable-gpu --remote-debugging-port=9404 --user-data-dir="$WORKER_PROFILES/9404" about:blank >/dev/null 2>&1 &
curl --silent --output /dev/null --retry 20 --retry-connrefused --retry-delay 1 http://127.0.0.1:9404/json/version
remember $! >>"$OUT/pids"
node scripts/check-old-obs.mjs $WORKER http://127.0.0.1:9404 "$(node -p 'JSON.parse(require("fs").readFileSync(process.argv[1])).userId' "$OUT/overlay-fixture.json")"
```

It passes when it prints `ok` for the overlay, widget and home page.

To test OBS itself, extract a release zip from `obsproject/obs-studio` and run `bin/64bit/obs64.exe --portable --multi --remote-debugging-port=<port>` from its own folder. It then ignores any installed OBS. Add the overlay as a browser source. A reload from DevTools takes the same path as the page reloading itself, but OBS's own Refresh button skips the cache, so test both.

## 6. Clean up

This stops only the process trees that blocks 3 and 5 recorded. Do not stop the Worker by port: the process listening on 8787 is `workerd`, and Wrangler starts a new one when it dies.

```bash
while read -r pid; do
  if command -v taskkill >/dev/null; then
    MSYS_NO_PATHCONV=1 taskkill /F /T /PID "$pid" >/dev/null
  else
    kill "$pid"
  fi
done <"$OUT/pids"
rm -f "$OUT/pids"
docker rm --force --volumes dotabod-worker-pg
sleep 3
[ -z "${WORKER_PROFILES:-}" ] || rm -rf "$WORKER_PROFILES"
for port in 8787 9401 9402 9403; do busy $port && echo "STILL RUNNING: port $port"; done
git status --short tsconfig.json next-env.d.ts
```

If either file is listed, restore it with `git checkout --` unless the change is intended.
