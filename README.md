# DWSA Business Manager

A high-performance, mobile-first multi-tenant web application dashboard tailored for micro-businesses (provision stores, boutiques, children's shops, grain merchants, and local retailers). Designed for rapid daily bookkeeping, stock management, and real-time Profit & Loss (P&L) tracking with strict tenant isolation.

---

## 🚀 Tech Stack

- **Framework:** Next.js 15 (App Router, TypeScript)
- **Database:** [Neon](https://neon.tech) Serverless PostgreSQL
- **Security & Multi-Tenancy:** PostgreSQL Row-Level Security (RLS) via `app.current_store_id` session isolation
- **Styling:** Tailwind CSS v4 with mobile-first bottom navigation
- **Icons:** Lucide React
- **Package Manager:** pnpm

---

## 📁 Architecture Overview

```
├── app/
│   ├── layout.tsx             # Root layout with responsive AppShell
│   ├── page.tsx               # Store dashboard (KPIs, recent entries, low stock)
│   ├── inventory/             # Stock inventory and product management
│   ├── transactions/          # Bookkeeping ledger & filtering
│   │   └── new/               # Quick transaction logger (income / expense)
│   ├── reports/               # P&L statement and expense breakdown
│   ├── settings/              # Store profile and staff role management
│   ├── error.tsx              # Global error boundary
│   └── loading.tsx            # Global suspense loading fallback
├── components/
│   └── layout/
│       ├── AppShell.tsx       # Master responsive container
│       ├── Sidebar.tsx        # Desktop persistent sidebar
│       ├── TopHeader.tsx      # Sticky header with store & user details
│       └── MobileNav.tsx      # Fixed bottom nav bar for mobile devices
├── lib/
│   ├── db/
│   │   └── index.ts           # Neon serverless client & tenant session wrapper
│   └── utils.ts               # Currency formatting & class merge utilities
├── neon/
│   └── migrations/
│       └── 01_initial_schema.sql # Core PostgreSQL DDL, triggers, and RLS policies
└── types/
    └── database.ts            # TypeScript interfaces for entities & views
```

---

## 🔒 Multi-Tenancy & Row-Level Security (RLS)

Data isolation is guaranteed at the database level:
- Each table (`users`, `products`, `transactions`) is partitioned by `store_id`.
- The database enforces Row-Level Security policies checking `app.current_store_id`.
- Queries executed through `withStore(storeId, ...)` set `SET LOCAL app.current_store_id = storeId` within an isolated transaction.

---

## 🛠️ Getting Started

### 1. Prerequisites
- Node.js 18.18+ or 20+
- pnpm (`npm install -g pnpm`)
- A Neon PostgreSQL database instance

### 2. Environment Configuration
Copy the example environment file:
```bash
cp .env.example .env.local
```

Set your Neon connection string in `.env.local`:
```env
DATABASE_URL=postgresql://<user>:<password>@<neon-host>/<dbname>?sslmode=require
```

### 3. Database Migration
Apply the migration script to your Neon database via the Neon SQL Editor or `psql`:
```bash
psql "$DATABASE_URL" -f neon/migrations/01_initial_schema.sql
```

### 4. Running the Development Server
```bash
pnpm install
pnpm run dev
```

Visit [http://localhost:3000](http://localhost:3000) in your browser.

---

## 🧪 Verification & Build

```bash
# Run lint check
pnpm lint

# Production build
pnpm build
```

---

## 📦 Deployment

This application is ready to deploy on **Vercel**:
1. Connect your GitHub repository to Vercel.
2. In the Vercel project settings, set `DATABASE_URL` to your production Neon connection string.
3. Deploy!
