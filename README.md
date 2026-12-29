# Rasika — Pure Veg Heritage Dining & Restaurant

> **A full-stack, mobile-first, 100% Pure Vegetarian Restaurant QR Ordering, Live Kitchen Display (KDS), Billing & Automation platform** — built for real-world hospitality workflows in India (Delhi Chaat, Fast Food, Tandoor, Main Course, Royal Thalis & 12 Authentic Mithai).

![Rasika Homepage Hero](docs/screenshots/homepage-hero.png)

---

## Why This Project Exists

Modern restaurants pay heavy recurring commissions to aggregator apps while still juggling paper KOTs, prank QR orders, manual billing errors, and scattered WhatsApp receipts. **Rasika** replaces that chaos with a single, fast, brand-owned web application designed from a competitive teardown of **24 Indian and global hospitality brands & QR/POS platforms**.

- **Zero commission** on dine-in QR, takeaway, and direct delivery orders
- **Zero lag** real-time updates via Server-Sent Events (SSE) — no polling loops
- **Zero third-party bloat** — runs cleanly on Node.js with **built-in SQLite** locally and **PostgreSQL (Neon / Supabase / Railway)** in production
- **White-label ready** — change restaurant name, tagline, city, phone, GSTIN, UPI ID, and Google Review link from `.env` without touching source code

---

## Visual Walkthrough — How Every Screen Works

### 1. Editorial Brand Homepage (`/`)
Inspired by heritage dining houses, the public homepage uses a warm parchment, espresso, terracotta, and brass palette (`Fraunces`, `Plus Jakarta Sans`, `IBM Plex Mono`).
- Full-bleed hero photography with gentle motion reel (`Pause Reel` control)
- Instant **English / Hindi (`EN | हिं`)** language toggle
- Intent-driven navigation: **Order Online (60 Dishes)**, **Reserve a Table** (with smart party-size → tables-needed suggestion & seating preference), and **Live Pickup Tokens**
- **Security by design:** Staff/Admin login is intentionally hidden from the public navbar (accessible only via `/staff-login`)

![Rasika Homepage Hero](docs/screenshots/homepage-hero.png)

---

### 2. Customer QR Menu & Ordering — Desktop (`/order`)
Customers browse all **60 curated 100% Pure Vegetarian dishes** across 9 categories (`Delhi Chaat`, `Fast Food`, `Tandoor Starters`, `Main Course`, `Indian Breads`, `Biryani & Rice`, `Royal Thalis`, `Mithai & Desserts`, `Drinks`).
- Instant search + **Pure Veg**, **Jain**, and **Bestsellers** dietary filters
- **Order modes:** `Dine-In QR`, `Takeaway`, and `Delivery`
- Rich customization modal: Spice Level (`Mild / Medium / Spicy`), **Jain preparation option**, paid add-ons, and kitchen prep notes
- **Smart Cart:** "Pairs Well With Your Order" upsell strip, promo coupons (`WELCOME100`, `RASIKA15`, `MITHAI50`), optional staff tip, automatic **5% GST (2.5% CGST + 2.5% SGST)** calculation on the **server**, and double-tap protection via `Idempotency-Key` UUID

![Desktop QR Menu](docs/screenshots/order-menu-desktop.png)

---

### 3. Mobile-First Table QR Experience (`390×844`, `/t/T07?sig=...`)
Since diners scan table QR stands on their phones, every ordering screen is engineered for zero horizontal overflow and comfortable thumb tap targets.
- Automatic **HMAC-SHA256 QR signature verification** stops tampered/prank table links
- Optional GPS geofence verification button for dine-in anti-fake-order protection
- Persistent floating cart bar (`2 · ₹268 · REVIEW & PLACE ORDER →`)
- Live **Running Table Bill (`BILL`)** with **multi-round order merging** and equal bill split calculator (`÷2`, `÷3`, `÷4`, `÷6`)

<p align="center">
  <img src="docs/screenshots/order-menu-mobile.png" alt="Mobile Table QR Menu" width="320" />
</p>

---

### 4. Live Order Tracker & Smart Google Review Funnel (`/track/:orderCode`)
Every confirmed order immediately gets a real-time tracking link with **zero page reloads**.
- Live 4-step progress tracker pushed via SSE (`Confirmed` → `Cooking` → `Ready` → `Served`)
- Public privacy protection: guest phone numbers are masked (`80••••••32`) on both REST and SSE responses
- **Smart Google Review Funnel:**
  - **4–5 ★** ratings automatically invite the happy guest to leave a public **Google Review**
  - **1–3 ★** ratings stay **private** and alert the Owner Admin immediately for service recovery

![Live Order Tracker and Google Review Funnel](docs/screenshots/order-tracker-review-funnel.png)

---

### 5. Real-Time Kitchen Display System (`/kitchen`)
A dark, glare-free hospitality ticket board built for busy kitchens (`kitchen` or `admin` role required).
- **Real-time SSE push** (`<5ms`) with optional audio chime (`Sound` toggle)
- **Station filter tabs:** `All`, `Tandoor`, `Kitchen`, `Chaat`, `Fast Food`, `Drinks`
- **Aggregated Batch Summary (To Cook):** automatically totals identical dishes across active tickets (e.g., `Old Delhi Chole Bhature ×2`, `Raj Kachori ×1`) so chefs cook faster
- Elapsed timer badge + one-tap status buttons (`Start Cooking` → `Mark Ready` → `Served`) + quick links to **Captain POS** (`/captain`) and **Token Pickup TV** (`/display`)

![Kitchen Display System KDS](docs/screenshots/kitchen-kds-live.png)

---

### 6. Owner Control Center & Signed Table QR Stands (`/admin`)
Protected by DB-verified RBAC (`admin` role only), the owner dashboard consolidates operations, finance, marketing, and security into 9 tabs:
- **Floor Plan & QR:** Live status (`Available` / `Occupied` / `Bill Requested`) + 10 printable **HMAC-signed QR stands (`T01`–`T10`)** + **Privacy-safe Combined Table Bill** (strips guest names & phone numbers so shared bills never leak PII)
- **Orders & CSV:** Live order list, **1-tap `Mark Paid`**, **1-tap `WA Bill`** (opens WhatsApp pre-filled from the owner's number — ₹0 API cost!), **Razorpay `Pay Link`**, printable GST invoice, and **Excel-ready GST CSV export**
- **Sales Analytics:** Revenue by kitchen station chart & top-selling dishes ranking
- **Menu / Edit / Sold-Out:** Edit all 60 dishes, upload real photos (magic-byte validated), or toggle **1-tap Sold-Out** live across every open QR menu
- **Coupons:** Create, toggle, and track flat/percentage promo codes
- **Review Funnel:** Monitor 4–5★ Google redirects and resolve private 1–3★ alerts
- **Expenses & Cash Drawer:** Log daily expenses (`Cash / UPI / Card`) with real-time net profit & cash-in-drawer calculation
- **Reservations:** Manage party size, auto-suggested tables needed, seating preference, and booking status (`confirmed` / `seated` / `completed` / `cancelled`)
- **n8n & Audit:** Webhook delivery logs (`order.created`, `order.ready`, `payment.captured`, `table.combined_bill`), append-only anti-pilferage audit trail, and **Change Owner Password** (revokes all older refresh sessions immediately)

![Owner Admin Dashboard and Signed QR Stands](docs/screenshots/admin-floorplan-qr.png)

---

## System Architecture

```mermaid
flowchart LR
  Guest["Guest Mobile / QR Scan"] --> App["Express 5 Modular Monolith\n(HTML + REST API + SSE)"]
  Captain["Waiter Captain POS (/captain)"] --> App
  Kitchen["Kitchen KDS (/kitchen)"] --> App
  Admin["Owner Admin (/admin)"] --> App
  TV["Pickup TV Board (/display)"] --> App

  App --> Security["Helmet CSP · CORS · CSRF Guard\nZod v4 · scrypt · HttpOnly JWT · RBAC"]
  App --> DB["Dual DB Adapter\nSQLite (Local) / PostgreSQL (Cloud)"]
  App --> SSE["SSE Real-Time Hub\nkitchen · admin · display · track"]
  App --> Pay["Razorpay Orders + Payment Links\nHMAC-SHA256 Webhook Verify"]
  App --> WA["WhatsApp Billing\nFree wa.me + Optional n8n Cloud API"]
```

### Tech Stack
| Layer | Technology |
|---|---|
| **Backend** | Node.js (`>=22.5`), Express 5, Zod v4 (`4.6.7`), Helmet, CORS, `express-rate-limit` |
| **Database** | Dual Adapter: built-in `node:sqlite` (WAL mode) locally, **PostgreSQL (`pg`)** in production |
| **Real-Time** | Server-Sent Events (SSE) hub (`server/realtime.js`) with channel isolation |
| **Auth & Security** | `scrypt` password hashing, rotating `HttpOnly` JWT + refresh tokens, 5-strike lockout, DB-verified RBAC, HMAC-signed table QR codes, `Idempotency-Key` deduplication |
| **Frontend** | Responsive HTML5, Tailwind CSS, vanilla ES6 JS, RemixIcon, Google Fonts (`Fraunces`, `Plus Jakarta Sans`, `IBM Plex Mono`) |
| **Payments** | Razorpay (Orders, Payment Links & HMAC `payment.captured` webhook) + Counter/COD + dev-only `UPI_TEST` (auto-disabled in production) |
| **WhatsApp Billing** | **Free Click-to-Chat (`wa.me`)** built in (separate & privacy-safe combined bills) + optional **n8n / Meta Cloud API** webhooks |
| **Testing** | Built-in Node.js test runner (`node --test`) — **12/12 automated security & flow tests** |

---

## Security Highlights

- **Server-side pricing only:** Client-sent totals/prices are ignored; GST, discounts, add-ons, packaging, and tips are always recomputed from DB rows inside a transaction.
- **Restaurant Wi-Fi–safe rate limiting:** Dine-in QR orders are rate-limited per `(IP + TableCode)` so 20 tables sharing one Wi-Fi router never block each other.
- **Double-tap / slow-4G protection:** Every checkout sends a unique `Idempotency-Key` UUID so retries return the original `orderCode` instead of creating duplicate KOTs.
- **Strict privacy on shared bills:** Public table bills (`/api/orders/table-bill/:tableCode`), combined bills, and WhatsApp bill text contain **zero guest names and zero other guests' phone numbers**.
- **Magic-byte image upload validation:** Admin dish uploads verify actual file signatures (`PNG`, `JPEG`, `WEBP`), max 2 MB.
- **Dependency audit:** Verified clean (`npm audit --omit=dev` → **`0 vulnerabilities`**).

---

## Project Structure

```text
rasika-restaurant/
├── docs/screenshots/          # Real live screenshots used in this README
├── public/                    # Frontend views & static assets
│   ├── index.html             # Editorial brand homepage + table reservation modal
│   ├── order.html             # Customer QR / Takeaway / Delivery menu & checkout
│   ├── track.html             # Live SSE order tracker + 5★ Google Review Funnel
│   ├── display.html           # Fullscreen Token Pickup TV board
│   ├── staff-login.html       # Separate hidden staff login page
│   ├── kitchen.html           # Dark-mode Kitchen Display System (KDS)
│   ├── captain.html           # Mobile waiter quick-order POS
│   ├── admin.html             # 9-tab Owner Control Center
│   ├── css/rasika.css         # Brand tokens & responsive typography
│   ├── js/common.js           # Shared API client, refresh logic, XSS escaping, toasts
│   └── images/                # Curated pure-veg photography & Nano Banana dish photos
├── server/
│   ├── index.js               # Server bootstrap & graceful shutdown
│   ├── app.js                 # Express 5 app, CSP, CORS, CSRF, rawBody webhook hook
│   ├── realtime.js            # Zero-lag SSE broadcast hub
│   ├── config/env.js          # Single source of truth for env & production guards
│   ├── db/
│   │   ├── index.js           # Dual SQLite / PostgreSQL adapter + dbBool helper
│   │   ├── schema.sqlite.sql  # Local SQLite schema
│   │   ├── schema.postgres.sql# Production PostgreSQL schema (full parity)
│   │   └── seed.js            # Seeds 60 pure-veg dishes, 10 tables, coupons & staff
│   ├── middleware/            # auth, csrf, rateLimit, validate (Zod v4), errorHandler
│   ├── routes/                # auth, menu, table, order, payment, reservation, coupon, feedback, expense, admin
│   └── utils/                 # security (scrypt/HMAC), audit logging, webhook emitter
├── tests/api.test.js          # 12 automated API, security, privacy & schema tests
├── .env.example               # Safe environment variable template
└── package.json
```

---

## Local Installation (Run in Under 2 Minutes)

### Prerequisites
- **Node.js `v22.5+`** (tested on `v24.14.1`) — no MongoDB, PostgreSQL, or Docker required locally!

### Steps
```bash
# 1. Clone the repository
git clone https://github.com/<your-username>/<your-repo>.git
cd <your-repo>

# 2. Install dependencies
npm install

# 3. Create your local environment file
# Windows PowerShell:
Copy-Item .env.example .env
# macOS / Linux:
# cp .env.example .env

# 4. Run the full automated test suite (12/12 tests)
npm test

# 5. Start the server (auto-creates SQLite DB & seeds 60 dishes, 10 tables, coupons)
npm start
```

Open in your browser:
| Screen | URL | Access |
|---|---|---|
| **Customer Homepage** | `http://localhost:4000/` | Public |
| **Online / QR Menu** | `http://localhost:4000/order` | Public |
| **Sample Table QR** | `http://localhost:4000/t/T07` | Public |
| **Pickup Token TV** | `http://localhost:4000/display` | Public |
| **Staff Login** | `http://localhost:4000/staff-login` | Hidden portal |
| **Kitchen KDS** | `http://localhost:4000/kitchen` | `kitchen` / `admin` |
| **Captain POS** | `http://localhost:4000/captain` | `kitchen` / `admin` |
| **Owner Admin Panel** | `http://localhost:4000/admin` | `admin` only |

> Default local demo credentials are documented in `.env.example`. **Always change `ADMIN_PASSWORD`, `KITCHEN_PASSWORD`, `JWT_SECRET`, and `QR_SIGNING_SECRET` before any public deployment.**

---

## Cloud Deployment (Render / Railway + Neon PostgreSQL)

Because this app uses **persistent SSE connections**, deploy it to a long-running Node host (**Render**, **Railway**, or a VPS) paired with **Neon PostgreSQL** (not serverless-only static hosts).

1. Create a free PostgreSQL database on **Neon** (`https://neon.tech`) and copy its `DATABASE_URL`.
2. Push this repository to GitHub (`.env`, `data/`, `node_modules/`, and `public/images/uploads/` are automatically excluded by `.gitignore`).
3. Create a **Node Web Service** on **Render** (`Build Command: npm install`, `Start Command: npm start`).
4. Add these **Environment Variables**:
   ```env
   NODE_ENV=production
   DATABASE_URL=postgresql://...your-neon-connection-string...
   JWT_SECRET=<generate 96-char hex secret>
   QR_SIGNING_SECRET=<generate a second 96-char hex secret>
   ALLOWED_ORIGINS=https://your-service.onrender.com
   ADMIN_EMAIL=owner@yourdomain.in
   ADMIN_PASSWORD=<strong-unique-password>
   KITCHEN_EMAIL=kitchen@yourdomain.in
   KITCHEN_PASSWORD=<strong-unique-password>
   RESTAURANT_UPI_ID=yourbusiness@okaxis
   GOOGLE_REVIEW_URL=https://search.google.com/local/writereview?placeid=...
   ALLOW_DEMO_UPI=false
   ```
   Generate strong secrets locally with:
   ```bash
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   ```
5. Optional add-ons:
   - **Razorpay Live Payments:** Add `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET`, then point Razorpay Webhook to `https://your-domain/api/payments/webhook`.
   - **Auto WhatsApp (n8n + Meta Cloud API):** Add `N8N_WEBHOOK_URL` and `N8N_WEBHOOK_SECRET`. Without these, the built-in free **`WA Bill`** click-to-chat workflow works immediately with zero monthly fees.

> **Hosting note:** Free tiers typically sleep after ~15 minutes of inactivity and wake in ~30–50 seconds. For live paying restaurant clients, use an always-on paid dyno/VPS (~₹500–₹700/month) and persistent cloud image storage (e.g., Cloudinary) if staff upload dish photos from `/admin`.

---

## Automated Verification Summary

- **`npm test`** — **12 / 12 passing** (menu integrity, SQLi safety, tampered QR rejection, server-side pricing & multi-round merging, RBAC & sold-out sync, CSRF guard, coupons/feedback/CSV, `Idempotency-Key`, privacy-safe combined bills, Razorpay Payment Link + HMAC webhook + password change, PostgreSQL schema/SQL parity, reservation updates & Zod v4 validation)
- **`npm audit --omit=dev`** — **`0 vulnerabilities`**
- **Mobile & Desktop QA** — Verified `0` horizontal overflow at `390×844`, `60/60` images loading, `0` console errors

---

## License & Freelance Reuse

Built as a custom, full-stack hospitality portfolio project showcasing end-to-end product architecture, mobile-first UI/UX, real-time SSE systems, database dual-mode engineering, security hardening, and deployment readiness.

Interested in a similar custom QR ordering & automation website for your restaurant, café, or cloud kitchen? Re-brand everything in minutes via `.env` and deploy directly on the client's own cloud & payment accounts.
