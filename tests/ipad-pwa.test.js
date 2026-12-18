import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

function createMockIndexedDB() {
    const stores = new Map();
    const storeNames = {
        contains: (name) => stores.has(name),
        [Symbol.iterator]: () => stores.keys()
    };
    const db = {
        objectStoreNames: storeNames,
        createObjectStore: (name, opts) => {
            if (!stores.has(name)) {
                stores.set(name, { keyPath: opts?.keyPath || 'id', data: new Map() });
            }
            return { createIndex: () => {} };
        },
        transaction: (_names, _mode) => {
            const tx = {
                error: null,
                oncomplete: null,
                onerror: null,
                onabort: null,
                abort() { if (this.onabort) this.onabort(); },
                objectStore: (storeName) => {
                    const st = stores.get(storeName);
                    return {
                        clear: () => st.data.clear(),
                        put: (val) => {
                            const key = val[st.keyPath];
                            st.data.set(key, val);
                        },
                        getAll: () => {
                            const req = { result: Array.from(st.data.values()), error: null, onsuccess: null, onerror: null };
                            queueMicrotask(() => { if (req.onsuccess) req.onsuccess(); });
                            return req;
                        }
                    };
                }
            };
            setTimeout(() => { if (tx.oncomplete) tx.oncomplete(); }, 5);
            return tx;
        }
    };

    return {
        _stores: stores,
        open: () => {
            const req = { result: db, error: null, onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null };
            queueMicrotask(() => {
                if (req.onupgradeneeded) req.onupgradeneeded({ target: { result: db } });
                if (req.onsuccess) req.onsuccess({ target: { result: db } });
            });
            return req;
        }
    };
}

function createIpadRuntimeHarness(options = {}) {
    const elementsById = new Map();
    const docListeners = new Map();
    const winListeners = new Map();
    const storageMap = new Map();
    const cssVars = new Map();
    const mockIdb = options.indexedDB !== undefined ? options.indexedDB : createMockIndexedDB();

    const makeEl = (id) => {
        const set = new Set();
        const attrs = new Map();
        const el = {
            id,
            hidden: false,
            disabled: false,
            checked: true,
            value: options.backupScopeValue || 'full',
            textContent: '',
            children: [],
            scrollTop: 0,
            scrollHeight: 100,
            classList: {
                add: (...c) => c.forEach((x) => set.add(x)),
                remove: (...c) => c.forEach((x) => set.delete(x)),
                toggle: (c, f) => {
                    if (typeof f === 'boolean') { f ? set.add(c) : set.delete(c); return f; }
                    if (set.has(c)) { set.delete(c); return false; }
                    set.add(c); return true;
                },
                contains: (c) => set.has(c)
            },
            style: { setProperty() {}, removeProperty() {} },
            appendChild(ch) { this.children.push(ch); return ch; },
            removeChild(ch) { const i = this.children.indexOf(ch); if (i >= 0) this.children.splice(i, 1); },
            setAttribute(k, v) { attrs.set(k, String(v)); },
            getAttribute(k) { return attrs.get(k) ?? null; },
            addEventListener() {},
            focus() {},
            select() {},
            click() {},
            getBoundingClientRect: () => ({ left: 0, top: 0, width: 360, height: 160 }),
            getContext: () => ({ createLinearGradient: () => ({ addColorStop() {} }), fillRect() {} }),
            parentElement: { title: '' }
        };
        if (id) elementsById.set(id, el);
        return el;
    };

    const allIds = [
        'zenLayout', 'clockGroup', 'time', 'ms-pulse', 'log', 'latLabel', 'lat', 'latUnit',
        'loss', 'temp', 'packet-pulse', 'day', 'fullDate', 'amPmLabel', 'statusDot',
        'systemStateText', 'offlineBadge', 'copyBtn', 'glowBtn', 'reloadBtn', 'sendBtn',
        'fontBtn', 'cmdBtn', 'addDeviceBtn', 'logsTrigger', 'swUpdateBanner',
        'applySwUpdateBtn', 'dismissSwUpdateBtn', 'cmdDrawer', 'closeCmdBtn',
        'importPacketsBtn', 'backupScopeSelect', 'backupNowBtn', 'restoreBackupBtn', 'openDiagBtn',
        'packetImportInput', 'backupImportInput', 'clearPacketsBtn', 'quickCmdBar',
        'consoleForm', 'consoleOutput', 'consoleInput', 'restoreModal',
        'restorePreviewSummary', 'restoreOptSettings', 'restoreOptPalette',
        'restoreOptPackets', 'restoreOptLogs', 'restoreReplaceCheck', 'confirmRestoreBtn',
        'cancelRestoreBtn', 'diagnosticsModal', 'diagnosticsList', 'exportDiagnosticsBtn',
        'refreshDiagnosticsBtn', 'closeDiagnosticsBtn', 'addDeviceModal', 'closeAddDeviceBtn',
        'offlineCacheStatus', 'appModeBadge', 'appInstallHint', 'installAppBtn', 'saveWebsiteBtn',
        'wakeLockBadge', 'wakeLockHint', 'wakeLockToggleBtn', 'reducedMotionBtn', 'glowModal',
        'closeGlowBtn', 'glowToggleBtn', 'spectrumStage', 'glowSpectrumCanvas',
        'spectrumCursor', 'glowSatSlider', 'glowSatReadout', 'glowPreviewSwatch',
        'glowHexReadout', 'applyGlowColorBtn', 'addGlowColorBtn', 'glowPaletteList',
        'glowBtnColorDot', 'glowBtnColorReadout', 'applyGlowBtnColorBtn',
        'resetGlowBtnColorBtn', 'toastNotice'
    ];
    allIds.forEach(makeEl);
    const bodyEl = makeEl('aod-body');

    const visualViewport = {
        width: options.width || 1194,
        height: options.height || 834,
        addEventListener() {}
    };

    const win = {
        location: { protocol: 'https:', origin: 'https://zen.example.com', reload() {} },
        innerWidth: visualViewport.width,
        innerHeight: visualViewport.height,
        visualViewport,
        indexedDB: mockIdb,
        navigator: {
            onLine: options.online !== undefined ? options.online : true,
            platform: 'iPad',
            userAgent: 'Mozilla/5.0 (iPad; CPU OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
            maxTouchPoints: 5,
            standalone: Boolean(options.standalone),
            wakeLock: options.wakeLock,
            clipboard: { writeText: async () => true },
            storage: { estimate: async () => ({ usage: 8192, quota: 209715200 }) }
        },
        localStorage: {
            getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
            setItem: (k, v) => storageMap.set(k, String(v))
        },
        matchMedia: (q) => ({
            matches: q.includes('standalone') ? Boolean(options.standalone) : false
        }),
        setTimeout: () => 1,
        clearTimeout: () => {},
        setInterval: () => 1,
        clearInterval: () => {},
        requestAnimationFrame: () => 1,
        cancelAnimationFrame: () => {},
        addEventListener: (t, fn) => {
            if (!winListeners.has(t)) winListeners.set(t, []);
            winListeners.get(t).push(fn);
        },
        fetch: options.fetch || (async () => ({ ok: true, status: 200 })),
        Blob: globalThis.Blob,
        URL: { createObjectURL: () => 'blob:mock', revokeObjectURL: () => {} },
        performance: { now: () => Date.now() },
        console, Date, Math, Set, Array, Object, JSON, Number, String, Boolean, RegExp, Error, Promise, Uint8Array,
        crypto: globalThis.crypto
    };
    win.window = win;
    win.globalThis = win;
    win.document = {
        readyState: 'complete',
        hidden: false,
        body: bodyEl,
        documentElement: {
            style: {
                setProperty: (k, v) => cssVars.set(k, v),
                removeProperty: (k) => cssVars.delete(k)
            }
        },
        getElementById: (id) => elementsById.get(id) || null,
        createElement: () => makeEl(),
        addEventListener: (t, fn) => {
            if (!docListeners.has(t)) docListeners.set(t, []);
            docListeners.get(t).push(fn);
        },
        dispatchEvent: (ev) => {
            (docListeners.get(ev.type) || []).forEach((fn) => fn(ev));
        }
    };

    const zenCoreCode = fs.readFileSync(path.join(PUBLIC_DIR, 'zen-core.js'), 'utf8');
    const scriptCode = fs.readFileSync(path.join(PUBLIC_DIR, 'script.js'), 'utf8');
    vm.runInNewContext(zenCoreCode, win, { filename: 'zen-core.js' });
    vm.runInNewContext(scriptCode, win, { filename: 'script.js' });

    return { win, bodyEl, elementsById, storageMap, cssVars, visualViewport, mockIdb };
}

test('iPad Phase 1: IndexedDB v2 initializes all 7 object stores and syncs palettes, diagnostics, and backup metadata', async () => {
    const h = createIpadRuntimeHarness({ online: false });
    await new Promise((r) => setTimeout(r, 25));

    const storeNames = Array.from(h.mockIdb._stores.keys()).sort();
    assert.deepEqual(storeNames, [
        'backups',
        'diagnostics',
        'logs',
        'meta',
        'packets',
        'palettes',
        'settings'
    ]);

    await h.win.exportFullBackup('palette');
    await h.win.collectLocalDiagnostics();
    await new Promise((r) => setTimeout(r, 15));

    assert.ok(h.mockIdb._stores.get('palettes').data.size >= 5);
    assert.ok(h.mockIdb._stores.get('backups').data.size >= 1);
    assert.ok(h.mockIdb._stores.get('diagnostics').data.has('latest'));
    h.win.cleanupAodRuntime();
});

test('iPad Phase 2: Packet lifecycle tracks full statusHistory & archiving/unarchiving filters', async () => {
    let acked = false;
    const h = createIpadRuntimeHarness({ online: true });
    h.win.setTransportHandler(async () => ({ ok: true, acknowledged: acked }));

    const res1 = await h.win.sendCommandPacket('SYNC_TEST');
    assert.equal(res1.packet.status, 'TRANSMITTED');
    assert.deepEqual(
        [...res1.packet.statusHistory.map((e) => e.status)],
        ['CREATED', 'STORED_LOCALLY', 'TRANSMITTED']
    );

    acked = true;
    const res2 = await h.win.sendCommandPacket('ACK_TEST');
    assert.equal(res2.packet.status, 'ACKNOWLEDGED');
    assert.deepEqual(
        [...res2.packet.statusHistory.map((e) => e.status)],
        ['CREATED', 'STORED_LOCALLY', 'ACKNOWLEDGED']
    );

    const shortId = h.win.ZenCore.formatPacketShortId(res1.packet.id);
    h.win.runTerminalCommand('packets archive ' + shortId);
    const activeDefault = h.win.ZenCore.queryPackets(
        JSON.parse(h.storageMap.get('autai_zen_offline_packets')),
        {}
    );
    assert.equal(activeDefault.length, 1);

    const archivedOnly = h.win.ZenCore.queryPackets(
        JSON.parse(h.storageMap.get('autai_zen_offline_packets')),
        { status: 'ARCHIVED' }
    );
    assert.equal(archivedOnly.length, 1);
    assert.equal(archivedOnly[0].id, res1.packet.id);

    h.win.runTerminalCommand('packets unarchive ' + shortId);
    const afterUnarchive = h.win.ZenCore.queryPackets(
        JSON.parse(h.storageMap.get('autai_zen_offline_packets')),
        {}
    );
    assert.equal(afterUnarchive.length, 2);
    h.win.cleanupAodRuntime();
});

test('iPad Phase 3: Static HTTPS origin RTT probe falls back cleanly from 404 /api/health to /manifest.json?probe=', async () => {
    const requestedUrls = [];
    const h = createIpadRuntimeHarness({
        online: true,
        fetch: async (url) => {
            requestedUrls.push(url);
            if (url.startsWith('/api/health')) {
                return { ok: false, status: 404 };
            }
            return { ok: true, status: 200 };
        }
    });

    await new Promise((r) => setTimeout(r, 15));
    assert.ok(requestedUrls[0].startsWith('/api/health'));
    assert.ok(requestedUrls[1].startsWith('/manifest.json?probe='));

    requestedUrls.length = 0;
    const second = await h.win.runSmartMatchingPulse();
    assert.equal(second.ok, true);
    assert.equal(second.endpoint, '/manifest.json');
    assert.equal(requestedUrls.length, 1);
    assert.ok(requestedUrls[0].startsWith('/manifest.json?probe='));
    h.win.cleanupAodRuntime();
});

test('iPad Phase 4: Wake Lock API & Reduced Motion manage state honestly and release on hide', async () => {
    let released = false;
    let requestCalls = 0;
    const mockSentinel = {
        released: false,
        addEventListener() {},
        release: async () => { released = true; }
    };

    const h = createIpadRuntimeHarness({
        online: false,
        wakeLock: {
            request: async (type) => {
                assert.equal(type, 'screen');
                requestCalls += 1;
                return mockSentinel;
            }
        }
    });

    const onRes = await h.win.toggleWakeLock();
    assert.equal(onRes.ok, true);
    assert.equal(onRes.active, true);
    assert.equal(requestCalls, 1);
    assert.equal(h.elementsById.get('wakeLockToggleBtn').textContent, 'WAKE LOCK: ON');
    assert.equal(h.elementsById.get('wakeLockBadge').textContent, 'ACTIVE');

    // Backgrounding releases lock cleanly; returning visible re-acquires while opted in
    h.win.document.hidden = true;
    h.win.document.dispatchEvent({ type: 'visibilitychange' });
    assert.equal(released, true);

    h.win.document.hidden = false;
    h.win.document.dispatchEvent({ type: 'visibilitychange' });
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(requestCalls, 2);

    // Cycle reduced motion auto -> reduce -> full
    const mode1 = h.win.cycleReducedMotion();
    assert.equal(mode1, 'reduce');
    assert.ok(h.bodyEl.classList.contains('reduced-motion'));
    assert.equal(h.elementsById.get('reducedMotionBtn').textContent, 'MOTION: REDUCE');

    const mode2 = h.win.cycleReducedMotion();
    assert.equal(mode2, 'full');
    assert.equal(h.bodyEl.classList.contains('reduced-motion'), false);

    // Graceful unsupported Wake Lock fallback
    const hUnsupported = createIpadRuntimeHarness({ online: false, wakeLock: undefined });
    assert.equal(hUnsupported.elementsById.get('wakeLockBadge').textContent, 'UNSUPPORTED');
    assert.equal(hUnsupported.elementsById.get('wakeLockToggleBtn').disabled, true);

    h.win.cleanupAodRuntime();
    hUnsupported.win.cleanupAodRuntime();
});

test('iPad Phase 5: Scoped backups (settings, packets, palette, logs), diagnostics export & iPad layout/CSS invariants', async () => {
    const h = createIpadRuntimeHarness({ width: 1194, height: 834, standalone: true });

    // Standalone & visualViewport keyboard-safe tracking (--vvh)
    assert.ok(h.bodyEl.classList.contains('is-standalone-pwa'));
    assert.equal(h.bodyEl.getAttribute('data-layout'), 'wide');
    assert.equal(h.cssVars.get('--vvh'), '834px');

    // Verify scoped backup output omits unselected categories
    const settingsBackup = await h.win.exportFullBackup('settings');
    assert.equal(settingsBackup.scope, 'settings');
    assert.equal(settingsBackup.filename, 'autai-zen-backup-settings.json');
    assert.equal(settingsBackup.backup.packets, undefined);
    assert.ok(settingsBackup.backup.settings.font);

    const paletteBackup = await h.win.exportFullBackup('palette');
    assert.equal(paletteBackup.scope, 'palette');
    assert.ok(Array.isArray(paletteBackup.backup.settings.glowPalette));
    assert.equal(paletteBackup.backup.settings.font, undefined);

    const diagExport = await h.win.exportDiagnosticsJson();
    assert.equal(diagExport.ok, true);
    assert.equal(diagExport.diagnostics.standaloneMode, true);

    // Verify CSS touch targets (>= 44px) & dynamic viewport fallback stack
    const css = fs.readFileSync(path.join(PUBLIC_DIR, 'style.css'), 'utf8');
    assert.ok(css.includes('100svh'));
    assert.ok(css.includes('100dvh'));
    assert.ok(css.includes('min-height: 44px'));
    assert.ok(css.includes('var(--vvh, 100dvh)'));
    assert.ok(css.includes('env(safe-area-inset-bottom)'));

    h.win.cleanupAodRuntime();
});
