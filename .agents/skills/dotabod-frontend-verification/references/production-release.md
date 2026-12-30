# Release to production and check it

Merging to `master` deploys to dotabod.com. There is no preview URL and no second approval, so merging needs the user's go-ahead, and so does anything that changes the production database.

## 1. Before merging

```bash
gh pr view <number> --json isDraft,mergeable,headRefOid,statusCheckRollup
node .agents/skills/dotabod-frontend-verification/scripts/live-pages.mjs save artifacts/live-before.json
```

- Every check must be green on the exact commit you merge. CI runs on pushes to a pull request, not when its base branch changes, so branches that will ship together need one CI run on their combined code.
- To test them together, push a temporary branch with all of them merged, run `gh workflow run ci.yml --ref <branch>`, then delete it.

## 2. Merge one pull request at a time

A pull request based on another open pull request's branch may be in a GitHub stack. The normal merge call then fails with `This pull request is part of a stack`. This call works for stacked and ordinary ones, and `sha` makes it refuse if someone pushed since the checks:

```bash
gh api -X PUT repos/dotabod/frontend/pulls/<number>/merge-async \
  -f sha=<full head sha> -f merge_method=merge -f merge_action=direct_merge
gh api repos/dotabod/frontend/pulls/<number>/merge-async/<uuid from the answer>
```

- It also merges every open pull request **below** that one in the stack, so start with the lowest.
- Repeat the second call until `status` is `merged`. Its `sha` is the merge commit to follow.
- Point the remaining pull requests at `master` with `gh pr edit <number> --base master`. GitHub refuses that inside a stack, but moves those itself.

## 3. Wait for the deploy

The check run `Workers Builds: frontend` on the merge commit is the deploy. It took about two minutes.

```bash
gh api repos/dotabod/frontend/commits/<merge sha>/check-runs \
  --jq '.check_runs[] | select(.name == "Workers Builds: frontend") | [.status, .conclusion] | @tsv'
```

For up to a minute after it succeeds, some requests still get the previous version. If a header or page looks unchanged, or answers differ between requests, check again after a minute before calling it a bug.

## 4. Check the live site

```bash
node .agents/skills/dotabod-frontend-verification/scripts/live-pages.mjs compare artifacts/live-before.json
```

It must print `No page changed`, apart from changes you intended. Then check what the pull request was for, on the live site, and open an affected page in a browser.

**Caching.** Request a public page several times and compare a `CF-Cache-Status: HIT` with a response without one. Both must send the same `Cache-Control`. Cloudflare rewrites the header on cached copies in production (it added `max-age=14400`), and `wrangler dev` does not, so only the live site shows this.

**Errors in Sentry.** The project is `dotabod-frontend` in the organization `mgates-llc`. The same login also shows an organization called `dotabod`, which has no events, so a search there always looks healthy. Before trusting "no errors", confirm that spans arrive for the new release (`release:<merge sha>`). A release that is a few minutes old may have neither.

**Overlay.** An overlay is blank whenever that streamer is not in a match, so a blank page proves nothing. Check the overlays of several streamers who are in a match now. If only one streamer's overlay is stuck, their game is probably not sending data: see the shared `dota-gsi-live-debug` skill before suspecting a release.

Report what the live check cannot cover, such as OBS itself, a signed-in dashboard change or a real payment, and ask the user to try it.

## Database changes

Merging does not run the files in `supabase/migrations`. Someone has to apply each one to production, and never with `prisma db push`, which builds indexes without `CONCURRENTLY` and blocks writes meanwhile.

For an index on a large table:

1. Put `create index concurrently if not exists` in a migration of its own, and add the matching `@@index` with the same `map` name to `prisma/schema.prisma`.
2. On a throwaway Postgres, push the schema from `master`, run the migration twice, then run `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code`. It must exit 0.
3. On production, read the existing indexes, the table size, long-running transactions and the current query plan first. A long transaction makes the build wait. Measure there too: made-up local data had five times as many matches as production, so its timings did not carry over. The shared `dota-gsi-live-debug` skill has the way in to the production database, in `references/data-stores.md`.
4. Run the statement on its own. It is refused inside a transaction.
5. Check `pg_index.indisvalid`. A failed build leaves an invalid index that `if not exists` would keep: remove it with `drop index concurrently` and start again.
6. Run the query plans from step 3 again, twice, because the first run may only be slower from reading the disk. They must use the new index.
