# Ghassla — Laundry Management System V1

Multi-tenant SaaS for laundries in the Gulf (Bahrain, Saudi Arabia, the UAE, Kuwait, Qatar and Oman): picture-grid POS, receipts and garment tags, order tracking with barcode scanning, prepaid balances and packages, credit accounts, finance and VAT reports, staff and payroll, and an owner dashboard. One codebase serves many laundries, each fully isolated.

Built from *Laundry Management System — PRD (V1)*. [docs/PRD-COVERAGE.md](docs/PRD-COVERAGE.md) maps every requirement and acceptance criterion to the code and the tests that cover it.

| | |
|---|---|
| **Stack** | TypeScript everywhere · Fastify 5 API · PostgreSQL 16 + Prisma · React 19 + Vite + Tailwind 4 · Chromium for server-side PDFs |
| **Money** | One currency per shop: BHD (default), SAR, AED, KWD, QAR or OMR. Stored as `Decimal(12,3)`, calculated in integer thousandths and rounded to the currency's decimals (2 for SAR, AED and QAR). New shops get the currency's VAT rate and a converted starter price list; phone numbers follow its country. |
| **Time** | Each shop's own clock for every business date, report and the daily cash closing: UTC+3, or UTC+4 for shops in the UAE and Oman. It follows the shop's currency. |
| **Country** | Follows the shop's currency: VAT rate, clock, marketplace areas, and whether addresses have a block. The list is in `packages/shared/src/currency.ts` and `marketplace.ts`. Saudi e-invoicing (ZATCA) is not built. |
| **Language** | English and Arabic (right to left). Each user picks their screen language; each shop picks the language of its receipts and documents (English, Arabic, or both). Every text is in [`packages/shared/locales`](packages/shared/locales) (`en.json`, `ar.json`, shared by web, PDFs and receipts; API errors in `errors.ar.json`), and `npm run check:i18n` fails when a translation is missing. |
| **Hosting** | One Docker image + Postgres + a backup container (Coolify on Hetzner), nightly encrypted backups to a Hetzner Storage Box. Or Vercel (web + API services) with Supabase Postgres and Storage. |

## Quick start (development)

Requirements: Node 22+, PostgreSQL 16.

```bash
npm install
cp apps/api/.env.example apps/api/.env      # set DATABASE_URL, APP_SECRET; CHROMIUM_PATH optional
npm run db:migrate                          # prisma migrate deploy
npm run db:seed:demo -w @laundry/api        # plans, super admin, and the demo laundry
npm run dev                                 # API on :3000, web on :5173 (proxies /api)
```

Open http://localhost:5173 and sign in to the demo laundry:

| Shop code | User | Password | PIN | Lands on |
|---|---|---|---|---|
| `demo` | `owner` | `demo1234` | 1111 | Dashboard |
| `demo` | `manager` | `demo1234` | 2222 | Dashboard |
| `demo` | `cashier` | `demo1234` | 3333 | POS |
| `demo` | `worker` | `demo1234` | 4444 | Scan |

These passwords are public, so they are for development only: a production deployment creates the demo laundry only with a strong `DEMO_PASSWORD` (see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)).

The Ghassla super admin signs in with no shop code, using `SUPERADMIN_EMAIL` / `SUPERADMIN_PASSWORD` from `.env` (the development `.env.example` ships `admin@newmux.com` / `ChangeMe123!`; in production the app refuses a password under 12 characters or a well-known default). New laundries are created by the super admin after they have paid (see "Onboarding a paying laundry" in `docs/DEPLOYMENT.md`); set `PUBLIC_SIGNUP=true` to let them sign themselves up at `/signup` for a 14-day trial.

PDFs (A4 invoice, statements, payslips, report PDFs) need Chromium. Set `CHROMIUM_PATH`, or run `npx playwright install chromium` once.

## Tests

```bash
npm run typecheck      # shared + api + web
npm test               # shared unit tests + API integration tests (real Postgres: laundry_test)
npm run test:e2e       # Playwright: the acceptance criteria through the real UI (laundry_e2e)
npm run check:i18n     # every t('key') exists, and ar.json translates every text and API error
```

The API tests run against a real database: `TEST_DATABASE_URL`, default `postgresql://laundry:laundry@localhost:5432/laundry_test`. Each test creates its own laundry, so the database never needs resetting. Every acceptance criterion from PRD §6 has an automated test: AC1–AC10 at the API level, plus AC1, AC2, AC3, AC8 and AC9 in a real browser, with AC2 and AC9 running in phone viewports. [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs everything on each push, and also builds both Docker images.

## Repository layout

```
packages/shared   Money/VAT maths, permissions matrix, status flow, phone/time helpers,
                  settings schema, receipt + tag HTML renderers, barcodes, en.json
apps/api          Fastify API, Prisma schema + migrations, PDF rendering, jobs, seeds,
                  Vercel entrypoint (src/vercel.ts) and build step (scripts/vercel-build.ts)
apps/web          React PWA (POS, tracking, customers, finance, staff, settings, admin)
e2e               Playwright acceptance tests
deploy            Container entrypoint, backup container (restic → Storage Box)
docs              PRD coverage, architecture & accounting rules, deployment guide
```

## Deploying

**Docker / Coolify.** In Coolify, create a **Docker Compose** resource from this repo and set the variables from [`deploy/.env.example`](deploy/.env.example). Then attach your domain to the `app` service on port 3000. The app migrates the database itself on every start.

**Vercel + Supabase.** Import the repo into Vercel (the framework preset becomes *Services* from [`vercel.json`](vercel.json)) and set the variables from [`.env.example`](.env.example). The API build migrates the Supabase database once per production deployment; jobs run as Vercel Cron. Read the plan limits first: Hobby allows only daily cron and is non-commercial.

[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) covers the full steps for both: Coolify, plain Docker, Vercel + Supabase, backups and restore, counter printer setup, and upgrades.

## Documentation

- [docs/PRD-COVERAGE.md](docs/PRD-COVERAGE.md): requirement-by-requirement status, acceptance criteria → tests, and answers to the PRD's open questions.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): tenancy, security, data model, and accounting rules (revenue recognition, VAT, wallet, packages, payroll, cash closing).
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): hosting, backups, printing, operations.
