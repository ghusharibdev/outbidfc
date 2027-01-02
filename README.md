# OutbidFC (Outbid FC) — Live FC Mobile & EA FC 27 Player Auction Simulator

**Live site:** [https://outbidfc.app](https://outbidfc.app)

**OutbidFC** (also known as **Outbid FC**) is the **world's first free real-time multiplayer player auction platform** for **FC Mobile Season 27** and **EA FC 27**, built on **Cloudflare Workers + SQLite Durable Objects + Hono SSR + React 19 + Tailwind CSS v4**.

- **[`/fc-mobile`](https://outbidfc.app/fc-mobile)** — FC Mobile Season 27 high-OVR promo pools (108–124 OVR), Icons, Rising Stars & weekly Thursday drops.
- **[`/fc-27`](https://outbidfc.app/fc-27)** — EA FC 27 World Cup, UCL & Icons pools with one-click **Chaos Arena Preset**.
- **[`/blog`](https://outbidfc.app/blog)** — Strategy guides, reset schedules, and creator OBS tutorials.
- **[`/pro`](https://outbidfc.app/pro)** — Hybrid Creator Pro & League branding page (`$0` community free forever, paid watermark-free OBS branding via [Gumroad](https://outbidfc.gumroad.com/l/creator-pro)).

> Unofficial fan-made project. Not affiliated with, endorsed by, or sponsored by Electronic Arts Inc. Uses original card graphics and metadata only.

---

## Features
- Zero-login room codes (up to 8 managers + unlimited OBS spectators)
- Authoritative server-side bidding, anti-snipe timer reset & reserve protection (`minReservePerSlot`)
- **Mystery Position Cards** (redacted server-side until hammer or steal)
- **Steal Window & Tokens** (+15% hijack inside 6.5s window)
- **Unsold Price Cuts** (25% discount re-queue)
- **Toggleable Chaos Events**: Transfer Ban, Budget Cut (-15%), Sponsor Cash (+$25M–$40M), Luxury Tax Audit, Double Value Lot, Flash Blitz (+$15M)
- **AI Bot Managers** (0–3) for instant solo demos
- **Custom CSV/JSON Pool Importer**
- **OBS Clean Mode** (`?obs=1`) with Web Audio SFX & subtle watermark preview
- **Auto Tournament Simulation**, Champion banner, Best Bargain & Biggest Overpay awards

---

## Local Development

```bash
npm install
npm run cf-typegen
npm run build:client
npm test
npm run dev
```

---

## Thursday 6:00 AM PKT Weekly FC Mobile Update Workflow

1. **Automatic GitHub Actions Sync** (`.github/workflows/weekly-data-sync.yml`): Runs every Thursday at `01:30 UTC` (`06:30 AM PKT`), pulls **only open, publicly permitted JSON feeds** configured in `scripts/sources.json`, validates every card schema, and commits deltas to `src/data/json/fc-mobile.json`.
2. **Portrait Refresh**: Run `node scripts/fetch-portraits.mjs` after adding new players to fetch cutout/portrait URLs from TheSportsDB & Wikipedia.
2. **Manual 2-Minute Drop Import**: Save the week's headline players as `drops.csv` (`Name,Pos,OVR,Program,Club,Nation,Price`) and run:
   ```bash
   node scripts/import-csv.mjs ./drops.csv fcm-weekly-meta
   npm test
   git add src/data/json/fc-mobile.json
   git commit -m "chore(data): Thursday promo drop"
   git push
   ```

---

## Cloudflare CI/CD Setup (GitHub Secrets)

Add these repository secrets under **Settings → Secrets and variables → Actions** to enable automatic deployments on push to `main`:

- `CLOUDFLARE_API_TOKEN` (Workers Scripts: Edit, Account Settings: Read)
- `CLOUDFLARE_ACCOUNT_ID`

### Payments on `/pro`
Live checkout and Merchant of Record billing run through **Gumroad** (`https://outbidfc.gumroad.com/l/creator-pro` and `https://outbidfc.gumroad.com/l/custom-event-setup`), configured via public vars in `wrangler.jsonc` with server-side reconciliation at `POST /api/webhooks/gumroad`.

---

## Support & Creator Collabs
For support, bug reports, custom player pools, or creator collaborations: [support@outbidfc.app](mailto:support@outbidfc.app).
