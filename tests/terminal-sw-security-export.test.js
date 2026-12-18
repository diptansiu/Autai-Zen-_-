import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

function createDomHarness(options = {}) {
    const elementsById = new Map();
    const listeners = new Map();
    const docListeners = new Map();
    const storageMap = new Map();
    const timeouts = [];
    const intervals = [];
    let rafCount = 0;

    function createClassList(el) {
        const set = new Set();
        return {
            add: (...cls) => cls.forEach((c) => set.add(c)),
            remove: (...cls) => cls.forEach((c) => set.delete(c)),
            toggle: (c, force) => {
                if (typeof force === 'boolean') {
                    if (force) set.add(c);
                    else set.delete(c);
                    return force;
                }
                if (set.has(c)) { set.delete(c); return false; }
                set.add(c); return true;
            },
            contains: (c) => set.has(c),
            toString: () => Array.from(set).join(' ')
        };
    }

    function createElement(tag, id) {
        const elListeners = new Map();
        const attrs = new Map();
        const styleProps = new Map();
        const el = {
            tagName: String(tag || 'div').toUpperCase(),
            id: id || '',
            hidden: false,
            disabled: false,
            value: '',
            textContent: '',
            innerText: '',
            scrollTop: 0,
            scrollHeight: 100,
            width: 360,
            height: 160,
            children: [],
            attributes: attrs,
            classList: createClassList(),
            style: {
                setProperty(k, v) { styleProps.set(k, v); },
                removeProperty(k) { styleProps.delete(k); },
                getPropertyValue(k) { return styleProps.get(k) || ''; }
            },
            appendChild(child) {
                this.children.push(child);
                return child;
            },
            removeChild(child) {
                const idx = this.children.indexOf(child);
                if (idx >= 0) this.children.splice(idx, 1);
                return child;
            },
            setAttribute(k, v) { attrs.set(k, String(v)); },
            getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
            addEventListener(type, fn) {
                if (!elListeners.has(type)) elListeners.set(type, []);
                elListeners.get(type).push(fn);
            },
            dispatchEvent(ev) {
                const list = elListeners.get(ev.type) || [];
                list.forEach((fn) => fn(ev));
            },
            focus() {},
            select() {},
            click() {},
            getBoundingClientRect() { return { left: 0, top: 0, width: 360, height: 160 }; },
            getContext() {
                return {
                    createLinearGradient: () => ({ addColorStop: () => {} }),
                    fillRect: () => {}
                };
            },
            parentElement: { title: '' }
        };
        if (id) elementsById.set(id, el);
        return el;
    }

    const htmlIds = [
        'zenLayout', 'clockGroup', 'time', 'ms-pulse', 'log', 'latLabel', 'lat', 'latUnit',
        'loss', 'temp', 'packet-pulse', 'day', 'fullDate', 'amPmLabel', 'statusDot',
        'systemStateText', 'offlineBadge', 'copyBtn', 'glowBtn', 'reloadBtn', 'sendBtn',
        'fontBtn', 'cmdBtn', 'addDeviceBtn', 'logsTrigger', 'swUpdateBanner',
        'applySwUpdateBtn', 'dismissSwUpdateBtn', 'cmdDrawer', 'closeCmdBtn',
        'importPacketsBtn', 'backupNowBtn', 'restoreBackupBtn', 'openDiagBtn',
        'packetImportInput', 'backupImportInput', 'clearPacketsBtn', 'quickCmdBar',
        'consoleForm', 'consoleOutput', 'consoleInput',
        'restoreModal', 'restorePreviewSummary', 'restoreOptSettings', 'restoreOptPalette',
        'restoreOptPackets', 'restoreOptLogs', 'restoreReplaceCheck', 'confirmRestoreBtn',
        'cancelRestoreBtn', 'diagnosticsModal', 'diagnosticsList', 'refreshDiagnosticsBtn',
        'closeDiagnosticsBtn', 'addDeviceModal',
        'closeAddDeviceBtn', 'offlineCacheStatus', 'appModeBadge', 'appInstallHint',
        'installAppBtn', 'saveWebsiteBtn', 'glowModal', 'closeGlowBtn', 'glowToggleBtn',
        'spectrumStage', 'glowSpectrumCanvas', 'spectrumCursor', 'glowSatSlider',
        'glowSatReadout', 'glowPreviewSwatch', 'glowHexReadout', 'applyGlowColorBtn',
        'addGlowColorBtn', 'glowPaletteList', 'glowBtnColorDot', 'glowBtnColorReadout',
        'applyGlowBtnColorBtn', 'resetGlowBtnColorBtn', 'backupScopeSelect', 'persistStorageBtn', 'exportDiagnosticsBtn',
        'wakeLockToggleBtn', 'reducedMotionBtn', 'clockFormatBtn', 'telemetryToggleBtn', 'wakeLockBadge', 'wakeLockHint', 'toastNotice'
    ];
    htmlIds.forEach((id) => createElement('div', id));

    const bodyEl = createElement('body', 'aod-body');
    const docEl = {
        style: { setProperty() {}, removeProperty() {} },
        outerHTML: '<html><body></body></html>'
    };

    const document = {
        readyState: 'complete',
        hidden: false,
        body: bodyEl,
        documentElement: docEl,
        getElementById: (id) => elementsById.get(id) || null,
        createElement: (tag) => createElement(tag),
        addEventListener(type, fn) {
            if (!docListeners.has(type)) docListeners.set(type, []);
            docListeners.get(type).push(fn);
        },
        dispatchEvent(ev) {
            const list = docListeners.get(ev.type) || [];
            list.forEach((fn) => fn(ev));
        }
    };

    const windowObj = {
        location: { protocol: 'http:', origin: 'http://127.0.0.1:3000', reload() {} },
        innerWidth: 1024,
        innerHeight: 768,
        navigator: {
            onLine: options.online !== undefined ? options.online : false,
            userAgent: 'NodeTest',
            platform: 'Linux',
            maxTouchPoints: 0,
            clipboard: { writeText: async () => true }
        },
        localStorage: {
            getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
            setItem: (k, v) => storageMap.set(k, String(v)),
            removeItem: (k) => storageMap.delete(k)
        },
        matchMedia: () => ({ matches: false }),
        setTimeout: (fn, ms) => {
            const id = timeouts.length + 1;
            timeouts.push({ id, fn, ms, cleared: false });
            return id;
        },
        clearTimeout: (id) => {
            const t = timeouts.find((x) => x.id === id);
            if (t) t.cleared = true;
        },
        setInterval: (fn, ms) => {
            const id = intervals.length + 1;
            intervals.push({ id, fn, ms, cleared: false });
            return id;
        },
        clearInterval: (id) => {
            const i = intervals.find((x) => x.id === id);
            if (i) i.cleared = true;
        },
        requestAnimationFrame: () => {
            rafCount += 1;
            return rafCount;
        },
        cancelAnimationFrame: () => {},
        addEventListener: (type, fn) => {
            if (!listeners.has(type)) listeners.set(type, []);
            listeners.get(type).push(fn);
        },
        fetch: options.fetch || (async () => ({ ok: true, status: 200, text: async () => '', arrayBuffer: async () => new ArrayBuffer(0) })),
        Blob: globalThis.Blob,
        URL: globalThis.URL
    };

    windowObj.window = windowObj;
    windowObj.document = document;
    windowObj.globalThis = windowObj;
    windowObj.performance = { now: () => Date.now() };
    windowObj.console = console;
    windowObj.Date = Date;
    windowObj.Math = Math;
    windowObj.Set = Set;
    windowObj.Array = Array;
    windowObj.Object = Object;
    windowObj.JSON = JSON;
    windowObj.Number = Number;
    windowObj.String = String;
    windowObj.Boolean = Boolean;
    windowObj.RegExp = RegExp;
    windowObj.Error = Error;
    windowObj.Promise = Promise;
    windowObj.Uint8Array = Uint8Array;
    windowObj.btoa = (str) => Buffer.from(str, 'binary').toString('base64');
    windowObj.crypto = globalThis.crypto;

    const zenCoreCode = fs.readFileSync(path.join(PUBLIC_DIR, 'zen-core.js'), 'utf8');
    const scriptCode = fs.readFileSync(path.join(PUBLIC_DIR, 'script.js'), 'utf8');

    vm.runInNewContext(zenCoreCode, windowObj, { filename: 'zen-core.js' });
    vm.runInNewContext(scriptCode, windowObj, { filename: 'script.js' });

    return {
        win: windowObj,
        doc: document,
        elementsById,
        storageMap,
        timeouts,
        intervals,
        getRafCount: () => rafCount
    };
}

// =========================================================================
// D2 & E. BATTERY-OPTIMIZED CLOCK + TERMINAL COMMAND TESTS
// =========================================================================
test('D2: Clock uses exact-second setTimeout scheduling (zero 60fps rAF spin) & pauses when hidden', () => {
    const harness = createDomHarness({ online: false });
    assert.equal(harness.getRafCount(), 0, 'Clock must not schedule continuous requestAnimationFrame loops');
    assert.ok(harness.timeouts.some((t) => !t.cleared && t.ms >= 12 && t.ms <= 1004));

    // Simulate hiding page -> timers clear & body.is-hidden added
    harness.doc.hidden = true;
    harness.doc.dispatchEvent({ type: 'visibilitychange' });
    assert.ok(harness.doc.body.classList.contains('is-hidden'));
    assert.ok(harness.intervals.every((i) => i.cleared));

    // Return visible -> re-syncs clock & resumes polling
    harness.doc.hidden = false;
    harness.doc.dispatchEvent({ type: 'visibilitychange' });
    assert.ok(!harness.doc.body.classList.contains('is-hidden'));
    assert.ok(harness.intervals.some((i) => !i.cleared));
    harness.win.cleanupAodRuntime();
});

test('E1: All Nevera terminal commands validate inputs, keep confirmation on clear packets, and never crash', async () => {
    const harness = createDomHarness({ online: false });
    const outEl = harness.elementsById.get('consoleOutput');
    const getLastLine = () => outEl.children[outEl.children.length - 1]?.textContent || '';

    harness.win.runTerminalCommand('');
    assert.ok(getLastLine().includes('EMPTY COMMAND'));

    harness.win.runTerminalCommand('unknowncmd');
    assert.ok(getLastLine().includes('UNKNOWN COMMAND'));

    harness.win.runTerminalCommand('help');
    assert.ok(getLastLine().includes('COMMANDS:'));

    harness.win.runTerminalCommand('send');
    await new Promise((r) => setTimeout(r, 10));
    const savedAfterSend = JSON.parse(harness.storageMap.get('autai_zen_offline_packets'));
    assert.equal(savedAfterSend.length, 1);
    assert.equal(savedAfterSend[0].status, 'STORED_LOCALLY');

    harness.win.runTerminalCommand('note offline telemetry check');
    await new Promise((r) => setTimeout(r, 10));
    const savedAfterNote = JSON.parse(harness.storageMap.get('autai_zen_offline_packets'));
    assert.equal(savedAfterNote.length, 2);

    // clear packets without confirm MUST NOT delete packets
    harness.win.runTerminalCommand('clear packets');
    assert.ok(getLastLine().includes('CONFIRMATION REQUIRED'));
    assert.equal(JSON.parse(harness.storageMap.get('autai_zen_offline_packets')).length, 2);

    harness.win.runTerminalCommand('clear packets confirm');
    assert.equal(JSON.parse(harness.storageMap.get('autai_zen_offline_packets')).length, 0);

    harness.win.runTerminalCommand('glow #00FFAA');
    assert.ok(harness.doc.body.classList.contains('night-mode'));
    assert.equal(JSON.parse(harness.storageMap.get('autai_zen_glow_color')), '#00FFAA');

    harness.win.runTerminalCommand('font alexana');
    assert.ok(harness.doc.body.classList.contains('font-alexana'));

    harness.win.runTerminalCommand('temp manual 21C');
    assert.equal(harness.elementsById.get('temp').textContent, '21°C');
    harness.win.runTerminalCommand('temp reset');
    assert.equal(harness.elementsById.get('temp').textContent, 'TEMP N/A');

    harness.win.runTerminalCommand('ping javascript:alert(1)');
    assert.ok(getLastLine().includes('INVALID PROBE URL'));

    harness.win.runTerminalCommand('status');
    assert.ok(getLastLine().includes('LOSS: N/A'));

    harness.win.cleanupAodRuntime();
});

// =========================================================================
// F. SERVICE WORKER & EXPRESS SERVER SECURITY/HTTP TESTS
// =========================================================================
test('F1: Service Worker v11 enforces essential assets, cleans older caches, bypasses /api & ?probe=, and supports diagnostics', async () => {
    const swCode = fs.readFileSync(path.join(PUBLIC_DIR, 'sw.js'), 'utf8');
    const listeners = {};
    const cachesStore = new Map([
        ['autai-zen-v10', new Map([['/', 'old']])]
    ]);

    const swGlobal = {
        location: { origin: 'https://zen.example.com' },
        registration: { active: null },
        clients: {
            claim: async () => {},
            matchAll: async () => []
        },
        skipWaiting: async () => { swGlobal._skipCalled = true; },
        addEventListener: (type, fn) => { listeners[type] = fn; },
        Request: function(url) { this.url = url; },
        Response: globalThis.Response,
        URL,
        Promise,
        Set,
        console,
        fetch: async (req) => {
            const u = typeof req === 'string' ? req : req.url;
            if (u.includes('fail-optional')) return new Response('', { status: 404 });
            return { ok: true, status: 200, clone() { return this; } };
        },
        caches: {
            open: async (name) => {
                if (!cachesStore.has(name)) cachesStore.set(name, new Map());
                const bucket = cachesStore.get(name);
                return {
                    add: async (req) => {
                        const u = typeof req === 'string' ? req : req.url;
                        const res = await swGlobal.fetch(req);
                        if (!res.ok) throw new Error('HTTP ' + res.status);
                        bucket.set(u, res);
                    },
                    put: async (req, res) => {
                        const u = typeof req === 'string' ? req : req.url;
                        bucket.set(u, res);
                    },
                    keys: async () => Array.from(bucket.keys()).map((u) => ({ url: 'https://zen.example.com' + u }))
                };
            },
            keys: async () => Array.from(cachesStore.keys()),
            delete: async (name) => cachesStore.delete(name),
            match: async (req) => {
                const u = typeof req === 'string' ? req : new URL(req.url, 'https://zen.example.com').pathname;
                const v11 = cachesStore.get('autai-zen-v11');
                return v11 ? (v11.get(u) || null) : null;
            }
        }
    };
    swGlobal.self = swGlobal;

    vm.runInNewContext(swCode, swGlobal, { filename: 'sw.js' });

    // Install
    let installPromise;
    listeners.install({ waitUntil: (p) => { installPromise = p; } });
    await installPromise;
    assert.ok(cachesStore.has('autai-zen-v11'));

    // Activate removes older cache
    let activatePromise;
    listeners.activate({ waitUntil: (p) => { activatePromise = p; } });
    await activatePromise;
    assert.equal(cachesStore.has('autai-zen-v10'), false);

    // /api/health bypasses SW fetch handler
    let respondCalled = false;
    listeners.fetch({
        request: { method: 'GET', url: 'https://zen.example.com/api/health', mode: 'cors' },
        respondWith: () => { respondCalled = true; }
    });
    assert.equal(respondCalled, false);

    // ?probe= static RTT check bypasses SW fetch handler
    let probeRespondCalled = false;
    listeners.fetch({
        request: { method: 'GET', url: 'https://zen.example.com/manifest.json?probe=12345', mode: 'same-origin' },
        respondWith: () => { probeRespondCalled = true; }
    });
    assert.equal(probeRespondCalled, false);

    // Diagnostics message returns essential cache readiness
    let msgPromise;
    let reply = null;
    listeners.message({
        data: { type: 'GET_CACHE_STATUS' },
        ports: [{ postMessage: (d) => { reply = d; } }],
        waitUntil: (p) => { msgPromise = p; }
    });
    await msgPromise;
    assert.equal(reply.cacheName, 'autai-zen-v11');
    assert.equal(reply.offlineReady, true);
});

test('F2: Express server exposes /api/health, strict security headers, 405 methods, and JSON 404', async () => {
    const app = createApp();
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

    try {
        const { port } = server.address();
        const base = `http://127.0.0.1:${port}`;

        const healthRes = await fetch(`${base}/api/health`);
        assert.equal(healthRes.status, 200);
        const healthBody = await healthRes.json();
        assert.equal(healthBody.status, 'ok');
        assert.equal(healthBody.probe, 'http-rtt');
        assert.ok(healthRes.headers.get('content-security-policy')?.includes("script-src 'self'"));
        assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
        assert.equal(healthRes.headers.get('x-powered-by'), null);

        const postRes = await fetch(`${base}/api/health`, { method: 'POST' });
        assert.equal(postRes.status, 405);

        const api404 = await fetch(`${base}/api/nonexistent`);
        assert.equal(api404.status, 404);
        const api404Body = await api404.json();
        assert.equal(api404Body.error, 'Not Found');
    } finally {
        await new Promise((resolve) => server.close(resolve));
    }
});

// =========================================================================
// G. SECURITY & IMPORT VALIDATION TESTS
// =========================================================================
test('G1: XSS payloads render safely via textContent and prototype-pollution JSON imports are rejected', () => {
    const harness = createDomHarness({ online: false });
    const xssString = '<img src=x onerror=alert(1)><script>window.pwned=1</script>';
    harness.win.runTerminalCommand('note ' + xssString);

    const outEl = harness.elementsById.get('consoleOutput');
    const rendered = outEl.children.map((c) => c.textContent).join('\n');
    assert.ok(rendered.includes(xssString));
    assert.equal(harness.win.pwned, undefined);

    // Reject __proto__ JSON import
    const evilJson = '{"__proto__":{"polluted":true},"packets":[{"id":"x","note":"ok"}]}';
    const res = harness.win.importPacketsFromJson(evilJson);
    assert.equal(res.ok, false);
    assert.equal(({}).polluted, undefined);

    // Accept valid export JSON and deduplicate matching IDs
    const validImport = JSON.stringify({
        packets: [
            { id: 'IMP-1', timestamp: '2026-12-18T00:00:00.000Z', time: '12:00:00 AM', date: '18/12/2026', mode: 'ZEN', network: 'OFFLINE', status: 'EXPORTED', note: 'imported_ok' },
            { id: 'IMP-1', timestamp: '2026-12-18T00:00:00.000Z', time: '12:00:00 AM', date: '18/12/2026', mode: 'ZEN', network: 'OFFLINE', status: 'EXPORTED', note: 'dup' }
        ]
    });
    const okRes = harness.win.importPacketsFromJson(validImport);
    assert.equal(okRes.ok, true);
    assert.equal(okRes.added, 1);
    assert.equal(okRes.skippedDuplicates, 1);

    // Unsafe URL validation
    assert.equal(harness.win.ZenCore.validateHttpUrl('javascript:alert(1)', true).valid, false);
    assert.equal(harness.win.ZenCore.validateHttpUrl('data:text/html,hi', true).valid, false);
    assert.equal(harness.win.ZenCore.validateHttpUrl('https://example.com/health', true).valid, true);

    harness.win.cleanupAodRuntime();
});

// =========================================================================
// H. STANDALONE HTML EXPORT PACKAGING TESTS
// =========================================================================
test('H1: Standalone HTML export embeds CSS, ZenCore, Script, Fonts, and Icons with zero external links', async () => {
    const fileFetch = async (urlPath) => {
        const clean = urlPath.replace(/^\//, '');
        const buf = fs.readFileSync(path.join(PUBLIC_DIR, clean));
        return {
            ok: true,
            status: 200,
            text: async () => buf.toString('utf8'),
            arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
        };
    };

    const harness = createDomHarness({ online: true, fetch: fileFetch });
    const html = await harness.win.buildStandaloneWebsiteHtml();

    assert.ok(html.includes('data-standalone="true"'));
    assert.equal(/<link\s+rel="manifest"/i.test(html), false);
    assert.equal(/<link[^>]+href="\/favicon\.ico"/i.test(html), false);
    assert.equal(/<img[^>]+src="\/icon\.svg"/i.test(html), false);
    assert.equal(/<link\s+rel="stylesheet"\s+href="\/style\.css"/i.test(html), false);
    assert.equal(/<script\s+src="\/zen-core\.js"/i.test(html), false);
    assert.equal(/<script\s+src="\/script\.js"/i.test(html), false);
    assert.ok(html.includes('data:font/otf;base64,'));
    assert.ok(html.includes('data:font/woff;base64,'));
    assert.ok(html.includes('data:image/svg+xml;base64,'));
    assert.ok(html.includes('data:image/png;base64,'));

    // Extract inline <script> blocks and parse them with vm.Script to verify zero </script> escaping breakage
    const scriptBlocks = [];
    const scriptRe = /<script>([\s\S]*?)<\/script>/gi;
    let m;
    while ((m = scriptRe.exec(html)) !== null) {
        scriptBlocks.push(m[1]);
    }
    assert.equal(scriptBlocks.length, 2, 'Expected exactly 2 inline script blocks (ZenCore + script.js)');
    scriptBlocks.forEach((code, idx) => {
        new vm.Script(code, { filename: `standalone-block-${idx}.js` });
    });

    harness.win.cleanupAodRuntime();
});
