# Autai-_- Zen AOD — iPad Pro 11" M1 Offline-First PWA

An iPad-first, offline-first AMOLED Always-On Display (AOD) clock, honest HTTP telemetry monitor, Glow Spectrum Studio, and Nevera Local Command Terminal built with vanilla HTML5, CSS3, JavaScript, IndexedDB v2, and Service Workers (`autai-zen-v10`).

Optimized specifically as a Home Screen standalone Progressive Web App for **Apple iPad Pro 11-inch (3rd Generation, Apple M1, iPadOS 26)** (`2388 × 1668` Liquid Retina), with full runtime operation on static HTTPS hosting and zero dependency on an always-on computer backend.

---

## 1. Architecture Overview
- **Zero-Backend Static PWA (`public/`)**: Pure vanilla HTML5, CSS3, and modular ES5-compatible IIFE/UMD scripts (`zen-core.js`, `script.js`), self-hosted `Nevera-Regular.otf` & `Alexana.woff` fonts, SVG/PNG icons, and Web App Manifest.
- **Universal Core Engine (`public/zen-core.js`)**: Shared pure-JavaScript module managing IndexedDB v2 (`AutaiZenDB`), LocalStorage small-preference mirroring, schema migrations, Local Packet Engine with status history & archiving, scoped Backup/Restore validation, exact-second clock scheduling, color math, and security sanitization.
- **Service Worker (`public/sw.js` — `autai-zen-v10`)**: Caches all essential app shell assets, scripts, and local fonts cleanly on first load; bypasses `/api/*` and `?probe=` requests so static HTTPS round-trip latency measurements stay fresh and offline detection remains honest.
- **Optional Dev Server (`server.js`)**: Express 4 static asset host with `/api/health`, `/api/diagnostics`, strict Content Security Policy (`script-src 'self'`, `font-src 'self' data:`), and clean `SIGINT`/`SIGTERM` shutdown. Used only during local development/preview — **not required in production on static HTTPS hosts**.

---

## 2. Deployment & Installation (Static HTTPS + iPadOS 26)

### Recommended: Static HTTPS Hosting -> iPad Home Screen PWA
Because **Autai-_- Zen AOD** requires zero server-side compute at runtime, deploy the contents of `public/` to any static HTTPS host (Cloudflare Pages, Netlify, GitHub Pages, Vercel Static):
1. Open the deployed `https://...` URL once in **iPadOS Safari**.
2. Wait 2–3 seconds so the Service Worker (`autai-zen-v10`) caches all fonts, icons, styles, and scripts locally.
3. Tap **Share → Add to Home Screen** (also documented inside the **ADD** modal).
4. Launch **ZenAOD** from the iPad Home Screen. When `/api/health` is absent on a static host, HTTP RTT polling automatically falls back to same-origin `/manifest.json?probe=<timestamp>` without needing Express.

### Option 2: Local Node.js Dev Host (LAN / Preview)
```bash
npm install
npm start
```
- Serves `public/` at `http://localhost:3000` (configurable via `PORT` and `HOST`).

### Option 3: Single-File Standalone HTML (`autai-zen-standalone.html`)
Open **ADD → Download Standalone Website** (or run `save` in the terminal) to generate a single HTML file with Base64-embedded Nevera/Alexana fonts, icons, CSS, `zen-core.js`, and `script.js`.
- **Capability Note (`file://` vs Home Screen PWA)**: `file://` opens without a Service Worker and keeps storage isolated from your HTTPS PWA origin. Use **Backup (`backup`) / Restore (`restore`)** to move state between them.

---

## 3. iPadOS Display, Viewport & Power Behavior
- **Dynamic Split View, Stage Manager & Virtual Keyboard**: Uses `ResizeObserver` + `window.visualViewport` (`--vvh` CSS variable) and `100svh` / `100dvh` height fallbacks to reflow between `wide` (`1194×834` / `834×1194`), `compact-width` (Split View), `compact-height` (short Stage Manager frames), and `micro` windows with 44×44 CSS px minimum touch targets and iPad safe-area insets.
- **Screen Wake Lock (`WAKE LOCK` in ADD modal / `wakelock [on|off|status]`)**: Opt-in use of `navigator.wakeLock.request('screen')` while active in the foreground; releases cleanly when backgrounded and re-requests on return. **Honest iPadOS Limitation**: Wake Lock cannot override iPadOS Auto-Lock, Lock Screen, or Low Power Mode system policies.
- **Motion Control (`MOTION` in ADD modal / `motion [auto|reduce|full]`)**: Respects `@media (prefers-reduced-motion: reduce)` by default (`AUTO`) and lets you force reduced animations (`REDUCE`) to minimize GPU wakeups on battery.
- **Battery-Optimized Clock Engine**: System-clock-aligned `setTimeout()` ticks (`msUntilNextSecond`) rather than 60fps `requestAnimationFrame()`, updating only changed DOM nodes and suspending timers/polling/CSS animations when `document.hidden` is true.

---

## 4. Storage Architecture (`AutaiZenDB` v2 + LocalStorage)
- **IndexedDB (`AutaiZenDB` v2)**: 7 dedicated object stores:
  - `packets`: Up to `1,000` local snapshots/notes indexed by `timestamp`, `status`, and `type`, each tracking full lifecycle `statusHistory` (`CREATED`, `STORED_LOCALLY`, `EXPORTED`, `SHARED`, `TRANSMITTED`, `ACKNOWLEDGED`) and `archived` state.
  - `settings`: Theme, glow colors, active font, motion mode, Wake Lock preference, telemetry config, and manual temp reading.
  - `logs`: Bounded terminal output history (`80` lines).
  - `palettes`: Saved Glow Spectrum swatch colors (`#RRGGBB`).
  - `diagnostics`: Latest local runtime diagnostics snapshot.
  - `backups`: Metadata audit entries for local backup exports.
  - `meta`: Schema version (`2`), DB version (`2`), initialization & last backup timestamps.
- **LocalStorage**: Synchronous mirror for UI boot speed + corrupted-JSON self-healing on startup.
- **Scoped Backup & Validated Restore Preview**:
  - Export `full`, `settings`, `packets`, `palette`, or `logs` JSON via the **BACKUP** scope selector or `backup [scope]`.
  - Restore rejects prototype-pollution keys and oversized inputs, previews counts & warnings before touching data, and lets you selectively merge or replace categories.

---

## 5. Nevera Command Terminal & Diagnostics
`help`, `status`, `clock`, `time`, `date`, `version`, `glow [on|off|spectrum|#RRGGBB|btn #RRGGBB|btn off]`, `font [nevera|alexana]`, `motion [auto|reduce|full]`, `wakelock [on|off|status]`, `copy`, `send [note]`, `note <text>`, `packets [list|search <term>|filter <status|ARCHIVED>|archive <id>|unarchive <id>|delete <id> confirm]`, `logs [n]`, `export`, `import`, `backup [full|settings|packets|palette|logs]`, `restore`, `storage`, `cache`, `offline`, `diagnostics [export]`, `save`, `ping [url|reset]`, `temp [status|manual <val>[C|F]|reset]`, `clear [logs|packets confirm]`, `reload`.

---

## 6. Verification Scripts
```bash
npm run build   # Syntax validation across server, core, client script, and SW
npm run lint    # JS syntax lint check
npm test        # Automated Node.js test suite (tests/*.test.js)
```
