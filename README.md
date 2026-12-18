# Autai-_- Zen AOD — iPad Pro 11" M1 Offline-First PWA

An iPad-first, offline-first AMOLED Always-On Display (AOD) clock, honest HTTP RTT telemetry monitor, Glow Spectrum Studio, and Nevera Local Command Terminal built with vanilla HTML5, CSS3, JavaScript, IndexedDB v2 (`AutaiZenDB`), and Service Workers (`autai-zen-v11`).

Optimized specifically as a Home Screen standalone Progressive Web App for **Apple iPad Pro 11-inch (3rd Generation, Apple M1, iPadOS 26)** (`2388 × 1668` Liquid Retina), with full runtime operation on static HTTPS hosting and zero dependency on an always-on computer backend.

---

## 1. Architecture Overview
- **Zero-Backend Static PWA (`public/`)**: Pure vanilla HTML5, CSS3, and modular ES5-compatible IIFE/UMD scripts (`zen-core.js`, `script.js`), self-hosted `Nevera-Regular.otf` & `Alexana.woff` fonts, circular-wave logo icons (`favicon.ico`, `icon.svg`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png`), and Web App Manifest (`manifest.json`).
- **Universal Core Engine (`public/zen-core.js`)**: Shared pure-JavaScript module managing IndexedDB v2 (`AutaiZenDB`), LocalStorage small-preference mirroring, schema migrations, Local Packet Engine with lifecycle `statusHistory` & archiving, scoped Backup/Restore validation with FNV-1a checksum verification, 12h/24h exact-second clock formatting, color math, and security sanitization.
- **Service Worker (`public/sw.js` — `autai-zen-v11`)**: Precaches all 14 essential assets cleanly (`/` through `apple-touch-icon.png`) before reporting `offlineReady: true`, cleans up older `autai-zen-*` caches on activation, supports opt-in update activation (`ACTIVATE`), and bypasses `/api/*` and `?probe=` requests so HTTP RTT measurements remain live and offline states stay honest.
- **Optional Dev / Preview Server (`server.js`)**: Express 4 static asset host exposing `/api/health`, `/api/diagnostics`, strict Content Security Policy (`script-src 'self'`, `font-src 'self' data:`), and clean `SIGINT`/`SIGTERM` shutdown. Used only during local development/preview — **not required in production on static HTTPS hosts**.

---

## 2. Project Structure
```text
├── favicon.ico                # Root ICO fallback (16×16, 32×32, 48×48)
├── package.json               # Scripts (dev, start, build, lint, test)
├── server.js                  # Local Express 4 dev/preview static host & /api/health
├── README.md                  # Engineering documentation & deployment guide
├── tests/
│   ├── core-and-audit.test.js # Core engine, packet lifecycle, color, clock & migration tests
│   ├── local-phases.test.js   # IndexedDB hydration, FNV-1a integrity, backup/restore & diagnostics tests
│   ├── ipad-pwa.test.js       # iPadOS Split View, Wake Lock, Reduced Motion, 24h clock & icon tests
│   └── terminal-sw-security-export.test.js # Terminal commands, SW v11, CSP, XSS & HTML export tests
└── public/
    ├── index.html             # Single-page AMOLED AOD shell + accessible modal/drawer dialogs
    ├── style.css              # Pure-black AMOLED layout, fluid clamped typography, iPad viewport CSS
    ├── zen-core.js            # Storage, IndexedDB v2, backup/restore, clock & security helpers
    ├── script.js              # Interactive runtime controller, spectrum picker, terminal & standalone packager
    ├── sw.js                  # Offline-first Service Worker (autai-zen-v11)
    ├── manifest.json          # PWA manifest (any + maskable icons, standalone display)
    ├── Nevera-Regular.otf     # Primary geometric clock font (local)
    ├── Alexana.woff           # Alternate display font (local)
    ├── icon.svg               # Circular-wave emblem SVG
    ├── favicon.ico            # Multi-size browser favicon
    ├── icon-192.png           # PWA standard icon (192×192)
    ├── icon-512.png           # PWA standard icon (512×512)
    ├── icon-maskable-512.png  # Adaptive maskable icon with safe-zone padding (512×512)
    └── apple-touch-icon.png   # iPadOS/iOS Home Screen touch icon (180×180)
```

---

## 3. Development, Build & Verification
```bash
npm install     # Install dev/preview dependency (express)
npm run build   # Syntax validation across server.js, zen-core.js, script.js, sw.js
npm run lint    # JS syntax validation across runtime files
npm test        # Automated Node.js test suite (tests/*.test.js)
npm start       # Launch optional local dev server on http://localhost:3000
```

---

## 4. Deployment & Installation (Static HTTPS + iPadOS 26)

### Recommended: Static HTTPS Hosting -> iPad Home Screen PWA
Because **Autai-_- Zen AOD** requires zero server-side compute at runtime, deploy the contents of `public/` to any static HTTPS host (Cloudflare Pages, Netlify, GitHub Pages, Vercel Static, S3 + CloudFront):
1. Open the deployed `https://...` URL once in **iPadOS Safari**.
2. Wait 2–3 seconds so Service Worker `autai-zen-v11` caches all 14 essential assets locally.
3. Tap **Share → Add to Home Screen** (also accessible from the **ADD** button).
4. Launch **ZenAOD** from the iPad Home Screen. When `/api/health` is absent on a static host, HTTP RTT polling automatically falls back to same-origin `/manifest.json?probe=<timestamp>` with zero Express dependency.

### Option 2: Single-File Standalone HTML (`autai-zen-standalone.html`)
Open **ADD → Download Standalone Website** (or run `save` in the terminal) to generate a single HTML file with Base64-embedded Nevera/Alexana fonts, inline SVG/Apple touch icons, CSS, `zen-core.js`, and `script.js`, with external `/manifest.json` and `/favicon.ico` tags stripped cleanly.

---

## 5. iPadOS Display, Viewport & Power Behavior
- **Dynamic Split View, Stage Manager & Virtual Keyboard**: Uses `ResizeObserver` + `window.visualViewport` (`--vvh` CSS variable) and `100svh` / `100dvh` height fallbacks to switch between `wide` (`1194×834` / `834×1194`), `compact-width` (Split View), `compact-height` (short Stage Manager frames), and `micro` windows with 44×44 CSS px minimum touch targets and safe-area insets.
- **12h / 24h Clock Engine**: System-clock-aligned `setTimeout()` ticks (`msUntilNextSecond`) rather than 60fps `requestAnimationFrame()`, updating only changed DOM nodes, resetting cached render fields on `visibilitychange` / `pageshow` (protecting against sleep/DST/timezone drift), and pausing timers/animations while backgrounded. Toggle via **ADD → CLOCK: 12H/24H** or `clock [12h|24h]`.
- **Opt-In Screen Wake Lock**: **ADD → WAKE LOCK** (`wakelock [on|off|status]`) requests `navigator.wakeLock.request('screen')` while foregrounded, releases on hide, and re-acquires when visible again.
- **User-Controlled Network Probe**: Toggle live HTTP RTT polling via **ADD → NET PROBE** or `ping [on|off|url|reset]`. Disabling sets status honestly to `OFF / DISABLED` and skips all network fetches.

---

## 6. Storage Architecture & Backup Integrity
- **IndexedDB (`AutaiZenDB` v2)**: 7 dedicated object stores (`packets`, `settings`, `logs`, `palettes`, `diagnostics`, `backups`, `meta`), storing up to `1,000` local snapshots/notes with full `statusHistory` and archiving.
- **LocalStorage & Persistent Storage (`navigator.storage.persist()`)**: Synchronous mirror for instant boot + self-healing JSON parsing on startup. Click **DIAG → PERSIST** (or run `storage persist`) to request durable origin storage when supported.
- **Scoped Backups with FNV-1a Integrity Checksum**: Export `full`, `settings`, `packets`, `palette`, or `logs` JSON. Restore rejects prototype-pollution keys (`__proto__`, `constructor`, `prototype`), verifies the `FNV1A-32` checksum (flagging `INTEGRITY_MISMATCH` if edited), and previews counts/warnings before selective merge or replace.

---

## 7. Nevera Terminal Command Reference
- `help`, `version`, `status`, `copy`, `reload`, `save`
- `clock [12h|24h]`, `time`, `date`
- `glow [on|off|spectrum|#RRGGBB|btn #RRGGBB|btn off]`
- `font [nevera|alexana]`
- `motion [auto|reduce|full]`
- `wakelock [on|off|status]`
- `send [note]`, `note <text>`
- `packets [list|search <term>|filter <status|ARCHIVED>|archive <id>|unarchive <id>|delete <id> confirm]`
- `logs [n]`, `export`, `import`, `backup [full|settings|packets|palette|logs]`, `restore`
- `storage [persist]`, `cache`, `offline`, `diagnostics [export]`
- `ping [on|off|url|reset]`
- `temp [status|manual <val>[C|F]|reset]`
- `clear [logs|packets confirm]`

---

## 8. Browser Compatibility Matrix
| Environment | Standalone PWA | Offline Cache (SW) | IndexedDB v2 | Wake Lock | Standalone HTML |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **iPadOS 26 Safari** | Full (Add to Home Screen) | Full | Full | Supported (foreground only, OS limits apply) | Full |
| **macOS Safari / Chrome** | Full (Dock / Chromium PWA) | Full | Full | Supported | Full |
| **Android Chrome / Edge** | Full (`beforeinstallprompt`) | Full | Full | Supported | Full |
| **`file://` Local HTML** | N/A | Unsupported (browser rule) | Isolated/best-effort | Unsupported on `file://` | Native runtime |

---

## 9. Known Limitations & Troubleshooting
- **iPadOS Wake Lock & Auto-Lock**: iPadOS 26 does not allow any web app or PWA to bypass hardware **Auto-Lock**, **Lock Screen**, or **Low Power Mode**; background tabs are also suspended by WebKit immediately on hide.
- **`file://` Storage Isolation**: Opening `autai-zen-standalone.html` over `file://` runs in an isolated origin without a Service Worker and without shared storage with your `https://` Home Screen PWA. Use **BACKUP / RESTORE** to transfer data between them.
- **No Hardware Temperature / ICMP Ping in Browsers**: Standard browsers do not expose SoC battery/ambient thermistors or raw ICMP sockets. Temperature defaults honestly to `TEMP N/A` unless manually entered (`temp manual 22C`), and latency measures same-origin `HTTP_RTT` (or `PACKET_DROP N/A` without an active ack transport).
- **If an Old Service Worker Build Persists**: Run `cache` in the terminal to verify `autai-zen-v11 (14/14 CORE)`. If an update banner (`UPDATE READY`) appears, tap **ACTIVATE** or close all open instances and reopen from the Home Screen.
