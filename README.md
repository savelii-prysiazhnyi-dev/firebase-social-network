# Chirp — Twitter-like Full-Stack Firebase App

A full-stack microblogging application built on **Firebase** (Authentication with Email/Password, Google & SMS Phone, Cloud Firestore, Realtime Database, Cloud Storage, Cloud Functions v2, Hosting) with an independent **NestJS 12** backend (`functions/`), optional **Algolia** full-text search (with automatic Firestore fallback), and a **React + Vite + TypeScript + Tailwind** frontend (`client/`).

## Architecture

- **`functions/`** — Independent NestJS 12 backend deployed as a single HTTP Firebase Cloud Function v2 (`api`, region `europe-west1`), wired behind Firebase Hosting's `/api/**` rewrite.
- **`client/`** — Independent React + Vite + TypeScript + Tailwind CSS + TanStack Query SPA deployed to Firebase Hosting.
- **`firebase/` + `firebase.json`** — Cloud Firestore rules & indexes, Realtime Database rules, Cloud Storage rules, Hosting headers/rewrites, and Firebase Emulator Suite configuration.

## Prerequisites

- **Node.js 22+**
- **pnpm 12+**
- **Java 25+** (required by Firebase Firestore/Storage emulators)

## Local Development (Firebase Emulator Suite)

No Firebase cloud project or billing account is required for local development (`.firebaserc` defaults to `demo-twitter-app`).

1. **Install dependencies** in both independent services:
   ```bash
   pnpm --dir functions install
   pnpm --dir client install
   ```

2. **Copy environment templates** (optional for emulator defaults):
   ```bash
   cp functions/.env.example functions/.env.local
   cp client/.env.example client/.env.development
   ```

   If upgrading an older backend configuration, remove `PORT` and all `FIREBASE_*` entries from `functions/.env.local`. Firebase reserves these names. The emulator supplies project settings and standalone Nest defaults to port 3000.

3. **Build both services:**
   ```bash
   pnpm --dir functions build
   pnpm --dir client build
   ```

4. **Start the Firebase Emulator Suite:**
   ```bash
   npx -y firebase-tools@latest emulators:start
   ```
   - Web App (Hosting Emulator + `/api/**` rewrite): `http://127.0.0.1:5000`
   - Emulator UI: `http://127.0.0.1:4000`
   - API Health: `http://127.0.0.1:5000/api/health`
   - API Readiness (Firestore): `http://127.0.0.1:5000/api/ready`

5. **Seed sample data (optional, emulators must be running):**
   Populates 5 verified test accounts (password `Password123!`, e.g. `maya@chirp.dev`), 12 posts, reactions, and threaded comments:
   ```bash
   pnpm --dir functions seed
   # Or reset and re-seed:
   pnpm --dir functions seed:reset
   ```

6. **Frontend HMR (optional during UI dev):**
   With emulators running, start Vite in a second terminal (`http://127.0.0.1:5173`, proxies `/api` to `:5000`):
   ```bash
   pnpm --dir client dev
   ```

## Quality Gates & Testing

### Backend (`functions/`)
```bash
pnpm --dir functions check
npx -y firebase-tools@latest emulators:exec --only auth,firestore,storage,database "pnpm --dir functions test:e2e"
```

### Frontend (`client/`)
```bash
pnpm --dir client check
```

## Continuous Integration & Deployment

- [`.github/workflows/ci.yml`](.github/workflows/ci.yml) (`CI`) runs two parallel jobs on every push and pull request:
  - **Backend (`functions`):** `pnpm check` + Firebase Emulator Suite (`auth,firestore,storage,database`) e2e and security-rules tests.
  - **Frontend (`client`):** `pnpm check` (Prettier, ESLint, strict TypeScript, Vite production build, Vitest).
- [`.github/workflows/deploy-hosting.yml`](.github/workflows/deploy-hosting.yml) and [`.github/workflows/deploy-functions.yml`](.github/workflows/deploy-functions.yml) trigger after a successful `CI` run on `master` (`workflow_run`), authenticate to GCP via **Workload Identity Federation (OIDC)**, diff against the last successful deploy to skip unchanged services, and deploy only the affected service with `cancel-in-progress: false`.
- [`.github/workflows/algolia-reindex.yml`](.github/workflows/algolia-reindex.yml) is a manual (`workflow_dispatch`) workflow on `master` that authenticates via GCP OIDC and runs `pnpm --dir functions algolia:reindex` to configure Algolia index settings and backfill production Firestore posts.

## Deploying to a Live Firebase Project

`.firebaserc` keeps `"default": "demo-twitter-app"` for offline local emulators and `"prod"` for the live Firebase project so local development and production deployments coexist without toggling env vars:

1. Authenticate with the Firebase CLI:
   ```bash
   npx -y firebase-tools@latest login
   ```
2. Provision Firebase Authentication (Email/Password, Google, and optionally Phone), Cloud Firestore (Standard Edition), Realtime Database, and Cloud Storage in the Firebase Console.
3. Create the gitignored production env files:
   - **`client/.env.production`** (loaded automatically by `pnpm --dir client build`):
     ```env
     VITE_USE_EMULATORS=false
     VITE_API_BASE_URL=/api
     VITE_FIREBASE_API_KEY=<web-app-api-key>
     VITE_FIREBASE_AUTH_DOMAIN=<project-id>.firebaseapp.com
     VITE_FIREBASE_PROJECT_ID=<project-id>
     VITE_FIREBASE_STORAGE_BUCKET=<project-id>.firebasestorage.app
     VITE_FIREBASE_DATABASE_URL=https://<project-id>-default-rtdb.<region>.firebasedatabase.app
     VITE_FIREBASE_MESSAGING_SENDER_ID=<sender-id>
     VITE_FIREBASE_APP_ID=<app-id>
     ```
   - **`functions/.env.prod`** (or `functions/.env.<project-id>`, loaded only when deploying with `-P prod`):
     ```env
     CORS_ORIGINS=https://<project-id>.web.app,https://<project-id>.firebaseapp.com
     # Optional: enable Algolia full-text search (falls back to Firestore searchTokens when omitted)
     # ALGOLIA_APP_ID=<algolia-app-id>
     # Runtime credentials are bound through Secret Manager.
     # ALGOLIA_INDEX_NAME=chirp_posts
     ```
   **Before deploying with Algolia enabled**, configure a restricted runtime key in Secret Manager with `npx -y firebase-tools@latest functions:secrets:set ALGOLIA_API_KEY -P prod`. Verify search, save, partial update, delete, filtered deletion by author and task polling on a disposable index. Use two separate server keys restricted to the exact primary index (default `chirp_posts`) and its `_trending` and `_latest` indices. The runtime key needs `search`, `addObject`, `deleteObject` and `deleteIndex` (required by filtered author deletion). Keep a separate restricted key with `settings`, `editSettings` and `addObject` in the GitHub Actions secret `ALGOLIA_ADMIN_API_KEY` for manual reindexing.

   A nonempty `ALGOLIA_APP_ID` during deployment enables secret binding for `api` and `processAccountDeletion`. Check the deployment identity and both runtime identities have the required access. Recovery only dispatches jobs. Missing runtime credentials fail startup for enabled consumers. For disabled installations omit the app ID. Use a local restricted key only in standalone development and a local secret override in the Functions emulator. Verify both bindings after rollout and rotate the former admin credential, updating the manual workflow secret. Roll back only to a compatible secret-bound revision.

4. **Algolia-enabled deployments** require two standard replicas. Confirm capacity for roughly three times the primary record count and check that both names are available or already attached to this primary. Run **Reindex Algolia** from the revision with replica support on `master` before enabling the new sorts. It configures ranking, preserves unrelated replica declarations, waits for tasks and upserts Firestore posts on the primary. It logs the status returned by each settings poll and stops after 100 unsuccessful polls per task. It does not purge stale IDs. To run locally with the same index name, set `ALGOLIA_APP_ID`, `ALGOLIA_ADMIN_API_KEY`, `FIREBASE_PROJECT_ID` and optionally `ALGOLIA_INDEX_NAME`:
   ```bash
   pnpm --dir functions algolia:reindex
   ```

5. Deploy backend support before releasing the updated frontend. For a full manual deployment to `prod`:
   ```bash
   pnpm --dir client build
   npx -y firebase-tools@latest deploy -P prod
   ```
## API rate limiting

Express trusts up to two proxy hops for Firebase Hosting. The observed forwarded chains were `[client, proxy]` through Hosting and `[client]` through the direct function URL. The shorter path can accept an untrusted address if the upstream preserves caller-supplied forwarding entries. Treat IP limits as best effort and never use this address for authorization.

Each API instance keeps its own in-memory counters for 60 seconds. Requests pass through these checks in order.

1. The global IP limit allows 500 requests across handlers before Firebase token verification. Rejected credentials count here.
2. Firebase authentication applies the route's access policy.
3. Each handler allows 100 requests per authenticated UID or 60 requests per anonymous IP. Different resource IDs share the handler's allowance.

Liveness (`GET /api/health`) is exempt. Readiness (`GET /api/ready`) uses the global IP ceiling plus a 30-per-IP limit before authentication. It skips the identity limit. A blocked request returns HTTP 429 with `Retry-After` in seconds. Rate-limit headers describe the last applicable check. For example, a signed-out `GET /api/users/me` returns 401 with the global limit of 500.

## Account deletion

After reauthentication within five minutes, `DELETE /api/users/me` returns **202 Accepted** with `{"status":"accepted"}` when the deletion job is durable. The browser signs out. Pending accounts cannot submit other API mutations. Cleanup runs in bounded pages and may take time. The API and client retain their existing timeouts.

- **Deployment.** Enable Cloud Tasks and Cloud Scheduler in the production project. Deploy all functions together in `europe-west1`. The Firebase CLI creates the queue for `processAccountDeletion` and schedule for `recoverAccountDeletions`. The deploy identity needs queue and scheduler management permissions. The API, worker and recovery runtime identities need task enqueue permission and permission to act as the task identity. Grant that identity invocation access to the private gen 2 worker. Verify dispatch and recovery with a disposable test account before enabling production use.
- **Direct writes.** Before the first noninteractive deployment, [enable Firestore access for Storage rules](https://firebase.google.com/docs/storage/security/rules-conditions#enhance_with_cloud_firestore). The upload rules check for a deletion job in the default Firestore database. These lookups count as Firestore reads. RTDB rules block presence and typing writes while the private `deletingUsers/{uid}` marker exists. If the initial marker write fails, the worker retries it before disabling Auth. The final sweep removes the marker.
- **Recovery.** Firestore stores server-only `accountDeletionJobs/{uid}`. The scheduler runs every five minutes and dispatches up to 100 due jobs, including expired six-minute leases. A final sweep starts at least 65 minutes after Auth removal to clean up late writes. Never reuse a UID while its job exists. Configure Firestore TTL on `expiresAt` for the collection group to expire completed jobs after seven days.
- **Operations.** Monitor failed jobs, old pending jobs and enqueue errors. Inspect `lastFailedStage`, `lastFailedAt` and `lastErrorCode` for worker failures. Unknown provider codes are recorded as `unknown`. After ten unsuccessful claims without a checkpoint, a job moves to `failed`. Resolve the cause, verify the UID and stage, then set `attempts` to zero, `owner` to null, `status` to `pending` and `recoverAt` to the current Firestore timestamp. Leave the stage and cursor intact.
- **Local development.** The Functions emulator uses the Tasks emulator. For standalone Nest development with Auth, Firestore, Storage and RTDB emulator hosts configured, a local poller runs the same worker. Integration tests drive task delivery and advance the delayed sweep directly. Scheduler jobs require manual invocation in the Emulator Suite.

## Post interaction responses

Reaction PUT and DELETE return HTTP 200 with `postId`, `myReaction`, `likesCount`, `dislikesCount` and `hotScore`. Removing an absent reaction returns the current counters. Comment creation returns HTTP 201 with a comment and `postStats` containing `commentsCount` and `hotScore`. Comment deletion returns HTTP 200 with `postId` and both stats. Counts come from the committed Firestore transactions. Ranking updates to Algolia are best effort, including removals during account cleanup. Use the manual reindex workflow to repair historical score drift.

Loaded lists keep their order through reactions and comment changes. Refresh or use the new-post banner to replace a list with its latest first page. Load more follows the original server cursor and suppresses duplicates. A post promoted above the cursor may appear only after refresh. Changing viewers, reloading or losing an inactive cache can start a fresh list.

## Reaction notifications

Each actor has one reaction notification per recipient and post. Switching type updates the existing item. Removing a reaction preserves history. A read item can alert again 24 hours after its last alert. Older auto-ID entries remain historical. The RTDB badge increments only after a new unread transition commits. If cross-store delivery fails, recount unread entries under `users/{uid}/notifications` and repair `notifications/{uid}/unreadCount` during a quiet period.

## Search ordering

The feed uses `sort=hot|latest`. A new search defaults to Relevant. Clearing search restores the previous feed selection. Search requests use `GET /api/posts?q=…&searchSort=relevant|hot|latest`. With no `searchSort`, Algolia keeps relevance ordering and Firestore honors the legacy `sort` parameter.

| Search choice | Algolia index and order | Firestore fallback |
| --- | --- | --- |
| Relevant | Primary, text relevance then score and date | Hot score |
| Trending | `_trending`, highest hot score first | Hot score |
| Latest | `_latest`, newest first | Creation time |

Start each sort from page one. Algolia cursors include the selected order. Legacy Algolia cursors work only for Relevant. To verify a request, search with `limit=1` and a common term. Decode the nonempty `nextCursor` as base64url JSON locally. A mode of `algolia` confirms Algolia served the page. Modes `hot` and `latest` indicate Firestore. A null cursor is inconclusive.

Multi-term Firestore searches scan at most 100 candidates and one lookahead per request. Empty intermediate pages can have a continuation. Keep using Load more until the cursor is absent. A search keeps its original provider across pages. If Algolia becomes unavailable during pagination, retry the same page after HTTP 503.

### Firestore token backfill

Deploy the Unicode token writer first. Firestore indexes up to 120 words and prefixes per post, with prefixes from two to twelve code points and up to five query terms. Latin accents fold while Ukrainian letters remain distinct. Historical posts need a separate token backfill even after an Algolia reindex.

Build with `pnpm --dir functions build`. For a local dry run use `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 pnpm --dir functions search:backfill --project demo-twitter-app`. For an authorized cloud migration use application default credentials with an explicit project ID and no emulator host. Review the dry run first. Add `--apply` to update searchTokens only. Pages report counts and the last processed ID. Resume a stopped run with `--after DOCUMENT_ID` from the same run and mode. A write conflict triggers a fresh read and up to two retries. Verify with a fresh dry run and sample queries. To revert tokenization, rerun the repair using the previous token builder.
