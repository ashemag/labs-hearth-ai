# Hearth Labs

Next.js app and companion clients for Hearth Labs.

## Development

```bash
npm ci
npm run dev
```

The web app runs at [http://localhost:3000](http://localhost:3000).

Run these checks before shipping changes.

```bash
npm run check
npm run build
npm run test:browser
npm run test:onboarding -- --out-dir="$(mktemp -d)"
npm audit --omit=dev
```

`npm run check` runs ESLint with zero warnings, Next.js route type generation,
TypeScript, and the full test suite. The tests use mocked services and run
without production secrets. Run a single suite with, for example,
`npx tsx --test tests/rolodex/*.test.ts`. The web CI workflow runs the same
checks on pull requests and on pushes to main.

Run the browser suite after building. It launches local Chrome, serves the
built Rolodex from disk, and intercepts network traffic with fixture accounts.
Set `CHROME_PATH` to use a different Chrome or Chromium executable. The suite
requires no running development server or live account.

The onboarding check bundles the Remotion project in a temporary folder.
It leaves the published video untouched.

## Contact lists

Apply `20270102154829_add_list_stages.sql` before deploying the list API. It
adds stages, optional targets, and the function that saves stage order and moves
people back when a stage is removed. Lists without stages keep their usual view.
An account’s default list is an optional preference. Deleted or inaccessible
defaults fall back to Curated.

## Authentication

Hearth uses invite-only Supabase email sign-in. Set the Supabase URL, public key,
service role key, `NEXT_PUBLIC_APP_URL`, and `RESEND_API_KEY` in `.env.local`
using `.env.example` as a guide. Keep the service role and Resend keys server-side.
Use the deployed HTTPS origin for `NEXT_PUBLIC_APP_URL` in production. The local
development server uses its current loopback origin.

- Apply the existing Supabase migrations for `allowlist`, `waitlist`,
  `user_payments`, and their row-level security policies. Include the policy
  restrictions in `20260208230000_lock_down_public_data_exposure.sql`.
  Manage invitations directly in the database and store addresses in lowercase. Joining the waitlist does not grant access.
- `POST /api/auth/magic-link` checks the invitation and sends a one-time link
  through Resend. The web callback exchanges a token hash or PKCE code for a
  cookie session. Native clients can request the exact `/auth/electron-callback`
  or `/auth/ios-callback` URL on the app origin. Register both native URLs in
  Supabase Auth redirect settings when using those clients.
- `src/middleware.ts` refreshes sessions and routes visitors to sign-in,
  onboarding, or the Rolodex. Private API handlers use `withUser` independently.
  Both call `getAccess` in `src/server/auth/access.ts`. Authorization uses the
  verified user and reads invitations and payments with that user's database permissions.
- `withUser` requires a completed payment by default. Only checkout uses
  `{ requirePayment: false }`. Electron sync endpoints opt in to
  `{ allowBearer: true }`. API failures distinguish missing login (401),
  missing invitation (403), unpaid access (402), and lookup failures (503).
- Signing out ends the current session. Other devices stay signed in.

For local development, use `npm run dev -- --hostname 127.0.0.1` with a test
Supabase project. To enable the landing page sign-in shortcut and simulator
token endpoint, set `DEV_EMAIL` to an already invited address. Visit `/sign-in`
to try the email flow directly. Development shortcuts are disabled in production.
The auth tests use mocked services and require no credentials.

The email throttle is per process. A deployment with multiple instances needs
a shared rate limiter to enforce a single quota across them. The private beta
UI intentionally distinguishes an uninvited address from an invited one.

## X Developer access

In **Settings → X API**, paste the app-only **Bearer Token** from your
[X Developer Console](https://docs.x.com/fundamentals/authentication/oauth-2-0/bearer-tokens).
The consumer API key alone cannot authorize these lookups. Hearth checks the
token when you use it. Adding or linking an X profile and searching Discover
use your account’s token and X API quota. Removing the token stops new lookups
and leaves saved contacts intact.

For a new deployment, apply the `create_user_x_settings` migration and configure
the existing server-side `ENCRYPTION_KEY` (32 random bytes encoded as 64 hex
characters). The server encrypts tokens for each account before storage.
The settings API returns only whether a token is saved. There is no shared
X credential or environment fallback. `SERPAPI_KEY` is for LinkedIn only.

## Slack

Each workspace connects to a single Hearth account. Only the Slack user who
authorized the connection can send messages to that account. Connections
without an installer ID require reconnection in Settings. Disconnect the old
account before transferring a workspace.

Signed events are acknowledged before processing. Duplicate suppression, rate
limits, and refresh coordination are per process. Separate server instances
can still receive the same event. Test with a dedicated workspace before
enabling an installation for real contacts.

## Repo Layout

```txt
src/app/                 Next.js app routes and API route entrypoints
src/features/            Product feature modules and feature-owned UI
src/server/              Server-side route helpers and domain services
src/lib/                 Shared clients, integrations, and low-level utilities
src/components/          Shared UI and marketing components
supabase/migrations/     Database schema migrations
chrome-extension/        Chrome extension client
electron-imessage/       Electron iMessage helper
ios/                     iOS client files
scripts/                 One-off migration and maintenance scripts
public/                  Static assets
```

## Structural Conventions

Keep `src/app` thin. Route files should wire request/response behavior and delegate product logic to `src/features` or `src/server`.

For authenticated API routes, prefer `withUser` from `src/server/api/route.ts`. It centralizes Supabase user lookup, JSON error handling, and common request validation helpers.

For Rolodex UI, use `src/features/rolodex` as the feature boundary. The `/app/rolodex` route imports that feature through `src/features/rolodex/index.ts`.

Keep filters, display logic, and serialization independent of the DOM. Profile
drafts belong to the selected contact. The shared collection hooks own initial
reads, cancellation, and live refreshes. Server-side contact operations belong
in `src/server/rolodex`. Check ownership before writing related records and
bind queries to the verified user ID.

The shared Supabase test fixture in `tests/support/database.ts` captures requests
using the real query builder with a mocked HTTP transport. Avoid logging message
bodies, contact details, OAuth tokens, and raw provider responses.

Keep generated Contentful export error logs out of version control.
