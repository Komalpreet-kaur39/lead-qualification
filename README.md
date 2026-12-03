# Roister — Lead List Qualification & Data Cleaning Pipeline

A full-stack TypeScript / Next.js application for qualifying B2B prospect lists against an Ideal Customer Profile (ICP), running deterministic data cleaning and validation, and exporting campaign-ready CSVs.

## Technology Stack

- **Language:** TypeScript
- **Framework:** Next.js (Pages Router) + React
- **Backend:** Next.js API Routes (Node.js)
- **Database:** PostgreSQL (Neon) with Prisma ORM 7 (`@prisma/adapter-pg`)
- **LLM:** Google Gemini (`@google/genai`)
- **File Parsing:** `papaparse` (CSV), `pdf-parse` (ICP PDF), `formidable` (multipart uploads)

---

## Application Architecture

The application implements the full 9-step lead qualification pipeline:

1. **Campaign Creation & Import (`/campaigns/new`)** — a three-step chunked import:
   - `POST /api/campaigns/create` — creates the campaign and extracts text from the ICP PDF.
   - `POST /api/campaigns/[id]/import-chunk` — the browser stream-parses the CSV (`papaparse`) and uploads rows in ~2 MB batches. Each batch is validated and inserted server-side. Malformed CSV rows are recorded without halting the import.
   - `POST /api/campaigns/[id]/import-complete` — records the preprocessing summary and auto-generates the ICP prompts.
2. **Preprocessing (`src/lib/lead_import.ts`, `src/lib/email_validator.ts`)**
   - Drops rows with **blank emails**.
   - Drops rows with **malformed emails** (invalid syntax/TLD).
   - Drops **duplicate emails** (case-insensitive, trimmed).
   - Stores clean preprocessing breakdown metrics (`importedCount`, `blankEmailCount`, `invalidEmailCount`, `duplicateEmailCount`, `parseErrorCount`, `remainingLeads`) in PostgreSQL.
3. **ICP Prompt Generation & Editing (`src/lib/ai/gemini.ts`, `/api/generate-prompts`, `/api/save-prompts`)**
   - Automatically generates tailored **Company-Fit** and **Title-Fit** prompts from the extracted ICP text.
   - Both prompts are persisted to the database and remain editable in the **Prompts & ICP** tab before running or re-running qualification.
4. **Resumable Qualification Pipeline (`src/lib/qualification_runner.ts`, `/api/campaigns/[id]/process-batch`)**
   - **Stage 1 — Company Fit:** Evaluates company industry, tags, headcount, products/services, description, and location against the Company-Fit prompt (`fit` / `no_fit`). Only leads belonging to `fit` companies advance.
   - **Stage 2 — Title Fit:** Evaluates job titles (with seniority and department context) for company-fit leads against the Title-Fit prompt (`fit` / `no_fit`). Only `fit` titles advance.
   - **Stage 3 — Post-Fit Data Checks (`src/lib/post_fit_checks.ts`):**
     - **Personal Email Removal:** Drops public mailbox domains (`gmail.com`, `yahoo.com`, `hotmail.com`, `outlook.com`, `icloud.com`, `protonmail.com`, etc.) unless the company's own domain matches that provider.
     - **Email Domain Matching:** Validates that the email domain belongs to the company, allowing subdomains, different TLDs (e.g., `pat@acme.io` for `acme.com`), and reasonable variations.
     - **Name & Company Cleaning:** Strips first-name prefixes (`Dr`, `Prof`, `Professor`, `Mr`, `Mrs`, `Ms`, `Miss`, `Sir`), emojis, and symbols (keeping only the first word when a prefix/symbol is removed and multiple words remain), and strips company legal suffixes (`Inc`, `LLC`, `Ltd`, `Pte Ltd`, `Co Ltd`, `LLP`, etc.) and extra taglines/headlines.
5. **Reporting, Filtering & Export (`/campaigns/[id]`, `/api/campaigns/[id]/leads`, `/api/campaigns/[id]/export`)**
   - Live 5-step progress stepper (`Import` → `Clean` → `Company Fit` → `Title Fit` → `Finalize`), overview funnel breakdown, filterable/paginated results table with per-lead inspection modal, and streaming CSV export using cleaned names and companies.

---

## Handling Large Datasets (Scalability & Recovery)

The application is designed to process CSVs with thousands to tens of thousands of leads reliably, including on serverless platforms like Vercel:

1. **Chunked, Streaming Ingestion:** The CSV is never uploaded as one file. The browser stream-parses it 1 MB at a time and sends rows in batches capped at ~2 MB / 1,500 rows, keeping every request well under serverless body limits (Vercel: 4.5 MB) and keeping memory flat regardless of file size. Each batch is inserted with `prisma.lead.createMany({ skipDuplicates: true })`; the unique `(campaignId, email)` index makes duplicate detection global across batches and makes retries idempotent (failed batches are retried with backoff without double-counting).
2. **Company & Title Deduplication + LLM Batching:**
   - Within a campaign, leads sharing the same company profile are deduplicated and scored once per unique company (in batches of 15 unique companies across up to 3 concurrent LLM calls), and cached across batches via PostgreSQL.
   - Identical `(title, seniority, department)` combinations are similarly deduplicated and scored in batches of 25 unique titles, then persisted via grouped `updateMany` queries.
   - This typically reduces total LLM API calls by **5x–30x** on real B2B prospect lists.
3. **Resumable Batch Execution (Pause / Resume / Crash Recovery):**
   - Qualification executes in bounded, idempotent batches via `POST /api/campaigns/[id]/process-batch`, committing every completed batch directly to PostgreSQL and recomputing authoritative campaign counts.
   - Users can **Pause** and **Resume** at any time, and if a browser session or server request is interrupted mid-job, reopening the campaign automatically detects the incomplete job and allows resuming from the last completed batch without re-scoring already-processed leads.
4. **Server-Side Pagination & Streaming Export:**
   - The leads table uses indexed server-side pagination (50 rows/page) and filtering.
   - CSV export streams rows from PostgreSQL in cursor-paginated batches of 1,000 rows (`responseLimit: false`).

---

## Local Development Setup

### 1. Prerequisites

- Node.js 20+
- A PostgreSQL database (e.g., [Neon](https://neon.tech))
- A Google Gemini API key

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure Environment Variables

Copy `.env.example` to `.env` (and optionally `.env.local` for Next.js runtime overrides):

```bash
cp .env.example .env
```

Fill in:
- `DATABASE_URL` — Neon pooled connection string
- `DIRECT_URL` — Neon direct connection string (for Prisma migrations)
- `GEMINI_API_KEY` — Your Google Gemini API key
- `GEMINI_MODEL` — Model name (e.g., `gemini-2.5-flash`)

### 4. Generate Prisma Client & Run Migrations

```bash
npx prisma generate --config prisma7.config.ts
npx prisma migrate deploy --config prisma7.config.ts
```

### 5. Run the Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## Deployment (Vercel)

1. Push this repository to GitHub.
2. Import the project into [Vercel](https://vercel.com).
3. Add `DATABASE_URL`, `DIRECT_URL`, `GEMINI_API_KEY`, and `GEMINI_MODEL` in Vercel Project Environment Variables.
4. Deploy — `postinstall` and `build` automatically run `prisma generate --config prisma7.config.ts` before `next build`.
