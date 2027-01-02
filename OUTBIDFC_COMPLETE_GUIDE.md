# OutbidFC — Complete Project & Session Master Documentation

> **Document Generated:** 2027-01-01 (PKT)  
> **Project Status:** Live in production at **https://outbidfc.app** (code commits through `0a6cff1`+ on `main`, auto-deployed via GitHub Actions; **Gumroad live checkout & payouts active**) `[CHANGED: 2027-01-01]`  
> **Living Document Rule:** Read this file before starting any change in this repository. Whenever code, config, infrastructure, SEO, payments, or pending items change, update the affected lines with an inline **`[CHANGED: YYYY-MM-DD]`** marker and append a bullet to **`## 10. Living Change Log`** (see `AGENTS.md`).  
> **Security Note:** This public repository copy intentionally omits private API keys, webhook secrets, OAuth tokens, personal emails, account/zone IDs, local user paths, and personal KYC/banking details.

---

## 1. Executive Summary & Live Links

**OutbidFC** is a real-time multiplayer football player auction web application serving both **FC Mobile Season 27** (`/fc-mobile`) and **EA FC 27** (`/fc-27`) from a single SEO-friendly commercial domain. Players and creators can spin up live auction rooms in seconds with zero login, real EA FC card ratings/cutouts, mystery position cards, `+15%` steal windows, toggleable chaos events, smart AI bots, a `16:9` OBS Clean Mode, and automatic round-robin league simulation.

| Item | Value |
|---|---|
| **Brand Name** | OutbidFC |
| **Live Production URL** | `https://outbidfc.app` (`http://` and `www.` 301-redirect to apex HTTPS) |
| **GitHub Repository** | `https://github.com/ghusharibdev/outbidfc` (`main` branch, public) |
| **Public Support Email** | `support@outbidfc.app` (Cloudflare Email Routing → owner forwarding inbox configured in Dashboard, Verified & Active) `[CHANGED: 2027-01-01]` |
| **Main App Workspace** | `<repo-root>` (`outbidfc`) `[CHANGED: 2027-01-01]` |
| **Remotion Promo Workspace** | `<promo-studio-dir>` (`outbidfc-promos`) `[CHANGED: 2027-01-01]` |
| **Cloudflare Account / Zone IDs** | Configured in Cloudflare Dashboard & GitHub Secrets (omitted from public repo) `[CHANGED: 2027-01-01]` |
| **Nameservers** | `rocky.ns.cloudflare.com`, `meera.ns.cloudflare.com` |
| **Core Stack** | Cloudflare Workers · SQLite Durable Objects (`AuctionRoom`, `LicenseStore`) · Hono SSR · React 19 · Vite 6 · Tailwind CSS v4 · TypeScript · Vitest · GitHub Actions CI/CD · Gumroad Checkout + Ping/License API · Remotion 4 + FFmpeg | `[CHANGED: 2027-01-01]`

---

## 2. Origin Idea, Market Research & Strategy Decisions

### Market Gap Found
- Live browser multiplayer football auction systems exist sporadically for console EA FC creators, **with no modern, free, mobile-responsive platform built for FC Mobile Season 27** (which updates weekly every Thursday at `01:00 UTC` / `06:00 AM PKT`).
- Combining **both** modes under one roof closes the FC Mobile gap while also offering an upgraded experience for EA FC 27 leagues and streamers.

### Strategic Decisions Locked In
1. **Single Dual-Route Site vs. Two Separate Sites:** Built **one** SEO-friendly site with dedicated routes (`/fc-mobile` and `/fc-27`) to consolidate domain authority, backlinks, sitemap indexing, and maintenance.
2. **Pure Commercial Branding:** Zero third-party creator/competitor names, zero personal handles in the domain or public UI, zero `"Updated on YYYY-MM-DD"` badges on public cards, and zero internal stack/infrastructure labels (`GitHub Actions`, `Cloudflare Workers`, `Durable Objects`, `localStorage`, `PKT`) exposed in public HTML. `[CHANGED: 2027-01-01]`
3. **Typography:** Modern commercial fonts only — **`Outfit`** (brand & headings), **`Plus Jakarta Sans`** (body/UI), **`Barlow Condensed`** (ratings, budgets, countdowns, promo display hooks). Zero monospace fonts.
4. **Hybrid Monetization Model:**
   - **Community Free (`$0 / forever`):** Unlimited live rooms (up to 8 managers), both FC Mobile & EA FC 27 modes, Mystery Cards, Steal Windows, Chaos Events, `0–3` AI Bots, custom CSV/JSON pool importer, OBS Clean Mode (subtle watermark).
   - **Creator Pro (`$9 / month`):** Remove OutbidFC watermark in OBS Mode, custom channel name & brand accent, unlimited saved pools & rule presets, high-res summary & thumbnail export, priority Thursday promo pack updates.
   - **Custom Event Setup (`$49 one-time`):** Custom theme & tournament header, pre-loaded league roster & ratings JSON, sponsor logo placement on OBS stage, dedicated setup walkthrough.
5. **100% Free MVP Infrastructure:** Built and hosted on free tiers (Cloudflare Workers/DO Free, GitHub Actions Free, Name.com 1-year free `.app` domain via GitHub Student Developer Pack, Cloudflare Email Routing Free).

---

## 3. Full Feature Breakdown & Architecture

### A. Real EA FC Player Card Data (`256` Total Cards Across 6 Pools)
Pulled via `scripts/fetch-ea-cards.mjs` (`npm run fetch:ea-cards`) from EA's public ratings API (`https://drop-api.ea.com/rating/ea-sports-fc`) with real ratings, official `shieldUrl`, transparent cutout `avatarUrl`, `clubBadgeUrl`, `nationFlagUrl`, and accurate 6 face stats (including Goalkeeper `DIV / HAN / KIC / REF / SPD / POS`, correctly mapping EA's `stats.def.value` to GK `SPD`). Icons retain verified `330px` Wikimedia portraits and `flagcdn.com` flags.

| Mode | File | Pools (`id: count`) | Total | OVR Range |
|---|---|---|---:|---|
| **FC Mobile S27** | `src/data/json/fc-mobile.json` | `fcm-weekly-meta` (49, **23 Winter Wonders** + 26 TOTY/UCL/Ballon d'Or/Icons), `fcm-icons` (36), `fcm-base-rising` (44) | **129** | `108–124` | `[CHANGED: 2027-01-01]`
| **EA FC 27** | `src/data/json/fc27.json` | `fc27-world-cup` (48, latest FC 27 cutouts), `fc27-ucl` (44), `fc27-icons` (36) | **128** | `84–95` | `[CHANGED: 2027-01-01]`

- Public API responses strip internal metadata (`updatedAt`, `sourceNote`, `resetSchedule`) via `getPublicModeMeta` and `summarizePool` in `src/data/pools.ts`.
- Players can also paste/import custom **CSV or JSON** pools right in the lobby (`POST /api/pools/validate`).

### B. Real-Time Multiplayer Auction Engine (`src/worker/auction-room.ts`)
- Backed by a **Cloudflare SQLite Durable Object** (`AuctionRoom`) keyed by a 6-character room code (`ABCDEFGHJKLMNPQRSTUVWXYZ23456789`).
- **Phases:** `lobby` → `bidding` (anti-snipe timer + `serverTime` clock-offset sync) → `steal` (`6.5s` hijack window at `+15%`, `1–3` steal tokens) → `reveal` → `event` (Chaos Events) → `paused` → `finished`.
- **Smart Formation & Position Solver (`src/shared/formations.ts`):** Exact maximum-weight bipartite matching (`optimizeSquadPlacement`, bitmask DP over 11 slots) puts every player into their best matching real position (`RB` at `RB`, `LB` at `LB`, `RM`/`RW` at `RM`/`RW`, `CB` at `LCB`/`RCB`, `ST` at `ST`/`LS`/`RS`, `GK` strictly at `GK`). Managers can also tap two outfield players on `My Pitch` to swap slots (`swapSlots` WS action). `[CHANGED: 2027-01-01]`
- **Real-World Sports Auction Engine (`src/shared/auction-deck.ts` + `src/worker/auction-room.ts`):**
  - **Strict Name Deduplication + Marquee Opening Set:** Deduplicates by normalized player name, opens with a high-OVR **Marquee Set** spanning ATT/MID/DEF (never GK), caps GKs realistically (`max(managers + 1, ceil(managers * 1.45))`), weights **Winter Wonders** (~52% share inside `fcm-weekly-meta`), and interleaves positions so GKs are never within 4 lots, never 3+ same `posGroup` in a row, and avoids back-to-back exact roles (`LB`→`LB`).
  - **All-Position Live Demand Pruning:** Hard-purges `GK` once every manager has a GK, AND prunes any full outfield group (`DEF`/`MID`/`ATT`) whenever remaining needed-group supply covers open outfield slots, while picking exact/natural role fits from the front window (`~6` cards).
  - **Zero Mid-Auction Repeats (Accelerated Round):** Unsold cards are NEVER spliced back into the active deck. They move once into `unsoldPool` (`-25%`) and return ONLY at the end of the Main Round in a dedicated **⚡ Accelerated Round** (filtered to still-needed positions; dropped permanently if unsold a second time). `[CHANGED: 2027-01-01]`
- **Smart AI Bot Managers (`0–3`):** Evaluates `evaluateSlotFit` multipliers (`exact` 1.15×, `natural` 1.06×, `secondary` 0.85×, `out_of_pos` 0.50×), marks passed lots cleanly, and accelerates lot closing (`1.8s`) when nobody wants/can afford a lot. `[CHANGED: 2027-01-01]`
- **Compact Non-Tech Lobby UI (`src/client/lobby.tsx`) & Waiting-Lobby Bot Toggle (`src/client/room.tsx`):** 3 one-click **Rule Style** presets (`Classic Draft`, `Chaos Arena`, `Pure Skill`) that never touch bot count; a separate, always-visible **Opponents (AI Bots)** selector defaulting to **`Friends Only (0 AI Bots)`** (`0` / `+1` / `+2` / `+3` AI bots) so friends-only hosts never launch with surprise bots; 4 simple default fields (Name, Mode, Pool + inline Custom CSV/JSON option, Formation); plain-English summary bar; collapsible `Customize Rules (Optional)` drawer (4 numeric inputs in a clean 4-col / 2×2 grid); interactive `!` guide popovers; and a live Host `AI Bots` pill bar inside the `/room/:code` waiting lobby (disabling `Start Live Auction →` when fewer than 2 managers are present). `[CHANGED: 2027-01-01]`
- **Self-Hosted Edge WebP Portraits (`public/portraits/*.webp`):** All **133 unique players** (latest FC 27 cutouts from Futbin CDN + visually verified Wikipedia portraits for classic/mismatched Icons) stored locally as 180×180 WebP (`~0.72 MB` total, `immutable` cached) so cards and Icons load instantaneously with zero hotlink/CSP failures. `[CHANGED: 2027-01-01]`
- **Toggleable Chaos Events:** Transfer Bans, `-15%` Budget Cuts, Sponsor Cash hikes, Luxury Tax Audits, `2×` Double Value Lots, and Flash Blitz payouts — configurable frequency (`low` / `medium` / `high`) and individual ON/OFF switches.
- **Mystery Position Cards:** Hide player identity/OVR behind a Mystery Shield (position only) until gavel drop or steal hijack.
- **Smart AI Bot Managers (`0–3`):** Lets solo players run full auctions immediately.
- **Formations & Squad Pitch Board:** `4-3-3`, `4-4-2`, `4-2-3-1`, `3-5-2` with live reserve floor & max safe bid guardrails.
- **Deal / Overpay Gauge:** Compares live bid against estimated value (`Bargain Steal`, `Great Value`, `Overpay`, `Huge Overpay`).
- **Auto Tournament Simulation:** Instant round-robin league table with Champion banner, Best Bargain, Biggest Overpay, match results, and copyable summary.
- **OBS Clean Mode (`?obs=1`):** One-click `16:9` broadcast layout with subtle watermark (removable in Creator Pro), channel tag input, and Web Audio sound cues (`src/client/audio.ts`).
- **Fast SSR Room Joining:** `GET /room/:code` fetches room state server-side and embeds `#initial-room-data` (or returns instant `404` for invalid rooms), adds `<link rel="modulepreload">`, hands off newly created rooms via `sessionStorage`, connects WebSocket immediately without a serial `/state` waterfall, reconnects in `650ms`, and uses `broadcastState(excludeWs)` to prevent duplicate join echoes. Measured live: HTML `~219ms`, WS open `~242ms`, authenticated `welcome` `~467ms`.

### C. Routes & API Inventory

**SSR HTML & SEO Routes:**
- `/` — Landing page with hero fanned FC cards, feature overview, FAQs, and `WebSite` + `Organization` JSON-LD
- `/fc-mobile` — FC Mobile Season 27 lobby & room creator
- `/fc-27` — EA FC 27 lobby & room creator (official shields, UCL Live, Icons)
- `/room/:code` — Live multiplayer auction arena (mobile tabs: `Stage`, `My Pitch`, `Rivals`; desktop 3-column; `?obs=1` mode)
- `/blog` — Strategy Guides index (5 published SEO articles):
  1. `/blog/how-to-host-fc-mobile-player-auction`
  2. `/blog/fc-27-live-auction-rules-guide`
  3. `/blog/fc-mobile-thursday-reset-weekly-cards`
  4. `/blog/football-auction-budget-and-steal-strategy`
  5. `/blog/obs-overlay-guide-for-fc-creators`
- `/pro` — Pricing & Paddle Billing v2 checkout page (Community `$0`, Creator Pro `$9/mo`, Custom Event Setup `$49`)
- `/pro/success` — Post-checkout confirmation page
- `/terms`, `/privacy`, `/refund` — Paddle-compliant legal pages
- `/sitemap.xml` (10 core SEO URLs; legal pages remain live & footer-linked), `/robots.txt`, `/llms.txt`, `/a8f4c2e91b7d406e8c3a5f29d1e07b42.txt` (IndexNow verification key) `[CHANGED: 2027-01-01]`

**JSON & WebSocket API Routes:**
- `GET /api/health` — Service health check
- `GET /api/pools` & `GET /api/pools/:mode` — Public pool metadata & player lists
- `POST /api/pools/validate` — Custom CSV/JSON validation
- `POST /api/rooms` — Create Durable Object room (with collision retry)
- `GET /api/rooms/:code/state` — Room snapshot JSON (`no-store`)
- `GET /api/rooms/:code/ws` — Real-time WebSocket upgrade
- `POST /api/webhooks/gumroad` — Gumroad Ping webhook receiver (validates `seller_id`, reconciles authoritatively against Gumroad License API v2, updates `LicenseStore`) `[CHANGED: 2027-01-01]`
- `POST /api/webhooks/paddle` — Legacy signed Paddle Billing v2 webhook receiver (kept intact behind `PADDLE_WEBHOOK_SECRET`) `[CHANGED: 2027-01-01]`
- `POST /api/pro/activate` — Activates a license key into an `HttpOnly; Secure; SameSite=Lax` device-limited session (max 3 devices, SHA-256 hashed in SQLite) `[CHANGED: 2027-01-01]`
- `GET /api/pro/session` — Reads current `HttpOnly` Pro session cookie or read-only `?obsToken=obs_...` OBS Browser Source token `[CHANGED: 2027-01-01]`
- `POST /api/pro/rotate-obs` — Rotates the revocable OBS Browser Source token (invalidating leaked old links immediately) `[CHANGED: 2027-01-01]`
- `POST /api/pro/logout` — Revokes the current device session and clears the session cookie `[CHANGED: 2027-01-01]`
- `GET /api/pro/claim` — Claim Creator Pro license key (`OFC-XXXX-XXXX-XXXX`) by Paddle `txn_...` ID `[CHANGED: 2027-01-01]`
- `POST /api/pro/verify` — Backwards-compatible rate-limited key verification (15-min cached Gumroad API v2 check) `[CHANGED: 2027-01-01]`
- `POST /api/pro/preferences` — Save custom OBS channel name and accent color (uses `HttpOnly` session cookie) `[CHANGED: 2027-01-01]`

### D. Repository File Trees

**Main App (`<repo-root>`):**
```text
.github/workflows/
  deploy.yml                  # CI/CD: build:client -> typecheck -> sync:pools -> test -> deploy
  weekly-data-sync.yml        # Thu 01:30 UTC (06:30 AM PKT) cron sync
public/
  _headers                    # Asset cache policies (immutable chunks, SWR assets)
  a8f4c2e91b7d406e8c3a5f29d1e07b42.txt
  apple-touch-icon.png
  favicon.ico                 # Multi-res ICO (16/32/48) [CHANGED: 2027-01-01]
  favicon-48.png
  favicon-96.png              # [CHANGED: 2027-01-01]
  favicon-192.png             # [CHANGED: 2027-01-01]
  favicon.svg
  icon-512.png                # 512×512 Organization logo / PWA [CHANGED: 2027-01-01]
  site.webmanifest            # Web app manifest [CHANGED: 2027-01-01]
  og-card.png (1200×630) & og-card.svg
  assets/ (Vite output: lobby.js, room.js, styles.css, chunks/formations-*.js)
scripts/
  build-hero-assets.py        # Builds compact inline WebP data URIs for hero cards [CHANGED: 2027-01-01]
  fetch-ea-cards.mjs          # Pulls real EA FC ratings, shields, cutouts, crests, flags
  fetch-portraits.mjs         # Wikimedia 330px Icon portraits helper
  import-csv.mjs              # Local CSV pool import utility
  inline-css.mjs              # Inlines public/assets/styles.css into src/worker/inline-styles.ts
  sources.json                # Permitted open JSON feed registry
  sync-pools.mjs              # Validates schemas & syncs enabled feeds
src/
  client/
    audio.ts                  # Web Audio auction SFX (bid, sold, steal, chaos, tick)
    lobby.tsx                 # Room creator / join / custom CSV importer + fetchWithRetry
    room.tsx                  # Live room UI + WS reconnect/retry banner + mobile tabs
    styles.css                # Dark broadcast UI, FC shield geometry, WCAG AA/AAA contrast, a11y
    components/
      PitchBoard.tsx          # Tactical formation pitch board
      PlayerCard.tsx          # FC shield & Mystery card renderer
  data/
    fc-mobile-pools.ts
    fc27-pools.ts
    pools.ts
    json/fc-mobile.json       # 128 cards
    json/fc27.json            # 128 cards
  shared/
    config.ts                 # Chaos defaults, presets, CSV/JSON parser
    formations.ts             # Formations, reserve/max-bid math, deal labels
    license.ts                # Shared Creator Pro key helpers & Paddle event parser [CHANGED: 2027-01-01]
    types.ts                  # Shared TypeScript interfaces
  worker/
    auction-room.ts           # SQLite Durable Object game engine
    blog-data.ts              # 5 SEO blog articles
    hero-assets.ts            # Inline RGBA WebP URIs for instant hero card paint [CHANGED: 2027-01-01]
    index.ts                  # Hono router, 301 redirects, Alt-Svc clear, Cache-Control, APIs
    inline-styles.ts          # Auto-generated full CSS bundle for zero unstyled HTML loads
    license-store.ts          # SQLite Durable Object storing Paddle-issued Creator Pro licenses & branding [CHANGED: 2027-01-01]
    paddle-webhook.ts         # Paddle Billing v2 HMAC signature verifier
    pages.ts                  # All SSR HTML page templates
    seo-layout.ts             # HTML shell, meta/OG/JSON-LD, inline CSS, non-blocking fonts, skip-link
tests/
  auction-logic.test.ts       # 19 passing unit tests (Vitest)
AGENTS.md                     # Always-on rule to read & update this guide on every change [CHANGED: 2027-01-01]
OUTBIDFC_COMPLETE_GUIDE.md    # Living master documentation (this file) [CHANGED: 2027-01-01]
wrangler.jsonc                # Worker bindings, observability, public env vars
package.json
vite.config.ts
```

**Remotion Promo Studio (`<promo-studio-dir>`):**
```text
generate_audio.py             # Synthesizes 128 BPM stereo sports-promo BGM + 8 broadcast SFX
mix_final_audio.py            # Pre-mixes ducked BGM + Puck VO + SFX into master WAVs
public/
  screens/                    # 15 scrollbar-free 2× Lanczos upscaled live screenshots
  sfx/                        # 8 broadcast SFX WAVs (impact, whoosh, riser, tick, bid, gavel, steal, pop)
  voice-9x16.wav & voice-16x9.wav   # Google AI Studio gemini-3.8-flash-tts "Puck" voiceovers
  bgm-9x16-master.wav & bgm-16x9-master.wav
  master-9x16.wav & master-16x9.wav
src/
  Root.tsx                    # Loads Outfit, Plus Jakarta Sans, Barlow Condensed + 2 compositions
  Shorts9x16.tsx              # 1080×1920, 30fps, 1806f (60.20s)
  Promo16x9.tsx               # 1920×1080, 30fps, 2688f (89.60s)
  components/
    BrandElements.tsx         # BrandLogoRow, EyebrowTag, SlamHeadline, MarkerWord, SubCopy, FeatureBadge, CtaButton
    BroadcastGraphics.tsx     # ShockwaveBurst, FlashCut, StealTimerWidget, AnimatedBidCounter, FloatingStatChip
    Infographics.tsx          # 8 animated SVG/flexbox broadcast infographics
    LaptopMockup.tsx          # Exact-ratio MacBook Pro anodized frame (2022×1152 screen)
    PhoneMockup.tsx           # Exact-ratio Titanium iPhone frame w/ side buttons (910×2048 screen)
    StadiumBackdrop.tsx       # Beat-reactive night stadium + full-bleed SVG pitch blueprint & radar sweep
remotion.config.ts            # Lossless PNG intermediate frame format
```

---

## 4. Infrastructure, Domain, Cloudflare, SEO & Mobile Reliability

### Domain & DNS
- **Domain:** `outbidfc.app` acquired free for 1 year on **Name.com** via the **GitHub Student Developer Pack**.
- **Auto-renewal / subscription:** Cancelled so there is no surprise charge at year end.
- **DNS Delegated to Cloudflare:** `rocky.ns.cloudflare.com`, `meera.ns.cloudflare.com`.
- **Records Active:** Proxied `A`/`AAAA` (`104.21.79.24`, `172.67.168.182`) for apex and `www`, Cloudflare Email Routing (`3 MX` + `2 TXT` locked), and Google verification `TXT` (`google-site-verification=VxbhZhoyExuGD4YNHJCS0CZoc-f5nbDoCr4La8FyGGk`).

### Cloudflare Network & TLS Hardening (Fixed Mobile Connection Errors)
Diagnosed intermittent mobile `"connection error"` drops caused by Cloudflare advertising `alpn=h3,h2` (`UDP/443` QUIC drops on Pakistani mobile ISPs/CGNAT). Fixed in Cloudflare Dashboard (`Speed → Optimization` & `SSL/TLS → Edge Certificates`):
- **HTTP/3 (with QUIC):** `ON` → **`OFF`** (verified live DNS Type 65 returns **`alpn=h2`** only; zero `alt-svc: h3` header).
- **Encrypted ClientHello (ECH):** `ON` → **`OFF`** via Cloudflare API (`PATCH /zones/.../settings/ech`), resolving `ERR_CONNECTION_RESET` handshake drops on Pakistani ISPs while keeping **TLS 1.3 ON**. `[CHANGED: 2027-01-01]`
- **0-RTT Connection Resumption:** **`OFF`**.
- **WebSockets:** **`ON`**.
- **IPv6 Compatibility:** **`ON`** (locked by Cloudflare).
- **Always Use HTTPS:** `OFF` → **`ON`**.
- **Minimum TLS Version:** `TLS 1.0` → **`TLS 1.2`**.
- **Email Routing:** `support@outbidfc.app` → owner forwarding inbox (**Verified & Active**). `[CHANGED: 2027-01-01]`

### Mobile Reliability, Zero Unstyled Loads & Accessibility
- **Zero "Only HTML" Loads:** Compiled CSS (`49,013` bytes raw / `~10.8 KB` gzip) is inlined directly into `<style id="outbidfc-styles">` inside every SSR HTML page via `scripts/inline-css.mjs` — styles render on packet 1 with zero CSS subrequest dependency.
- **Non-Blocking Fonts:** Google Fonts use `media="print" onload="this.media='all'"` with a `<noscript>` fallback.
- **Caching Headers:**
  - HTML marketing pages: `Cache-Control: public, max-age=60, stale-while-revalidate=300`
  - Live rooms & APIs (`/room/*`, `/api/*`): `Cache-Control: no-store`
  - Static assets (`/assets/*`): `Cache-Control: public, max-age=86400, stale-while-revalidate=604800`
  - Hashed chunks (`/assets/chunks/*`): `Cache-Control: public, max-age=31536000, immutable`
  - Worker also sets `Alt-Svc: clear` (note: Cloudflare edge omits `alt-svc` automatically now that HTTP/3 is OFF).
- **Resilience:** `fetchWithRetry` (2 retries on network/5xx) in `lobby.tsx`; `online` and `visibilitychange` instant WebSocket reconnect + `"Reconnecting to live room…"` banner with **Retry now** button in `room.tsx`.
- **Responsive & WCAG AA/AAA Accessibility:**
  - Tested zero horizontal overflow across `320×667`, `390×844`, `768×1024`, and `1280×720` on `/`, `/fc-mobile`, `/pro`, and live rooms.
  - Widened `.fc-shield` lower `clip-path` sidewalls (`72%` → `80%`) and Mystery Card stats margin so player names/stats never clip or overflow.
  - Aligned `/pro` pricing cards to exact pixel baselines (`48px` CTAs, `11px` bullet gaps, centered Paddle trust strip).
  - High-contrast tokens (`--text-muted: #b4c3d8`, `--text-dim: #94a3b8`, `.btn-steal` white on `#e11d48→#be123c`, underlined `#7dd3fc` prose links, `:focus-visible` cyan outlines).
  - `viewport-fit=cover`, safe-area insets (`env(safe-area-inset-*)`), `touch-action: manipulation`, `44px` coarse-pointer tap targets, `.skip-link` + single `<main id="main-content">` landmark on every page including `/room/:code`, `aria-current="page"`, and `@media (prefers-reduced-motion: reduce)`.
- **Live Verification:** `15/15` rapid `curl.exe` fetches across `/`, `/fc-mobile`, `/fc-27`, `/pro`, and `/assets/lobby.js` returned `200`; live browser checks showed zero console/network errors and active `● Live` WebSocket room connections in `~2.0s`.

### SEO & Search Indexing
- Canonical `301` redirects, `1200×630` `og-card.png`, full-bleed square icon suite (`favicon.ico` 16/32/48, `favicon-48.png`, `favicon-96.png`, `favicon-192.png`, `icon-512.png`, `apple-touch-icon.png`), `site.webmanifest`, `WebSite` (`alternateName`: `['Outbid FC', 'OutbidFC Auction', 'outbidfc.app']`) + `Organization` JSON-LD (`logo` as `512×512` `ImageObject`), homepage keywords targeting `FC auction` & `Outbid FC`, `/llms.txt`, `/robots.txt`, `/sitemap.xml` (`10` core SEO URLs). `[CHANGED: 2027-01-01]`
- **Google Search Console:** Domain property `outbidfc.app` **Verified**; `sitemap.xml` resubmitted **Jan 1, 2027** (**Success**, `10` discovered pages). URL Inspection confirmed `/`, `/fc-mobile`, `/fc-27`, `/blog`, and `/pro` are all **indexed** (`Googlebot smartphone`, HTTPS valid, exact canonicals). No manual actions or security issues. `[CHANGED: 2027-01-01]`
- **Bing Webmaster Tools:** Imported & verified `https://outbidfc.app/`; `sitemap.xml` submitted (`Processing`, 0 errors); 5 core URLs (`/`, `/fc-mobile`, `/fc-27`, `/blog`, `/pro`) submitted.
- **IndexNow:** Key hosted at `/a8f4c2e91b7d406e8c3a5f29d1e07b42.txt`; all `13` sitemap URLs submitted (`HTTP 202`).

---

## 5. Payments & Monetization (Gumroad Overlay + License API v2) `[CHANGED: 2027-01-01]`

- **Active Provider — Gumroad (`https://outbidfc.gumroad.com`):** Switched from Paddle after Paddle's domain review declined `outbidfc.app` under its strict Merchant of Record AUP (gaming companion/auction wording + custom service tier). Gumroad officially supports individual sellers in Pakistan with direct local PKR bank payouts. `[CHANGED: 2027-01-01]`
- **Public Env Config (`wrangler.jsonc`):**
  - `GUMROAD_SELLER_ID`: `"LDhg1DRira4XvbTuAZWFUQ=="`
  - `GUMROAD_PRO_URL`: `"https://outbidfc.gumroad.com/l/creator-pro"` (`$9 / month` membership, product ID `0-Kzie2uZtiZjekq0v_V-w==`)
  - `GUMROAD_SETUP_URL`: `"https://outbidfc.gumroad.com/l/custom-event-setup"` (`$49 one-time`, product ID `uCdfG0bjbiEXKsDjHFacpA==`)
  - `SUPPORT_EMAIL`: `support@outbidfc.app`
- **Webhook & License Verification:** `POST /api/webhooks/gumroad` validates `seller_id` and reconciles sales/refunds directly against `POST https://api.gumroad.com/v2/licenses/verify`. `POST /api/pro/verify` accepts both Gumroad `8-8-8-8` license keys (15-minute cached live verification) and `OFC-4-4-4` keys, persisting active status & OBS branding preferences inside `LicenseStore` SQLite Durable Object. `[CHANGED: 2027-01-01]`
- **Creator Pro Activation & Live Room Unlock:** `/pro` uses Gumroad overlay checkout (`gumroad.com/js/gumroad.js` + `?wanted=true`); `/pro/success` activates/verifies license keys; `/room/:code` includes a **Brand** modal to remove the OBS watermark, save custom channel name + accent color, and copy `?obs=1&pro=<key>` URLs. `[CHANGED: 2027-01-01]`
- **Compliance Pages:** `/pro`, `/pro/success`, `/terms`, `/privacy`, `/refund` updated to name **Gumroad** as Merchant of Record. `[CHANGED: 2027-01-01]`

---

## 6. Promotional Videos (`outbidfc-promos`)

Produced in Remotion 4 using real scrollbar-free `2×` screenshots of the live site (including the fixed `/pro` page), Google AI Studio `gemini-3.8-flash-tts` **`Puck`** voiceovers, a custom **128 BPM** sidechain-ducked electronic sports soundtrack, and 8 synthesized broadcast SFX pre-mixed into single mastered stereo WAV tracks.

### Final Rendered Artifacts
| Deliverable | Path | Specs |
|---|---|---|
| **9:16 Vertical Promo** | `<artifacts-dir>/outbidfc-promo-9x16.mp4` | `1080×1920`, `30fps`, `60.20s`, `20.43 MB`, H.264 + AAC `48 kHz` stereo, `-15.3 dB` mean / `-0.7 dB` peak |
| **16:9 Widescreen Trailer** | `<artifacts-dir>/outbidfc-promo-16x9.mp4` | `1920×1080`, `30fps`, `89.60s`, `28.26 MB`, H.264 + AAC `48 kHz` stereo, `-15.7 dB` mean / `-0.7 dB` peak |
| **Walkthrough Gallery** | `<artifacts-dir>/outbidfc_promo_walkthrough.md` | 9 desktop + 6 mobile live walkthrough frames |

### Key Video Polish Completed (Final v3)
- Removed persistent header (`OUTBIDFC | LIVE ARENA`) and bottom ticker/progress bar as requested.
- Removed floating URL pill above laptop lid and switched Remotion intermediates to lossless PNG.
- Built pixel-locked Titanium iPhone (`910×2048`) and MacBook Pro (`2022×1152`) mockups with zero cropping or scrollbars.
- Replaced invisible CSS perspective grid with a full-bleed SVG tactical pitch blueprint + rotating radar sweep + pulsing 4-3-3 dots.
- Fixed optical vertical/horizontal text centering inside every badge, chip, button, and SVG countdown ring (`textAnchor="middle" dominantBaseline="central"`).
- Added 8 animated SVG/flexbox broadcast infographics (`SpreadsheetCrashGraphic`, `DualModeCompareCard`, `SpeedSetupFlow`, `PlayerStatBarsCard`, `ChaosEventGrid`, `SyncPulseBridge`, `LeagueStandingsCard`, `FinaleMetricStrip`).

---

## 7. Complete Git Commit History

| SHA | Date | Summary |
|---|---|---|
| `41b7832` | 2027-01-01 | `fix(csp)`: allow Gumroad overlay fonts and Cloudflare Insights beacon `[CHANGED: 2027-01-01]` |
| `39eee8a` | 2027-01-01 | `security,seo`: harden Pro key sessions (`HttpOnly`, 3-device limit, revocable `?obsToken=`, CSP/HSTS, rate limits, WS guards, authoritative Gumroad webhook), disable Cloudflare ECH via API, and tighten SEO `<title>` + `Organization.sameAs` `[CHANGED: 2027-01-01]` |
| `0a6cff1` | 2027-01-01 | `docs`: mark Gumroad payouts connected and live checkout products published `[CHANGED: 2027-01-01]` |
| `89e70e6` | 2027-01-01 | `feat(payments)`: switch live checkout & Merchant of Record disclosures to Gumroad (`outbidfc.gumroad.com`), add Ping webhook & live License API v2 verification `[CHANGED: 2027-01-01]` |
| `d1186d0` | 2027-01-01 | `feat(payments)`: add SQLite `LicenseStore` DO, Paddle event lifecycle handling, `/pro/success` key claiming, and live OBS branding unlock `[CHANGED: 2027-01-01]` |
| `ab21dc9` | 2027-01-01 | `fix(hero)`: refine desktop card-spread resting/hover bounds so hovered cards clear headline & viewport edge strictly `[CHANGED: 2027-01-01]` |
| `c7c2b7f` | 2027-01-01 | `fix(hero)`: tighten card-spread bounds to prevent overlap and `320px` overflow `[CHANGED: 2027-01-01]` |
| `5ed7726` | 2027-01-01 | `feat(hero)`: inline hero card WebP assets for unified instant paint and add card-spread hover animation `[CHANGED: 2027-01-01]` |
| `eb04705` | 2027-01-01 | `seo`: target `FC auction` and `Outbid FC` keywords, expand `WebSite.alternateName`, focus sitemap on 10 core pages `[CHANGED: 2027-01-01]` |
| `6cc9263` | 2027-01-01 | `fix(seo)`: add multi-size `favicon.ico`, `96/192/512` PNG icons, `site.webmanifest`, and `ImageObject` logo schema `[CHANGED: 2027-01-01]` |
| `6374325` | 2027-01-01 | `chore`: sync generated `src/worker/inline-styles.ts` (post-`91c4dea` CSS bundle) and update living guide `[CHANGED: 2027-01-01]` |
| `39c2fe7` | 2027-01-01 | `docs`: add living `OUTBIDFC_COMPLETE_GUIDE.md` and `AGENTS.md` update rules `[CHANGED: 2027-01-01]` |
| `91c4dea` | 2027-01-01 | Add `main-content` skip-link landmark to live room arena |
| `c5d7b48` | 2027-01-01 | Inline CSS for zero unstyled loads, clear `Alt-Svc` QUIC cache, add mobile retries & a11y |
| `bd33582` | 2026-12-31 | Align `/pro` pricing cards, buttons, lists, typography, and trust strip |
| `54f9449` | 2026-12-31 | Fix card text overflow with wider shield geometry and speed up room joining via SSR hydration |
| `a6d080a` | 2026-12-31 | SEO overhaul: 301 canonical redirects, PNG `og:card` & favicons, `WebSite`/`Org` schema, `llms.txt`, IndexNow |
| `569728b` | 2026-12-31 | Keep Mystery Card 6-col stats above bottom shield bevel on all screens |
| `9ebc860` | 2026-12-31 | Improve WCAG AA/AAA color contrast across texts, buttons, links, inputs, and cards |
| `ef9b850` | 2026-12-31 | Fix responsive layout, hero card scaling, nav, pricing, lobby, and room alignment across all screen sizes |
| `b12754c` | 2026-12-31 | Use real EA FC ratings/cards/assets, remove Updated dates, scrub internal details |
| `5fa04c0` | 2026-12-31 | `feat(payments)`: integrate Paddle Billing v2 live checkout, webhook verifier & legal pages |
| `87352f0` | 2026-12-31 | `fix`: deep audit — engine bugs, Room Not Found/404, guards, match results, 100% portraits |
| `c8fd955` | 2026-12-31 | `feat(ui)`: full responsive mobile, tablet, and desktop overhaul |
| `5fa3e7b` | 2026-12-31 | `fix(cards)`: use valid 330px Wikimedia portrait URLs and SSR image fallback |
| `950dff6` | 2026-12-31 | `feat`: commercial polish — FC shield cards with real portraits, modern fonts, clean brand |
| `f685371` | 2026-12-31 | `fix(ci)`: remove invalid secrets reference in step `if` condition |
| `ad0369c` | 2026-12-31 | `chore(payments)`: update Pakistan payment options to Paddle & Safepay |
| `6ccea7b` | 2026-12-31 | `fix`: sync countdown with `serverTime`, isolate mobile room tabs, and scope watermark to OBS mode |
| `a658705` | 2026-12-31 | `feat`: OutbidFC MVP — dual-route FC Mobile & FC 27 live auction platform |

---

## 8. What We DIDN'T Do Yet / Pending Items & Known Limitations

| Area | Status | What's Left / Limitation |
|---|---|---|
| **Gumroad Payouts & Live Checkout** | **Live & Active** `[CHANGED: 2027-01-01]` | Local Pakistan bank payout & ID details connected (`Set up payouts` complete). Both Gumroad products (`OutbidFC Creator Pro` `$9/mo` and `OutbidFC Custom Event Setup` `$49`) are **`Published`** and live on `/pro`. Optionally migrate later to Polar.sh (`~5% + $0.50`) for lower fees once revenue grows. `[CHANGED: 2027-01-01]` |
| **Paddle (Legacy / Declined)** | Declined on AUP review | Paddle rejected `outbidfc.app` domain review; appeal form optional. Replaced with Gumroad on `/pro` and legal pages while keeping `/api/webhooks/paddle` intact. `[CHANGED: 2027-01-01]` |
| **Creator Pro Entitlement Backend** | Built & live `[CHANGED: 2027-01-01]` | `LicenseStore` SQLite Durable Object now handles webhook key issuance, subscription lifecycle status updates, `/api/pro/claim`, `/api/pro/verify`, `/api/pro/preferences`, and watermark-free OBS branding inside `/room/:code`. `[CHANGED: 2027-01-01]` |
| **Cloudflare ECH Toggle** | **Disabled via API** `[CHANGED: 2027-01-01]` | Although the Free plan hides the dashboard toggle, `PATCH /zones/{zone}/settings/ech` (`{"value":"off"}`) succeeded cleanly while keeping **TLS 1.3 ON** and **HTTP/3 OFF**. `[CHANGED: 2027-01-01]` |
| **GSC Individual "Request Indexing" & Brand Ranking** | All 5 core URLs indexed; recrawl of `/` pending `[CHANGED: 2027-01-01]` | GSC confirmed `/`, `/fc-mobile`, `/fc-27`, `/blog`, and `/pro` are **already indexed** (`Googlebot smartphone`, Jan 1, 2027) and `https://outbidfc.app/sitemap.xml` was resubmitted (`Success`, `10` discovered pages). However, `/` was last crawled at `10:06:01 AM` (old `<title>` before `74dbbae`), and automated `Request Indexing` hit *"Oops! Something went wrong"* (invisible reCAPTCHA). Click **Dismiss → Request indexing** manually in GSC for `/`, and build external links/mentions (YouTube/Shorts/TikTok, GitHub bio, Gumroad, Discord/Reddit) to win `"outbidfc"` / `"outbid fc"` brand rankings. `[CHANGED: 2027-01-01]` |
| **Automated Weekly EA Card Refresh** | **Wired & Active** `[CHANGED: 2027-01-01]` | `.github/workflows/weekly-data-sync.yml` runs every Thursday `01:30 UTC` (`06:30 AM PKT`): runs `npm run fetch:ea-cards` (EA ratings + `sync-portraits.mjs` WebP cutouts), rebuilds `hero-assets.ts`, validates pools, builds client, typechecks, runs all 27 tests, commits changed JSON/portraits, and auto-deploys via Cloudflare Wrangler. `[CHANGED: 2027-01-01]` |
| **Analytics & Error Tracking** | Not installed | No Cloudflare Web Analytics / GA4 / Sentry added yet. Cloudflare Workers Observability (logs & traces at `100%` sampling) **is** enabled in `wrangler.jsonc`. |
| **Domain Renewal Reminder** | Free for 1 year | Name.com `.app` free year via GitHub Student Pack has auto-renewal cancelled — remember to renew or migrate before expiration in ~12 months if keeping the domain. |
| **Promo Video Uploading** | Ready to post | Both final MP4s are rendered and verified; uploading to YouTube Shorts, Instagram Reels, TikTok, and YouTube is left to the user. |
| **Public Living Doc** | Tracked on GitHub | `OUTBIDFC_COMPLETE_GUIDE.md` is now sanitized and committed to `main` alongside `AGENTS.md` so future edits read and update it automatically. `[CHANGED: 2027-01-01]` |

---

## 9. Quick Operational Runbook (PowerShell)

### Main Web App (`<repo-root>`)
```powershell
Set-Location '<repo-root>'

# Build client bundles + regenerate src/worker/inline-styles.ts
npm run build:client

# Typecheck, run 19 unit tests, and validate Worker bundle
npm run typecheck; npm test; npx wrangler deploy --dry-run

# Local dev server
npm run dev

# Refresh real EA FC card ratings & assets manually
npm run fetch:ea-cards; npm run sync:pools

# Set Paddle webhook secret once webhook is created in Paddle Dashboard
npx wrangler secret put PADDLE_WEBHOOK_SECRET

# Push to main to auto-deploy via GitHub Actions
git push origin main
```

### Check GitHub Actions & Live Health
```powershell
gh run list -L 5
curl.exe -sS https://outbidfc.app/api/health
```

### Re-Render Promo Videos (`<promo-studio-dir>`)
```powershell
Set-Location '<promo-studio-dir>'

# Rebuild 128 BPM music + SFX and pre-mix mastered audio (only if changing audio)
python generate_audio.py
python mix_final_audio.py

# Render final MP4s
npx remotion render OutbidFC-Shorts-9x16 '<artifacts-dir>/outbidfc-promo-9x16.mp4' --codec=h264 --crf=18 --concurrency=6
npx remotion render OutbidFC-Promo-16x9 '<artifacts-dir>/outbidfc-promo-16x9.mp4' --codec=h264 --crf=18 --concurrency=6
```

---

## 10. Living Change Log

> **How to mark updates:** Place an inline **`[CHANGED: YYYY-MM-DD]`** marker on each modified line/entry in sections above and append a dated bullet below.

- **[CHANGED: 2027-01-02]** Linked official Instagram account (`https://www.instagram.com/outbidfc/`) in homepage `Organization.sameAs` JSON-LD (`pages.ts`) and in the global footer (`seo-layout.ts`).
- **[CHANGED: 2027-01-02]** Surfaced `support@outbidfc.app` visibly across the entire site: added a clickable `Support & Creator Collabs: support@outbidfc.app` line inside the global footer (`seo-layout.ts`, `.footer-contact` in `styles.css`), wired `SUPPORT_EMAIL` consistently through every SSR route (`index.ts` → `pages.ts`), added `Organization.email` + a creator-collab/support FAQ on `/`, added a creator/billing contact line on `/pro`, added a help line on `404` and inside the live room Creator Pro modal (`room.tsx`), and added a `Support & Creator Collabs` section in `README.md`.
- **[CHANGED: 2027-01-01]** Decoupled **AI Bots** from **Rule Style** presets so friends-only hosts never launch with surprise bots: renamed Rule Style presets to `Classic Draft`, `Chaos Arena`, and `Pure Skill` (never modifying `botCount`), defaulted `botCount` to `0` (`Friends Only`), added a dedicated always-visible **`2. Opponents (AI Bots)`** pill selector (`Friends Only (0)`, `+1`, `+2`, `+3`) on `/fc-mobile` and `/fc-27` (`lobby.tsx`), removed the duplicate AI Bots select from `Customize Rules` (clean 4-col / 2×2 numeric grid in `styles.css`), and added a live Host `AI Bots` toggle strip inside the `/room/:code` waiting lobby with disabled-start guard when fewer than 2 managers are in the room (`room.tsx`).
- **[CHANGED: 2027-01-01]** Hardened Google Favicon, Site Name & `"Outbid FC"` brand signals: upgraded `<link rel="icon">` / `apple-touch-icon` / `manifest` tags to absolute canonical URLs with explicit `type="image/x-icon"` and added `application-name` / `apple-mobile-web-app-title` meta tags (`seo-layout.ts`); aligned homepage `<h1>` directly with `OutbidFC`; added explicit `User-agent: Googlebot-Image` `Allow: /` rule in `robots.txt`; reinforced `OutbidFC (Outbid FC)` in the global footer across all pages.
- **[CHANGED: 2027-01-01]** Replaced Salah with **Pelé Prime Icon** (`124 ST`, inline `public/portraits/pele.webp` + Brazil flag) in the homepage hero fan (`scripts/build-hero-assets.py` → `src/worker/hero-assets.ts`), added a crisp `20×20` metallic gold Icon Shield-Star SVG crest (`.fc-badge-icon-crest`) across both SSR hero cards (`pages.ts`) and live room Icon cards (`PlayerCard.tsx`), and elevated `.fc-shield-icon` pearl-champagne metallic rim + warm champagne-gold hero hover glow.
- **[CHANGED: 2027-01-01]** Unified **"World's First"** positioning across both **FC Mobile & EA FC 27** (`/`, `/fc-mobile`, `/fc-27`, `/pro`, `/llms.txt`, `README.md` — noting generic football transfer auctions exist while no other free live multiplayer real-time auction arena exists for either FC Mobile or EA FC 27). Extracted pure **`src/shared/auction-deck.ts`** implementing authentic sports auction flow: **Marquee Opening Set**, **all-position live demand pruning** (`GK`, `DEF`, `MID`, `ATT` + role-affinity window), anti-streak interleaving (no back-to-back exact roles / no GK within 4 lots / no 3x group streaks), and a **real Accelerated Round** (`unsoldPool` → zero mid-auction repeats, `⚡ Accelerated` pill in live room top bar, updated `!` tooltip in `lobby.tsx`). Added 4 unit tests (**31/31 passing**).
- **[CHANGED: 2027-01-01]** Live QA polish fixes after production verification of `de18a9d`: fixed `InfoTip` (`!`) guide popover click-vs-hover toggle bug (`pinned` + `hovered` separated so clicking reliably pins open on desktop and mobile); tightened `buildDeck` initial sizing to avoid exceeding `totalLots` before re-queues; feathered all opaque Wikimedia legend portrait fallbacks (`public/portraits/*.webp`) into seamless transparent busts matching official cutouts (and baked the same feathering into `scripts/sync-portraits.mjs`).
- **[CHANGED: 2027-01-01]** Major gameplay logic, data, portrait, UX & positioning overhaul:
  - Fixed formation placement with exact maximum-weight bipartite matching (`optimizeSquadPlacement` bitmask DP in `src/shared/formations.ts`) + `evaluateSlotFit` live fit badges + tap-to-swap outfield slots (`swapSlots` WS message + slot labels/OOP ring/legend in `PitchBoard.tsx`).
  - Upgraded `src/worker/auction-room.ts` with name deduplication, realistic GK caps, Winter Wonders weighting, anti-streak interleaving, hard GK purge once all managers have a GK, dynamic affordable opening bids, smart unsold re-queue (6–10 lots later only if needed), live `totalDeck` accuracy, and smarter AI bots that fast-close unwanted lots.
  - Seeded **Winter Wonders & S27 Meta** (`23` Winter Wonders cards incl. Petr Čech, Hamšík, Touré, Bale, Bergkamp, Petit, Pepe, Vardy, Pedri, Pulisic, Gyökeres, de Jong, Musiala, Palmer, Reece James, João Pedro, Alaba, Kulusevski, Theo Hernández, Škriniar, Lunin, Højbjerg, Witsel) + frosty `.fc-shield-winter` theme; removed stale FC25 `shieldUrl` PNGs on `fc27-world-cup`.
  - Built `scripts/sync-portraits.mjs` to host all **133 unique players** locally in `public/portraits/*.webp` (`0.72 MB`, `immutable` cache) using latest FC 27 cutouts; visually inspected Icon contact sheet and replaced 7 mismatched Futbin IDs (`Buffon`, `Schmeichel`, `Cannavaro`, `Ferdinand`, `Ashley Cole`, `Patrick Vieira`, `van der Sar`) with verified Wikipedia portraits; added `https://thumb.wikimedia.org` to CSP `img-src`; rebuilt `hero-assets.ts` (`74 KB` → `32.9 KB`).
  - Wired `.github/workflows/weekly-data-sync.yml` end-to-end (fetch EA ratings + sync WebP portraits + rebuild hero assets + validate + build + test + commit + auto-deploy).
  - Redesigned `src/client/lobby.tsx` into a compact, non-tech friendly creator flow (3 one-click play styles, 4 default fields, plain-English summary bar, collapsible `Customize Rules` drawer, and interactive `!` guide popovers on every option).
  - Added truthful **"World's First Free FC Mobile Live Auction Arena"** positioning across `/`, `/fc-mobile`, `/pro`, `/llms.txt`, and `README.md`.
- **[CHANGED: 2027-01-01]** Google Search Console verification via browser: confirmed all 5 core URLs (`/`, `/fc-mobile`, `/fc-27`, `/blog`, `/pro`) are **already indexed** (`Googlebot smartphone`, HTTPS valid, canonicals matched, no manual actions/security issues, 2 valid Breadcrumbs). Resubmitted `https://outbidfc.app/sitemap.xml` (`Success`, last read `Jan 1, 2027`, `10` discovered pages, down from `13`). Noted `/` was last crawled at `10:06:01 AM` with the old `<title>`, and automated `Request Indexing` hit GSC's invisible reCAPTCHA error dialog — user can click **Dismiss → Request indexing** manually once to speed up recrawl.
- **[CHANGED: 2027-01-01]** SEO brand-ranking audit & fixes for `"OutbidFC"` / `"Outbid FC"`: verified live `200 OK` for Googlebot and all 10 sitemap URLs + icons/manifest; fixed dynamic daily `<lastmod>` in `sitemap.xml` to use accurate static/post `updatedAt` dates; updated homepage `<title>` to `OutbidFC (Outbid FC) — FC Mobile & FC 27 Auction Game` (53 chars); added `Outbid FC` to first FAQ answer & `/llms.txt` and enriched `Organization`/`WebApplication` JSON-LD (`alternateName`, `description`, `contactPoint`); linked `https://outbidfc.app` and routes in `README.md` (and removed stale Paddle/Safepay notes); set GitHub repo `homepageUrl` to `https://outbidfc.app` and added discoverability topics.
- **[CHANGED: 2027-01-01]** Disabled Cloudflare **ECH** (`ech: "off"`) via API to fix intermittent `ERR_CONNECTION_RESET` browser drops while keeping TLS 1.3 ON. Hardened full-site & Pro key security: stopped trusting unsigned Gumroad Ping revocation fields, moved off `localStorage` master keys to SHA-256 hashed `HttpOnly; Secure; SameSite=Lax` sessions (max 3 active devices with reset), replaced `?pro=<KEY>` with revocable `?obsToken=obs_...` + 1-click rotation, added SQLite IP rate limiting, same-origin CSRF checks, WebSocket origin/40-socket/8 KB/25-msg flood guards, and strict HSTS/CSP/XFO/Referrer/Permissions security headers. Tightened `<title>` tags under 55 chars with `| OutbidFC`, added `Organization.sameAs`, and fixed `/pro` snippet check spacing.
- **[CHANGED: 2027-01-01]** Confirmed Gumroad payout setup completed (`Set up payouts` done) and published both Gumroad products live (`https://outbidfc.gumroad.com/l/creator-pro` `$9/mo` and `https://outbidfc.gumroad.com/l/custom-event-setup` `$49`). Live checkout on **https://outbidfc.app/pro** is now ready to accept real payments.
- **[CHANGED: 2027-01-01]** Switched live checkout & Merchant of Record disclosures to **Gumroad** (`https://outbidfc.gumroad.com/l/creator-pro` & `/custom-event-setup`) after Paddle declined `outbidfc.app` under its AUP. Added `POST /api/webhooks/gumroad` Ping reconciliation, live `api.gumroad.com/v2/licenses/verify` checks in `POST /api/pro/verify` (15-min cache in `LicenseStore`), Gumroad `8-8-8-8` key support across `/pro/success` and `/room/:code` **Brand** modal, and fixed `/pro/success` subtitle centering.
- **[CHANGED: 2027-01-01]** Wired end-to-end Paddle Billing v2 entitlement backend (`LicenseStore` SQLite Durable Object v2 migration), idempotent webhook lifecycle handling (`transaction.completed` + subscription events), `/api/pro/claim`, `/api/pro/verify`, `/api/pro/preferences`, inline `/pro` checkout error feedback, interactive `/pro/success` key claim/activation page, and live **Brand** modal in `/room/:code` that removes the OBS watermark and applies custom channel name/accent color.
- **[CHANGED: 2027-01-01]** Refined desktop hero card-spread geometry (`margin: -96px`, resting `±9° / 0.81`, group hover `±20px / ±13° / 0.87`, direct pull-out `±22px / ±7° / 0.93`) so hovered cards keep a crisp dramatic hand-fan spread while strictly clearing both the `"Stage"` headline and the right viewport edge.
- **[CHANGED: 2027-01-01]** Inlined the 3 homepage hero card images (Yamal, Mbappé, Salah + flags/crests) as compact RGBA WebP data URIs (`scripts/build-hero-assets.py` → `src/worker/hero-assets.ts`) so all hero cards paint 100% unified on frame 0 with zero external pop-in; added realistic wrist-pivot card-spread hover & individual pull-out animations (plus keyboard focus support) in `styles.css`.
- **[CHANGED: 2027-01-01]** Live Google SERP audit confirmed `#1` for `fc mobile auction` (`/fc-mobile`) and `#1` for `ea fc 27 auction` (`/fc-27`). Optimized homepage `<title>`, `<meta name="description">`, hero subtitle, and `WebSite.alternateName` to target `FC auction` and `Outbid FC`; focused `sitemap.xml` on 10 core SEO URLs (removed `/terms`, `/privacy`, `/refund` from sitemap while keeping them `200 OK` and footer-linked).
- **[CHANGED: 2027-01-01]** Added full Google Search favicon suite (`public/favicon.ico` 16/32/48, full-bleed `favicon-48/96/192.png`, `icon-512.png`, updated `apple-touch-icon.png`), `public/site.webmanifest`, raster-first `<link rel="icon">` order in `seo-layout.ts`, and `512×512` `ImageObject` `Organization.logo` / `publisher.logo` JSON-LD in `pages.ts` (fixes `/favicon.ico` 404 discovered via Google Search browser audit).
- **[CHANGED: 2027-01-01]** Synced generated `src/worker/inline-styles.ts` (`49,296` bytes) so local clones stay clean and typecheck out-of-the-box; CI also regenerates it on every deploy.
- **[CHANGED: 2027-01-01]** Published `OUTBIDFC_COMPLETE_GUIDE.md` to GitHub (scrubbed personal emails, account/zone IDs, bank details, and local machine paths for public repo safety) and added `AGENTS.md` enforcing always-read + inline `[CHANGED: YYYY-MM-DD]` updates on every change.
