# Chirp — Twitter-like Full-Stack Firebase App

A full-stack microblogging application built on **Firebase** (Authentication, Cloud Firestore, Cloud Storage, Cloud Functions v2, Hosting) with an independent **NestJS 12** backend (`functions/`) and **React + Vite + TypeScript + Tailwind** frontend (`client/`).

## Architecture

- **`functions/`** — Independent NestJS 12 backend deployed as a single HTTP Firebase Cloud Function v2 (`api`, region `europe-west1`), wired behind Firebase Hosting's `/api/**` rewrite.
- **`client/`** — Independent React + Vite + TypeScript + Tailwind CSS + TanStack Query SPA deployed to Firebase Hosting.
- **`firebase/` + `firebase.json`** — Cloud Firestore rules & indexes, Cloud Storage rules, Hosting rewrites, and Firebase Emulator Suite configuration.

## Prerequisites

- **Node.js 22+**
- **pnpm 12+**
- **Java 21+** (required by Firebase Firestore/Storage emulators)

## Local Development (Firebase Emulator Suite)

No Firebase cloud project or billing account is required for local development (`.firebaserc` defaults to `demo-twitter-app`).

1. **Install dependencies** in both independent services:
   ```bash
   pnpm --dir functions install
   pnpm --dir client install
   ```

2. **Copy environment templates** (optional for emulator defaults):
   ```bash
   cp functions/.env.example functions/.env
   cp client/.env.example client/.env
   ```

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
npx -y firebase-tools@latest emulators:exec --only auth,firestore,storage "pnpm --dir functions test:e2e"
```

### Frontend (`client/`)
```bash
pnpm --dir client check
```

## Continuous Integration

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) (`CI`) runs two parallel jobs on every push and pull request:
- **Backend (`functions`):** `pnpm check` + Firebase Emulator Suite (`auth,firestore,storage`) e2e and security-rules tests.
- **Frontend (`client`):** `pnpm check` (Prettier, ESLint, strict TypeScript, Vite production build, Vitest).

Future deployment workflows can gate on `on: workflow_run: workflows: ["CI"]` so deployments only run after a passing CI run.

## Switching to a Live Firebase Project

1. Authenticate with the Firebase CLI:
   ```bash
   npx -y firebase-tools@latest login
   ```
2. Select or create your project:
   ```bash
   npx -y firebase-tools@latest use <your-project-id>
   ```
3. Provision a Standard Edition Firestore database, enable Auth providers, and fetch Web SDK config (`apps:sdkconfig WEB <APP_ID>`) into `client/.env.production` (with `VITE_USE_EMULATORS=false`).
4. Deploy:
   ```bash
   npx -y firebase-tools@latest deploy
   ```
