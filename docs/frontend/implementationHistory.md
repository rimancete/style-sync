# Frontend Implementation History

A chronological log of significant implementation milestones for the StyleSync frontend.

## 2026-01-17: Initial Architecture & Setup
- **Migration to Vite**: Migrated from Create React App to Vite 6 for faster builds and modern features.
- **React 19 Upgrade**: Updated to the latest stable version of React 19.
- **TanStack Ecosystem**: Integrated TanStack Router, TanStack Query, and TanStack Form (note: switched to React Hook Form for better ecosystem support).
- **State Management**: Established hybrid approach using Zustand (Global) and Constate (Local).
- **Theming System**: Implemented dynamic CSS-variable based theming fetched from API.
- **Icon System**: Created a custom SVG-based icon provider system.
- **API Pattern**: Built a consistent API client pattern using native `fetch` and TanStack Query wrappers.
- **Testing Infrastructure**: Configured Vitest and MSW for unit and integration testing.
- **Initial Screens**: Implemented Login, Registration, and Home page shells.

## 2026-07-25: Login Screen Layout & Structure Refactor (Issue #6)
- **Modular Login**: Decomposed monolithic `Login.tsx` into Banner, LoginViews (`LoginFormView`, `ViewTransition`), `LoginViewAlert`, `constants.ts`, and `types.ts`, following the team's composition pattern.
- **shadcn Form stack**: Added `button`, `input`, `label`, `form`, `alert` under `components/ui/` and `FormElements.Input` with RHF Controller + a11y wiring (`id`, `htmlFor`, `aria-describedby`).
- **Motion**: Added `framer-motion`; Banner uses 6s rotating slides, throttled mouse parallax (transform-only), and `ViewTransition` for right-panel enter/exit.
- **Assets**: Created StyleSync decorative SVGs (top/bottom topography plus salon/booking icon groups).
- **i18n / routing fixes**: Password `minLength` interpolates `{ count: 6 }`; `login.signingIn` for loading; unauthenticated `/` navigates to `/login`.
- **Auth APIs unchanged**: `useLogin` and `authStore` left intact.

## 2026-08-15: API and session foundation (Issue #11)
- **Transport**: `request()` is the only `fetch` call; `errorTreatment()` unwraps `{ data }`, returns `null` on 204, and attaches `status`/`errors` on failures (including 428).
- **Env**: `utils/env.ts` is the only reader of `import.meta.env`. Default API URL is `http://localhost:3001`. MSW and `mockData` sit behind `VITE_ENABLE_MOCKS` (off by default). Persist keys come from `VITE_AUTH_STORAGE_KEY` / `VITE_THEME_STORAGE_KEY` / `VITE_I18N_STORAGE_KEY` (defaults `StyleSync_*_Dev`).
- **Session**: `authStore` matches `AuthResponseDto` (`token`, `refreshToken`, `userId`, `userName`, `phone`, `customers`, `defaultCustomerId`). `role` and `email` come from `jwt-decode`. Persist schema version 2 discards the old `{ user, token }` shape.
- **Refresh**: single-flight retry on 401 inside `request`; `restoreSession` waits for persist hydration, then runs in `__root` before the first paint so an expired access token does not flash login. Home probes the session with `GET /api/customers/my-customers`.
- **Notify**: shadcn toast primitives + `notify.error` / `notify.success`. Login keeps `showError: false` (inline alert).
- **Facades**: `useQuery` / `useMutation` no longer contain network logic; query keys are prefixed with the active customer id.
- **Manual checks**: signed off 2026-08-22 against the real API (scenarios 1–4 and 6–8; 5 via the single-flight unit test; 9 deferred to #12). Playbook removed after sign-off.

## 2026-09-05: Session review follow-up (PR #13)

- **Types**: `SessionExpiredError` implements `APIError` with `status: 401` so facades and the synthetic expiry share one failure shape. `performRefresh` only swallows `TypeError` / `ApiError`.
- **Store**: unused `setTokens` removed; refresh already goes through `setSession`.
- **UX**: `__root` shows `common.loading` while restoring; User/Admin Home copy goes through i18n.
- **Tooling**: root `pnpm dev` filters `style-sync-server`. Constitution v1.2 documents `VITE_ENABLE_MOCKS` and colocated tests.
- **Tests**: no new infrastructure tests. Business-rule coverage from the review is queued on Issue #12.

## 2026-09-18: Login API integration (Issue #12)

- **Errors**: login maps `APIError` by status — 401/unknown → `errors.loginFailed`, 422 → per-field `setError` (alert only if no field mapped), 429 → `errors.tooManyAttempts`. Inline `LoginViewAlert` only (`showError: false`).
- **Redirect**: `/login` declares `search.redirect`. After `setSession`, navigation uses `getSafeInternalPath` (single leading `/`; rejects `//`, `://`, `javascript:`, backslashes) or `/` (role home via `index.tsx`). STAFF still lands on User Home.
- **Admin guard**: `_authenticated/admin` `beforeLoad` requires `role === 'ADMIN'`; others go to `/`. Server remains the authorizer.
- **Password**: `FormElements.Input` `endIcon` (wrapper outside `FormControl`). Eye / EyeOff toggle, `pr-10`, disabled while pending.
- **Tests**: Login screen MSW coverage for ADMIN/CLIENT/STAFF destinations, 401 without refresh, 422 field errors, public bounce, admin guard, return URL, malicious redirect, password toggle. Leftovers from PR #13: `restoreSession` clears on failed refresh; `scopeQueryKey` isolates by tenant.

## 2026-10-17: Register API integration (Issue #15)

- **Route**: public `/register` replaced by `/salon/:slug/register`. The create-account link left `/login` until tenant context exists. Register still links back to `/login`.
- **API**: `useRegister(slug)` posts `{ name, email, password, phone? }` to `POST /api/salon/:slug/auth/register`, stores `AuthResponse`, and navigates to `/`. `confirmPassword` and the terms checkbox stay on the client. A blank slug does not POST.
- **428**: inline dialog asks to link an existing account. Cancel does not retry. Confirm resends the same payload with `confirmLink: true`. The copy says the typed password is not checked against the existing account. `409` and `400` use the inline alert (`showError: false`).
- **Banner**: register keeps its own headline, subtitle, and three benefits, in the login banner card (gradient, parallax, rotating slides), translated in EN and PT.
- **Manual checks**: signed off against the real API. Playbook removed after sign-off.

## 2026-11-14: Tenant context & branding (Issue #19)

- **Theme**: `brandingToCssVars` maps palette tokens to shadcn HSL vars; `applyCustomerBranding` writes `<style id="tenant-theme">` plus title/favicons. `themeStore` v1 stores a nullable preference and follows `prefers-color-scheme` until the user toggles. An inline script in `index.html` sets `dark` before React mounts. `index.css` defaults are the design-system light and dark palettes. Acme is gold (`#76520e`) and cream (`#fdf8e1`) with gold-tinted surfaces so it does not copy the system cyan.
- **Session**: `authStore` v3 keeps `activeCustomerId` / `activeCustomerSlug`. Query keys and expiry redirects use the active salon. Neutral login is ADMIN/STAFF only; CLIENT uses `POST /api/salon/:slug/auth/login`.
- **Routes**: `/salon/$slug` loads branding before paint (404/inactive → `SalonNotFound`). Client area lives under `/salon/$slug/_client` with `ClientShell`. `/login` stays system-themed. ADMIN/STAFF share `AdminShell`; several companies go through `/select-company`. `/` and `/user` redirect a CLIENT to the active slug.
- **Shells**: sidebar + header + `max-w-[1280px]` card container, tokens only. Salon switcher (CLIENT, 2+ links) replaces the slug in the URL. Company switcher (ADMIN/STAFF) updates the active id and invalidates scoped queries.
- **Tests**: Login/Register screens use `test/renderApp.tsx`. `tenant-routes.test.tsx` covers not-found, unlinked redirect, salon switch, company picker, and post-login return URLs. Manual playbook signed off and removed.

## 2026-12-12: Client bookings home (Issue #25)

- **Routes**: `/salon/:slug` redirects to `/salon/:slug/bookings`. `/salon/:slug/user` redirects to the profile. `getHomePath` for a CLIENT is `/salon/:slug/bookings`. `ClientShell` keeps Home (exact match) and Profile; the Bookings nav item is gone until the create flow.
- **List**: `DataList` is a headless TanStack Table (search, status filter, sort). Cards follow the design-system home block with theme tokens. The next future pending or confirmed card is highlighted. Date and time use `branchTimezone` on a 24-hour clock. A null professional reads as "any professional".
- **Cancel**: the action is only on a future pending or confirmed booking. Success closes the dialog, toasts, and reloads. `404` and `409` stay in the dialog with a translated message and reload the list. The salon DELETE checks the owner, status, and time; admin DELETE does not.
- **API**: `useMutation` accepts an endpoint function, and DELETE does not send the variables as a body. `branchTimezone` is additive on the booking response.


