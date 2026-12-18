# Autai-_- Zen AOD

An offline-first, local-first AMOLED Always-On Display (AOD) clock, system monitor, glow studio, and Nevera Local Command Terminal built with vanilla HTML5, CSS3, JavaScript, Node.js, and Express 4.

---

## 1. Architecture Overview
- **Frontend (`public/index.html`, `public/style.css`, `public/zen-core.js`, `public/script.js`)**: Pure vanilla web application with AMOLED black background, dynamic iPad Split View / Stage Manager resizing, bundled fonts, interactive Glow Spectrum Studio, and zero framework dependencies.
- **Universal Core Engine (`public/zen-core.js`)**: Shared pure-JavaScript UMD module managing IndexedDB + LocalStorage persistence, schema migrations, Local Packet Engine, Backup/Restore validation, clock scheduling, color conversion, honest telemetry tracking, and input security.
- **Local Server (`server.js`)**: Express 4 static asset host with `/api/health`, `/api/diagnostics`, strict Content Security Policy (`script-src 'self'`, `font-src 'self' data:`), method enforcement, and clean `SIGINT`/`SIGTERM` shutdown.
- **Offline Layer (`public/sw.js`)**: Service Worker (`autai-zen-v9`) caching all core shell assets, scripts, and bundled fonts locally without relying on external CDNs.

---

## 2. Three Ways to Run Locally (Option 1 / 2 / 3)

### Option 1: Local Node.js Server
Run directly on macOS, Windows, Linux, or LAN (accessible from iPad Safari on the same Wi-Fi):
```bash
npm install
npm start
```
- Default URL: `http://localhost:3000` (configurable via `PORT=8080 HOST=127.0.0.1 npm start`).
- Health check: `GET /api/health`
- Local runtime diagnostics: `GET /api/diagnostics`

### Option 2: Installed Progressive Web App (PWA)
Open the running server URL in Chrome, Edge, or iPadOS/macOS Safari, click **ADD** in the sidebar, and choose **Install App** (or Safari **Share → Add to Home Screen** / **File → Add to Dock**).
- Uses **Service Worker (`autai-zen-v9`)** + **Cache Storage** for full offline launch and reload.
- Uses **IndexedDB (`AutaiZenDB` v1)** as primary structured storage with synchronous **LocalStorage** preference mirroring.

### Option 3: Single-File Standalone HTML (`autai-zen-standalone.html`)
Click **ADD → Download Standalone Website** (or run `save` in the terminal) to export a single self-contained HTML file embedding CSS, `zen-core.js`, `script.js`, Base64 `Nevera-Regular.otf` & `Alexana.woff` fonts, and embedded icons.
- **Important Origin & Capability Difference (`file://` vs PWA)**:
  - Standalone HTML opens directly from disk without any server (`file://`) and runs the clock, glow studio, terminal, and local snapshots.
  - Because browsers restrict `file://` URLs for security, standalone HTML files do **not** register Service Workers, do **not** run relative `/api/health` HTTP probes, and store data in browser file-origin storage isolated from the `http://localhost:3000` origin. Use **Backup (`backup`) / Restore (`restore`)** to transfer data cleanly between modes.

---

## 3. Local Persistence & Backup / Restore
- **IndexedDB (`AutaiZenDB` v1)**: Stores up to `1,000` packets (`packets` store with `timestamp`, `status`, `type` indexes), user `settings`, `logs`, and `meta` (`lastBackupAt`, `lastInitializedAt`).
- **LocalStorage (`schemaVersion: 2`)**: Stores synchronous UI preferences (`night_mode`, `glow_color`, `glow_btn_color`, `glow_palette`, `font`) plus a bounded `100`-packet mirror and repairs corrupted JSON automatically on boot.
- **Backup & Restore Preview**:
  - `backup` (or **BACKUP** button) exports a portable `autai-zen-backup.json` containing settings, palettes, packets, and logs using File System Access API (`showSaveFilePicker`) when available or Blob download fallback.
  - `restore` (or **RESTORE** button) validates uploaded JSON, rejects prototype-pollution keys and oversized payloads, displays a **Restore Preview** with counts and warnings, and lets you selectively merge or replace categories only after explicit confirmation.

---

## 4. Honest Telemetry & Battery-Optimized Clock
- **Clock Engine**: Uses system-clock-aligned `setTimeout()` ticks (`msUntilNextSecond`) rather than continuous `requestAnimationFrame()`, updates only changed DOM text, suspends timers/network polling/CSS animations when `document.hidden` is true, and respects `@media (prefers-reduced-motion: reduce)`.
- **HTTP RTT (`HTTP_RTT`)**: Measures explicit HTTP `GET` round-trip latency against `/api/health` (or a validated `http:`/`https:` endpoint) with an `AbortController` timeout and 20-sample statistics (`last`, `avg`, `min`, `max`).
- **Packet Drop (`PACKET_DROP`)**: Displays `N/A` unless an actual acknowledgement-tracked transport exists.
- **Temperature (`TEMP`)**: Defaults to `TEMP N/A` (`NO_SENSOR`) instead of fabricating sensor values; supports explicit manual values (`temp manual 22C` / `temp reset`).

---

## 5. Nevera Local Command Terminal Reference
`help`, `status`, `clock`, `time`, `date`, `version`, `glow [on|off|spectrum|#RRGGBB|btn #RRGGBB|btn off]`, `font [nevera|alexana]`, `copy`, `send [note]`, `note <text>`, `packets [list|search <term>|filter <status>|delete <id> confirm]`, `logs [n]`, `export`, `import`, `backup`, `restore`, `storage`, `cache`, `offline`, `diagnostics`, `save`, `ping [url|reset]`, `temp [status|manual <val>[C|F]|reset]`, `clear [logs|packets confirm]`, `reload`.

---

## 6. Verification Scripts
```bash
npm run build   # Syntax validation across server, core, client script, and SW
npm run lint    # JS syntax lint check
npm test        # Automated Node.js test suite (tests/*.test.js)
```
