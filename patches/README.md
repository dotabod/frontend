# Prisma compiler cache patch

`@prisma/client@7.10.1` caches the pending WASM query-compiler promise by provider in `wasm-compiler-edge.js` and `.mjs`. A later Cloudflare request can await a promise owned by a completed request and fail with “This promise was created by a request that has since ended” (DOTABOD-FRONTEND-17F). A rejected initial load also leaves the cache permanently rejected for the life of the isolate.

The patch caches only the initialized compiler constructor. Imports finish in the calling request, then the cache is checked again before synchronous WASM instantiation. That second check prevents concurrent requests from replacing an already initialized WASM instance. Failures leave no cached promise behind.

It also caches the decoded parameter graph. Prisma 7 decodes the same schema data in every client constructor, and this app creates a client per request, which cost about 4 ms of Worker CPU each time. The graph is only read after decoding, so clients can share it.

The dependency's distributed files are minified, so the patch includes large single-line diffs. The only changed functions are `loadQueryCompiler` and the one that decodes the graph; no other runtime logic or package versions change. `scripts/__tests__/prisma-compiler-lifetime.test.ts` exercises the installed method in both module formats with an initial stalled or failed load, then a second request. CI also reads PostgreSQL through the bundled Worker on several consecutive HTTP requests.

Remove this patch when upgrading to an upstream version with equivalent request lifetime handling, after running those checks against the replacement.
