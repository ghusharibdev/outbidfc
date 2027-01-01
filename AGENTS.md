# Workspace Rules for OutbidFC

1. **Always Read `OUTBIDFC_COMPLETE_GUIDE.md` First**
   - Before planning, editing code, modifying config, or deploying anything in this repository, read `OUTBIDFC_COMPLETE_GUIDE.md` from start to finish because its contents may change between sessions.

2. **Keep `OUTBIDFC_COMPLETE_GUIDE.md` Updated on Every Change**
   - Whenever you change code, configuration, infrastructure, DNS/Cloudflare settings, SEO, payments, data pipelines, promo assets, or pending tasks:
     - Update the affected line(s) in `OUTBIDFC_COMPLETE_GUIDE.md` and append a short inline indicator: **`[CHANGED: YYYY-MM-DD]`**.
     - Add a concise dated bullet entry under **`## 10. Living Change Log`**.
     - Keep **`## 7. Complete Git Commit History`** and **`## 8. What We DIDN'T Do Yet / Pending Items & Known Limitations`** accurate.

3. **Commercial Brand & Public-Repo Safety**
   - This repository (`ghusharibdev/outbidfc`) is **PUBLIC**.
   - Never commit private API keys, OAuth tokens, webhook secrets, Cloudflare account/zone IDs, personal email addresses, personal banking details, or local machine user paths into any tracked file.
   - Keep public-facing copy strictly branded as **OutbidFC** (`support@outbidfc.app`) with no third-party creator/competitor names and no internal stack names or `"Updated on"` dates exposed in public HTML.
