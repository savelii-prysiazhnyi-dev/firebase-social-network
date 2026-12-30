# AGENTS.md — Twitter-like Full-Stack Firebase App

This repository contains a full-stack Twitter-like microblogging application built on **Firebase** (Authentication, Cloud Firestore, Cloud Storage, Cloud Functions v2, Hosting) with a **NestJS** backend running inside a Firebase Cloud Function.

## 1. Documentation (`docs/`)

Consult `docs/` before starting work in any area — it contains the project specification, architecture, data model & security guides, ADRs, development plans, DevOps/testing standards, and repository workflow conventions (with engineering guides organized under `docs/dev/`). Keep `README.md` and `docs/` in sync as the codebase evolves.

## 2. Tech Stack & Independent Services Layout

This repository is **not** a workspace monorepo (no `pnpm-workspace.yaml`, no `packages/shared`). Backend and frontend are two independent services with their own `package.json`, `pnpm-lock.yaml`, `tsconfig.json`, `eslint.config.mjs`, and independent CI/CD workflows:

- **Package Manager:** `pnpm` (managed independently inside `functions/` and `client/`)
- **Backend (`functions/`):** NestJS 12 + TypeScript + `firebase-admin` + `firebase-functions` v2 + Zod (deployed as a single HTTP **Firebase Cloud Function** behind Hosting `/api/**` rewrite; owns the OpenAPI/Swagger contract)
- **Frontend (`client/`):** React + TypeScript + Vite + Tailwind CSS + TanStack Query + Firebase Client SDK (deployed to **Firebase Hosting**)
- **Firebase Config (`firebase/` + `firebase.json`):** `firestore.rules`, `firestore.indexes.json`, `storage.rules`, Hosting/Functions config, and **Firebase Emulator Suite** configuration
- **Language:** All code, comments, Swagger docs, and documentation are in **English**.

## 3. Core NestJS & Firebase Rules

### NestJS & Cloud Functions (`functions/`)
- **Feature-sliced modules:** Organize `functions/src/<feature>/` as `<feature>.module.ts`, `<feature>.controller.ts` (HTTP only), `<feature>.service.ts` (business rules & transactions), `<feature>.repository.ts` (Firestore/Storage access), `dto/` or schemas, and `*.spec.ts`.
- **Shared `configureApp(app)` helper:** Centralize `helmet`, CORS, `/api` prefix, global validation pipe, and exception filters in `src/app.setup.ts` so `src/main.ts` (local dev), `src/index.ts` (Cloud Function v2 `onRequest` with memoized `app.init()`), and e2e tests behave identically.
- **Proxy trust** — Preserve Firebase Hosting's same-origin `/api/**` rewrite. Set `app.set('trust proxy', 2)` in `configureApp` for the observed Hosting chain. Direct function requests take a shorter path and may include untrusted forwarding entries. Use IP addresses only for best-effort throttling, never for authorization.
- **Serverless specifics** — Call `app.enableShutdownHooks()`, never call `app.listen()` inside the Cloud Function entrypoint, and output structured JSON logs with `X-Request-Id` and redacted `authorization`/`password` headers.
- **Never `import type` an injected class** (erases DI metadata); use `import type` only for plain types/interfaces in decorated signatures. Never run NestJS via `tsx`.
- **HTTP & routing hygiene:** Declare static routes (`@Get('me')`, `@Get('search')`) before parameterized routes (`@Get(':id')`). Use `@HttpCode(200)` on action `POST` routes and `@HttpCode(204)` on bodyless `DELETE` routes.
- **Default-deny authentication** — Register global guards via `APP_GUARD` and `useExisting` in this order so tests can override each independently. Run `IpThrottlerGuard` before `FirebaseAuthGuard` to limit token verification work, then run `IdentityThrottlerGuard` using the authenticated UID or guest IP. Mark public routes with `@Public()` to allow optional authentication.
- **Rate limits** — Each instance allows 500 requests per minute per IP across handlers before authentication. After authentication, each handler defaults to 100 requests per minute per UID or 60 per guest IP. Exempt `/api/health` from throttling. For `/api/ready`, apply the global ceiling and a 30-per-minute IP limit before authentication, then skip the identity limit.

### Firebase & Data Integrity
- **CLI discipline:** Always run `npx -y firebase-tools@latest <cmd>` — never naked `firebase`.
- **Single source of truth for mutations:** All Firestore writes (posts, reactions, comments, profile updates, account deletion) go through the NestJS API (Admin SDK). Lock down client writes in `firestore.rules` and still deploy `firestore.rules` on every release.
- **Transactional counters:** Likes/dislikes (`posts/{postId}/reactions/{uid}`), comments, and `hotScore` updates must run inside Firestore transactions.
- **Storage hygiene:** Direct client image uploads are constrained by `storage.rules` (authenticated owner, `image/*`, max 5 MB); backend deletes replaced/orphaned Storage objects on post/avatar edits and account deletion.

## 4. Mandatory Quality Gates & Atomic Commit Workflow

### Always-Required Quality Gate
Run these checks inside the affected service (`functions/` and/or `client/`) before considering any implementation step done (see `docs/dev/` for testing and CI/CD details):

- `pnpm format:check` — Prettier formatting check
- `pnpm lint` — Type-checked ESLint (`no-floating-promises`, `no-unsafe-argument`)
- `pnpm typecheck` — Strict TypeScript (`tsc --noEmit`)
- `pnpm build` — Build the service
- `pnpm test` — Unit tests
- `pnpm test:e2e` — Emulator-backed integration tests in `functions/` (required whenever routes, Firestore queries, or rules change)

Shortcut scripts (defined in each service's `package.json`):
- `pnpm check` → `format:check && lint && typecheck && build && test`
- `pnpm check:all` (in `functions/`) → `check && test:e2e`

### Autonomous Execution & Atomic Commit Workflow
Follow the workflow guides in `docs/dev/` and `.agents/skills/commit-and-push/SKILL.md` (`<type>(<scope>): <imperative lowercase description>`, no trailing period, stage explicit file paths — never `git add -A` or `git add .`, never add AI co-author trailers):
1. **Plan up front:** Present the ordered list of planned self-contained commits (and any open decisions with defaults) for one-time approval before multi-step work.
2. **Execute & commit per logical step:** Implement each step, run `pnpm check` (or `pnpm check:all`), and create a local atomic commit (do **not** `git push` unless explicitly requested).
3. **Fix commits:** If post-commit verification uncovers a lint, type, build, or test failure, fix it immediately in a dedicated `fix(<scope>): ...` commit so the branch always ends green.
4. **Repo hygiene:** Keep `README.md`, `.env.example`, and `docs/` in sync with code changes; stop background servers/emulators by PID or port (never `pkill -f nest` or `pkill -f firebase`).
