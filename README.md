# House of Solupers — Solution Developer's Portal

Official web platform for **Solution Developers (House of Solupers)**, built with React, Vite, Tailwind CSS, GSAP, Cloudflare Workers (static assets + `/api/*` reverse proxy), Express 5, Prisma, and Neon PostgreSQL. It provides username/password authentication with two server-enforced roles (`ADMIN` and `MEMBER`), Argon2id password hashes, and signed `HttpOnly` host-only session cookies.

## System Architecture

```mermaid
flowchart TB
  Browser["Browser Client: https://www.houseofsolupers.com"]
  Edge["Cloudflare Edge: wrangler.jsonc"]
  Assets["Cloudflare Static Assets: ./dist SPA Fallback"]
  Proxy["Cloudflare Worker API Proxy: worker/index.js"]
  Express["Render Docker Web Service: Express 5 API on 0.0.0.0:PORT"]
  RBAC["Auth & RBAC Layer: Signed HttpOnly Cookie, Argon2id, Rate Limit"]
  DB["Neon PostgreSQL via Prisma ORM"]

  Browser -->|"Page routes: /, /login, /member, /admin, /team"| Edge
  Browser -->|"Same-origin API calls: /api/* + Cookie"| Edge
  Edge -->|"Static files & SPA index.html"| Assets
  Edge -->|"run_worker_first: /api, /api/*"| Proxy
  Proxy -->|"HTTPS to RENDER_ORIGIN - no-store, host-only Set-Cookie"| Express
  Express --> RBAC
  RBAC -->|"DATABASE_URL pooler + DIRECT_URL migrations"| DB
```

### Request & Security Flow

1. **Frontend & SPA Routing (`Cloudflare Static Assets`)**: Serves `./dist` from Cloudflare edge with `not_found_handling: "single-page-application"`, so direct page loads and refreshes on `/`, `/studio`, `/joining-portal`, `/community`, `/about`, `/team`, `/login`, `/member`, and `/admin` return the React app cleanly.
2. **Same-Origin API Reverse Proxy (`worker/index.js`)**: Configured via `run_worker_first: ["/api", "/api/*"]` in `wrangler.jsonc`. Forwards `/api` and `/api/*` requests over HTTPS strictly to the validated `RENDER_ORIGIN` (`https://*.onrender.com`), strips internal `Host`/`cf-*`/hop-by-hop headers, preserves `Cookie` and multi-value `Set-Cookie` headers as host-only cookies for `www.houseofsolupers.com`, and enforces `Cache-Control: no-store` so auth/session data is never cached.
3. **Express API & RBAC (`server/` on Render Docker)**: Enforces login rate limiting (`express-rate-limit`), verifies Argon2id password hashes, issues signed `HttpOnly` (`SameSite=Lax`, `Secure` in production) session cookies, tracks DB-backed session revocation and the 20-minute `ADMIN` idle timeout, and gates `/api/member/*`, `/api/mentorship/*`, and `/api/admin/*` strictly on database-reloaded user roles.
4. **Persistence (`prisma/` on Neon PostgreSQL)**: Stores `User`, `Session`, `AuditLog`, `MentorshipSession`, and `EscalationTicket` records using pooled `DATABASE_URL` connections (with 30s connection/pool timeouts) and unpooled `DIRECT_URL` migrations (`debian-openssl-3.0.x` + `native` Prisma binary targets).

## Project Structure

```text
├── prisma/                 # PostgreSQL schema, Debian OpenSSL 3.0 targets & migrations
├── public/                 # Static assets and member portraits (/images)
├── server/                 # Express API, auth/RBAC middleware, CLI & Domain Mentorship engine
├── worker/                 # Cloudflare Worker /api/* reverse proxy and proxy/RBAC test suite
├── wrangler.jsonc          # Cloudflare Workers Static Assets + run_worker_first configuration
├── Dockerfile              # Multi-stage Node 24 Bookworm image for Render Web Service
├── ARCHITECTURE.md         # Authentication, RBAC, and database persistence architecture
├── DEPLOYMENT.md           # Production deployment, backups, and security verification checklist
└── src/
    ├── App.jsx             # Root router shell, AuthProvider, theme & back navigation
    ├── main.jsx            # React DOM entry point (BrowserRouter)
    ├── api/                # Typed JSON fetch helpers with credentials: 'include'
    ├── context/            # AuthProvider & useAuth hook
    ├── shared/             # Shared hooks, global styles, and reusable UI components
    ├── tests/              # Vitest authentication and RBAC routing tests
    └── features/           # Feature-based modules
        ├── auth/           # LoginPage, MemberDashboard, AdminDashboard, PortalGuard
        ├── collaborations/ # Strategic Alliances page & data
        ├── devbot/         # DevBot assistant widget
        ├── events/         # Events Protocol page & data
        ├── gallery/        # 3D Cube Gallery, Lightbox, StatsModal & gallery data
        ├── home/           # Hero, FoundersCarousel, NoticeSection, TechTicker, Initiatives, Mission
        ├── layout/         # Navbar, Footer, ContactSection
        ├── legacy/         # Presidential Map & Journey Timeline
        ├── mentorship/     # Authenticated Domain Mentorship Chatbot UI
        ├── projects/       # The Arsenal projects showcase
        ├── team/           # Soluper Directory, TeamPage, and SoluperProfile
        └── workspace/      # Top-bar Solupers Workspace pages (Articles, Studio, Tracks, Community)
```

## Run locally on Windows

1. Provision a PostgreSQL database (such as **Neon Lakebase Postgres**) or start local PostgreSQL on port `5432`.
2. Copy `.env.example` to `.env` and set `DATABASE_URL` (pooled `-pooler` connection on Neon), `DIRECT_URL` (unpooled direct connection for Prisma migrations), `SESSION_SECRET` (32+ random chars), and `COOKIE_SECURE=false` for local HTTP development. Never commit `.env`.
3. Run:

   ```powershell
   npm install
   npx prisma generate
   npm run db:check
   npm run db:migrate
   ```

4. Create the first administrator:

   ```powershell
   $env:ADMIN_USERNAME='club_admin'
   $env:ADMIN_PASSWORD='use-a-strong-unique-password'
   $env:ADMIN_DISPLAY_NAME='Club Administrator'
   npm run admin:bootstrap
   ```

5. Start the site with `npm run dev`, then visit `http://localhost:5173`.

`npm run db:check` distinguishes a stopped database service from rejected database credentials without printing your connection string.

## Production Deployment (Cloudflare Workers + Render + Neon)

- **Render Web Service (`Dockerfile`)**: Set `NODE_ENV=production`, `DATABASE_URL`, `DIRECT_URL`, `SESSION_SECRET` (32+ random chars), and keep `CORS_ALLOWED_ORIGIN` empty when proxied through Cloudflare on the same origin.
- **Cloudflare Worker (`wrangler.jsonc`)**: Set `"name"` to match your Cloudflare Worker, add the secret `RENDER_ORIGIN=https://<your-render-service>.onrender.com`, build with `npm run build`, and deploy (`npx wrangler deploy` or Git integration).

## Validation

```powershell
npm test
npm run test:worker
npm run build
npm run lint
```

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the security & persistence design and [DEPLOYMENT.md](./DEPLOYMENT.md) for HTTPS production configuration.
