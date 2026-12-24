---
name: csb-engineering
description: Core engineering rules for Cyber Swiss Blade (vanilla TypeScript + Vite PWA, Cloudflare Worker, MongoDB). Use before ANY feature work, bug fix, refactor, or dependency change in this repository - covers platform identity, architecture boundaries, project structure, TypeScript strictness, dependency/licence policy, change management, build, and deployment.
---

# Engineering Rules (Vanilla TypeScript + Vite PWA)

These rules are mandatory for all feature work, bug fixes, and refactors.

## Platform Identity

1. Stack: TypeScript, HTML, CSS, native browser APIs, built by Vite. No UI framework, no router library, no CSS framework, no runtime npm dependencies except the approved AI module exception (Dependencies rule 4).
2. Cyber Swiss Blade is a personal, offline-first toolkit. Each tool is a module (see `csb-modules`). It is derived from feeds-pwa's conventions with React/Mantine/Workbox/idb removed.
3. Hosting: static PWA on GitHub Pages at `https://tshego3.github.io/cyber-swiss-blade/` and at the custom domain `https://blade.eoifilms.co.za/`. The build uses `base: './'` (relative URLs), so it works at any path; `npm run dev` keeps `/cyber-swiss-blade/`. Never hard-code the path. API: one Cloudflare Worker in `worker/`. Database: MongoDB Atlas M0. All free tier.

## Non-Negotiable Architecture Rules

1. No app server beyond `worker/`. The Worker exposes `GET /status`, `POST /sync`, the `/auth/*` endpoints, the `/admin/*` endpoints for users, roles, and permissions, and `POST /relay/chat` and `/relay/models`. New features use the generic sync protocol; do not add per-module endpoints. Approved exception (2026-11-29): `POST /relay/chat` and `POST /relay/models` (`worker/src/relay.ts`, `shared/relay.ts`) pass Chat requests and model lists to the fixed `RELAY_TARGETS` and `RELAY_MODEL_TARGETS` (NVIDIA NIM, Ollama Cloud), which do not answer browser requests. It needs a session with Chat Edit, takes the user's key in the body, stores nothing, and returns only the status code on a provider failure. Do not add targets for APIs that accept browser requests.
2. The browser never talks to MongoDB and never sees database credentials. `MONGODB_URI` and `API_TOKEN` (the setup key and session signing secret) live only in Cloudflare secrets (`wrangler secret put`). `worker/.dev.vars` is git-ignored.
3. Local-first: every write goes to IndexedDB through `src/core/repository.ts`. The network is only for sync.
4. Code shared by app and Worker lives in `shared/` and must not touch the DOM or Worker-only APIs.
5. Modules never import from other modules. Shared behaviour moves into `src/core/` or `shared/`.

## Architecture Layers

```
Views (src/modules/*/view.ts)  ->  Module data (data.ts: repositories + pure functions)  ->  Core services (src/core)  ->  shared/
Worker: index.ts (HTTP, CORS, routing) -> auth.ts / admin.ts (sessions, users, roles, permissions) -> sync.ts (validation, permissions, owner scope, LWW) -> store.ts + mongo/ (wire protocol, SCRAM, BSON)
```

| Layer | Responsibility | Location |
| --- | --- | --- |
| Shared | Sync protocol types and guards, byte helpers | `shared/` |
| Core | Shell, router, DB, repository, sync engine, UI kit, media dock, theme, PWA, and the finance engine shared by the Finance tools (`finance/`) | `src/core/` |
| Module data | Repositories, pure calculations, validation shapes | `src/modules/<id>/data.ts`, `types.ts` |
| Module views | DOM rendering and event wiring | `src/modules/<id>/*-view.ts`, `view.ts` |
| Styles | Tokens, base components, shell; module CSS beside its view | `src/styles/`, `src/modules/<id>/*.css` |
| Service worker | Precache + cache-first offline shell | `src/sw.ts` |
| API | Auth, CORS, validation, MongoDB access | `worker/src/` |

**Golden rule:** views never call `fetch` or IndexedDB directly. They call module data functions or core services. Third-party HTTP (Hugging Face, online model APIs) goes through `src/core/http.ts` (`getJson`, `postEventStream`), which adds timeouts and typed errors.

## TypeScript Rules

1. `strict`, `noUncheckedIndexedAccess`, `noImplicitReturns`, `noUnusedLocals/Parameters`. Warnings are errors.
2. Never use the `any` type, in any form: no `: any`, `as any`, `any[]`, `Record<string, any>`, `Promise<any>`, or a generic that falls back to `any`. Do not disable `@typescript-eslint/no-explicit-any`. For data of unknown shape, use `unknown` and narrow it with a type guard or `matchesShape`. Also no non-null assertions (`!`) and no `@ts-ignore`. ESLint enforces `no-explicit-any` and `explicit-function-return-type`.
3. `interface` for object shapes. Exception: persisted module data uses `type` aliases so it stays assignable to `JsonObject`.
4. Validate everything crossing a boundary (IndexedDB reads, API responses, request bodies) with a type guard or `matchesShape`. Do not cast unknown data.
5. `readonly` on all model properties. `const` by default; `let` only for local view state that a `setState` closure replaces.
6. Functional module pattern. No classes.
7. Module-level mutable state only for a single cached resource inside core (`db.ts` connection, Worker SCRAM key cache).

## Robust Coding Principles

1. Guard clauses and early returns. No nested ternaries.
2. Keep functions short. A view `mount` may hold small render closures; extract anything reusable.
3. Every loop has a fixed upper bound (sync rounds, SASL steps, BSON depth).
4. Never leave a Promise floating: `await` it, or prefix `void` when fire-and-forget is intended.
5. Typed errors as plain objects with `type` and `message` (`ApiError`, `CryptoError`, `MongoServerError`, `ValidationError`). Never `throw new Error('failed')` in app code.
6. Timeouts on every network call (`AbortSignal.timeout`).
7. User-facing messages are safe and generic. Log details with `console.error`, never render them.
8. No `innerHTML`, `insertAdjacentHTML`, `eval`, or `Function` (ESLint blocks the first two). Build DOM with `el()`.

## Dependencies and Licences

1. Runtime dependencies: none, except the exception in rule 4. Implement natively first.
2. A new package needs all of these: (a) it is impossible or unreasonable to build natively, (b) it uses the MIT licence, verified in its `package.json` and repository, (c) it is free with no paid tier needed, (d) it is maintained with no known CVEs, (e) the version is pinned exactly and at least two weeks old.
3. `typescript` (Apache-2.0) is the only allowed non-MIT build dependency. `npm run licenses` fails on any non-MIT direct dependency that is not in its `ALLOWED_EXCEPTIONS` list.
4. Approved exception (2026-11-29): the AI and Chat modules (`src/modules/ai/`, `src/modules/chat/`) use the Desert Ant Labs SDKs `@desert-ant-labs/{clear,emo,redact,uhm,voz}` (Desert Ant Labs Source-Available License; free up to 100k monthly active devices, paid above), `@litertjs/core` (Apache-2.0), `onnxruntime-web` (MIT), `@wllama/wllama` and `@wllama/wllama-compat` (MIT, Chat; the compat build is the 32-bit WebAssembly Safari needs), and `pdfjs-dist` (Apache-2.0, PDF text in Chat). Desert Ant 6.0.0 was less than two weeks old when it was pinned. The SDKs send device licence events to `events.desertant.com`; they and wllama download weights from Hugging Face. Import the Desert Ant SDKs only from `src/modules/ai/models.worker.ts` and wllama only from `src/modules/chat/chat.worker.ts`, never on the main thread. Import `pdfjs-dist` only from `src/modules/chat/attachments.ts`, as a dynamic import. The Voice tab (2026-12-06) also imports `onnxruntime-web/webgpu` from `src/modules/ai/pocket-tts.ts`, used only in `voice.worker.ts`; it runs Kyutai Pocket TTS (weights CC BY 4.0) from the int8 ONNX export in the Hugging Face Space `KevinAHM/pocket-tts-web` (code Apache-2.0), pinned to one commit and cached in `voice-models-pocket-tts-v1`. Its tokenizer is the native `src/modules/ai/sentencepiece.ts`, not a package. Voice cloning needs the consent checkbox and the AI-made notice. The Vision tab (2026-12-06) runs Cactus Mirage (Apache-2.0) on the Cactus engine 4.2.2 WebAssembly build (Apache-2.0), downloaded at runtime from Hugging Face at pinned commits and checked against fixed SHA-256 hashes before use (`src/modules/ai/model-files.ts`, `mirage.ts`); the checked `cactus.js` runs as a module from a Blob URL inside `vision.worker.ts` only, never on the main thread. Do not vendor or update these files without new hashes. Do not add other packages under this exception.
4. Run Wrangler via `npx wrangler@<pinned>`; it is not a dependency.

## Change Management

1. Make the smallest diff that solves the problem. Code is liability.
2. Match surrounding naming and style. Reuse core helpers before you add new ones.
3. If code needs a comment to explain it, simplify it. No em dashes or emojis in code comments.
4. No placeholder or mock data in shipped code.
5. Before you finish, run `npm run lint`, `npm test`, and `npm run build`. Run `npm run licenses` after any dependency change.

## Deployment

1. GitHub Actions (`.github/workflows/deploy.yml`) builds and deploys `dist/` to Pages on push to `main`.
2. Deploy the Worker with `npm run worker:deploy`. Keep `ALLOWED_ORIGINS` in `worker/wrangler.toml` limited to the Pages origin, the custom domain, and localhost.
3. No source maps in production.
