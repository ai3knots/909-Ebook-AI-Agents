<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Code Quality, Modularity & Reusability Rules (MANDATORY)

## 1. Small, Single-Responsibility Functions & Files
- **Function Size**: Keep functions focused on a single task — target **under 40–50 lines** per function. Extract complex branching, formatting, or DB query builders into small, named helper functions.
- **File Size**: Keep new modules under **250–300 lines**. Never add large inline blocks to existing files; split into focused submodules (e.g., `helpers/`, `components/`, `services/<domain>/`).
- **Early Returns**: Use guard clauses and early returns instead of deep `if/else` nesting (max 2–3 levels of indentation).

## 2. Strict Layer Separation (Thin Entrypoints)
- **Server Actions (`src/actions/*.ts`)**: Must stay thin wrappers (validation + `revalidatePath` + delegating to `src/services/<domain>/*.service.ts`). Never put raw multi-step business logic or large Mongoose pipelines directly in action files.
- **API Routes (`src/app/api/**/route.ts`)**: Keep route handlers thin (auth/guard check → parse input → call service/helper → return response).
- **Pure Config & Helpers (`src/lib/*.ts`)**: Centralize constants, personas, and pure business rules in dependency-free modules so both client and server code share a single source of truth.

## 3. Reuse Before Writing (Zero Duplication)
- **Shared Utilities**: Always check and reuse `src/lib/shared/` (`ok`, `fail`, `getErrorMessage`, `serializeDoc`, `normalizePhoneDigits`, `getAuthorName`, `isValidObjectId`, `isValidEmail`), `src/lib/ai/gemini.ts`, `src/lib/mail/transporter.ts`, `src/lib/liveChatAdvisorConfig.ts`, `src/lib/callGreetingBuilder.ts`, and `src/lib/leadChatLookup.ts` before writing new helpers.
- **UI Kit Primitives**: Always reuse `src/components/ui/` (`Button`, `Modal`, `Badge`, `Card`, `SearchInput`, `EmptyState`, `Avatar`, `PaginationBar`) and `src/hooks/useAsyncAction.ts` instead of duplicating raw Tailwind modal/button boilerplate.
- **DRY Threshold**: If a query, regex, or formatting block is needed in 2+ places, extract it into a shared helper immediately.

## 4. Database & Async Efficiency
- **No N+1 Queries**: Never run Mongoose queries inside a `for`/`map` loop. Pre-fetch with `$in` or batch writes with `bulkWrite`.
- **Parallel I/O**: Run independent DB or API calls in parallel with `Promise.all()`.
