# DarziDesk

Production-ready web & PWA application for a clothing store selling **ready-made garments** and **fabric**, plus **custom tailoring**, **alteration**, and **dry-cleaning** orders.

- **Stack**: React 19, TypeScript, Vite 8, Tailwind CSS v4, Radix/shadcn UI, `vite-plugin-pwa`, Supabase (PostgreSQL, Auth, RLS, Storage), Vitest.
- **Conventions**: Money stored as integer **paise** (`bigint`), fabric in decimal **metres**, measurements canonically in **inches** with live `cm` toggle, dates displayed as **`DD-MM-YYYY`** (`Asia/Kolkata`).

---

## Quick Start

1. **Install dependencies**:
   ```bash
   pnpm install
   ```
2. **Configure Supabase**:
   - Create a hosted Supabase project.
   - Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
3. **Run SQL migrations in order** (Supabase Dashboard → SQL Editor):
   1. `supabase/migrations/0001_phase1_core.sql`
   2. `supabase/migrations/0002_phase2_inventory.sql`
   3. `supabase/migrations/0003_phase3_customers_measurements.sql`
   4. `supabase/migrations/0004_phase4_orders_stages.sql`
   5. `supabase/migrations/0005_phase5_billing.sql`
4. **(Optional) Seed clearable demo data**:
   - Run `supabase/seed_demo.sql`. Every seeded row has `is_demo = true` and can be wiped cleanly from **Backups & Data → Clear Demo Data**.
5. **Run database RLS verification scripts** (rollback-safe):
   - `supabase/tests/0001_phase1_rls.sql`
   - `supabase/tests/0002_phase2_inventory_rls.sql`
   - `supabase/tests/0003_phase3_rls.sql`
   - `supabase/tests/0004_phase4_rls.sql`
   - `supabase/tests/0005_phase5_rls.sql`
6. **Start the app**:
   ```bash
   pnpm dev
   ```
   Sign up the **first account** — it automatically becomes **Owner**.

---

## Scripts

- `pnpm dev` — start Vite dev server
- `pnpm typecheck` — run strict TypeScript check (`tsc -b --noEmit`)
- `pnpm test` — run Vitest automated test suite
- `pnpm lint` — run `oxlint`
- `pnpm build` — build production app + PWA service worker (`dist/`)
- `scripts/backup_daily.ps1` — PowerShell `pg_dump` script for Windows Task Scheduler (also use **Backups & Data → Download JSON Backup** inside the app, and enable Daily Backups in your Supabase project settings).

---

## Server-Enforced Roles & Cost Protection

Sensitive columns (**cost prices**, **stock ledger costs**, **PO/GRN costs**, **vendor dispatch costs**, **invoice cost snapshots**, and **service job prices**) live in separate RLS-protected tables so unauthorized roles cannot read them even via direct API calls:

- **Owner**: full access including Users, GST Tax Rates, Templates, Stages, Costs, Profit, Backups & Demo Wipe.
- **Manager**: everything except Users & GST Tax Settings.
- **Sales**: POS billing, Customers, Orders, Measurements, Catalog/Stock Levels (NO costs, NO profit, NO vendor costs).
- **Tailor / Dry-clean Staff**: assigned jobs only (`/my-jobs` & job detail), stage updates, notes, photos, read-only job measurements (ZERO prices/costs).
