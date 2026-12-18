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

function loadZenCore() {
    const code = fs.readFileSync(path.join(PUBLIC_DIR, 'zen-core.js'), 'utf8');
    const context = {
        console, Date, Math, Set, Array, Object, JSON, Number, String,
        Boolean, RegExp, Error, URL, Uint8Array, Promise,
        crypto: globalThis.crypto
    };
    context.globalThis = context;
    vm.runInNewContext(code, context, { filename: 'zen-core.js' });
    return context.ZenCore;
}

function createMockIndexedDB() {
    const stores = new Map();
    const storeNames = {
        contains: (name) => stores.has(name)
    };
    const db = {
        objectStoreNames: storeNames,
        createObjectStore: (name, opts) => {
            if (!stores.has(name)) {
                stores.set(name, { keyPath: opts?.keyPath || 'id', data: new Map() });
            }
            return { createIndex: () => {} };
        },
        transaction: (names, _mode) => {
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

// =========================================================================
// LOCAL PHASE A: SERVER DIAGNOSTICS & PURE LOCAL ASSETS
// =========================================================================
test('Local Phase A: /api/diagnostics reports local asset readiness and pure-local font CSP', async () => {
    const app = createApp();
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

    try {
        const { port } = server.address();
        const res = await fetch(`http://127.0.0.1:${port}/api/diagnostics`);
        assert.equal(res.status, 200);
        const body = await res.json();
        assert.equal(body.localServer, true);
        assert.equal(body.offlineCapable, true);
        assert.equal(body.assets.ready, true);
        assert.equal(res.headers.get('content-security-policy')?.includes("font-src 'self' data:"), true);
    } finally {
        await new Promise((resolve) => server.close(resolve));
    }
});

test('Local Phase F: CSS uses strictly local bundled fonts with zero remote CDN dependency', () => {
    const css = fs.readFileSync(path.join(PUBLIC_DIR, 'style.css'), 'utf8');
    assert.equal(css.includes('fonts.cdnfonts.com'), false);
    assert.ok(css.includes("url('/Nevera-Regular.otf')"));
    assert.ok(css.includes("url('/Alexana.woff')"));
});

// =========================================================================
// LOCAL PHASE B: INDEXEDDB PERSISTENCE & SAFE UPGRADE MIGRATION
// =========================================================================
test('Local Phase B: IndexedDB hydrates and merges localStorage state without data loss', async () => {
    const ZenCore = loadZenCore();
    const mockIdb = createMockIndexedDB();
    const idbMgr = ZenCore.createIndexedDbManager(mockIdb);

    const localState = {
        nightMode: true,
        glowColor: '#00F0FF',
        glowBtnColor: '#FF375F',
        glowPalette: ['#00F0FF', '#FF9F0A'],
        font: 'alexana',
        packets: [
            { id: 'LOCAL-1', timestamp: '2026-12-18T00:00:00.000Z', time: '12:00:00 AM', date: '18/12/2026', mode: 'AMBER', network: 'OFFLINE', status: 'LOCAL_ONLY', note: 'FIRST' }
        ],
        consoleHistory: [{ text: '> status', isCmd: true }],
        telemetryConfig: { endpoint: '/api/health', timeoutMs: 2500 },
        tempConfig: { mode: 'unavailable', value: null, unit: 'C', label: 'NONE' }
    };

    const syncRes = await idbMgr.hydrateAndSyncWithLocalState(localState);
    assert.equal(syncRes.ok, true);
    assert.equal(syncRes.usedFallback, false);
    assert.equal(syncRes.state.packets.length, 1);
    assert.equal(syncRes.state.packets[0].type, 'SNAPSHOT');

    const storedPkts = await idbMgr.getPackets();
    assert.equal(storedPkts.length, 1);
    assert.equal(storedPkts[0].id, 'LOCAL-1');
    assert.equal(storedPkts[0].validation.valid, true);
});

// =========================================================================
// LOCAL PHASE D: LOCAL PACKET ENGINE (CRUD, SEARCH, FILTER, DELETE)
// =========================================================================
test('Local Phase D: Packet Engine supports structured payload, search, filter, and confirmed delete', () => {
    const ZenCore = loadZenCore();
    const p1 = ZenCore.createPacketRecord({ note: 'BATTERY_CHECK', type: 'NOTE', existingPackets: [] });
    const p2 = ZenCore.createPacketRecord({ note: 'MIDNIGHT_SYNC', type: 'SNAPSHOT', existingPackets: p1.packets });
    const all = p2.packets.map((pkt, idx) => idx === 1 ? { ...pkt, status: 'EXPORTED' } : pkt);

    assert.equal(all[0].payload.note, 'BATTERY_CHECK');
    assert.equal(all[0].validation.valid, true);
    assert.equal(all[0].exportInfo.exportCount, 0);

    const searchMatches = ZenCore.queryPackets(all, { search: 'midnight' });
    assert.equal(searchMatches.length, 1);
    assert.equal(searchMatches[0].id, all[1].id);

    const filterMatches = ZenCore.queryPackets(all, { status: 'EXPORTED' });
    assert.equal(filterMatches.length, 1);

    const delMiss = ZenCore.deletePacketFromList(all, 'nonexistent-id');
    assert.equal(delMiss.ok, false);

    const delOk = ZenCore.deletePacketFromList(all, ZenCore.formatPacketShortId(all[0].id));
    assert.equal(delOk.ok, true);
    assert.equal(delOk.packets.length, 1);
    assert.equal(delOk.packets[0].id, all[1].id);
});

// =========================================================================
// LOCAL PHASE E: FULL BACKUP, PREVIEW, SECURITY & SELECTIVE RESTORE
// =========================================================================
test('Local Phase E: Backup creation, validation preview, prototype protection, and selective merge/replace', () => {
    const ZenCore = loadZenCore();
    const existingPkt = ZenCore.createPacketRecord({ note: 'EXISTING', existingPackets: [] }).packet;
    const newPkt = ZenCore.createPacketRecord({ note: 'FROM_BACKUP', existingPackets: [existingPkt] }).packet;

    const backup = ZenCore.createBackupPayload({
        nightMode: true,
        glowColor: '#BF5AF2',
        glowBtnColor: '',
        glowPalette: ['#BF5AF2', '#34C759'],
        font: 'alexana',
        packets: [existingPkt, newPkt],
        consoleHistory: [{ text: '> backup', isCmd: true }],
        sourceProtocol: 'https:'
    });

    assert.equal(backup.schema, 'autai-zen-backup');
    assert.equal(backup.schemaVersion, 2);

    const evilBackup = '{"__proto__":{"polluted":true},"schema":"autai-zen-backup","packets":[]}';
    assert.equal(ZenCore.parseAndPreviewBackup(evilBackup, [existingPkt]).ok, false);

    const previewRes = ZenCore.parseAndPreviewBackup(JSON.stringify(backup), [existingPkt]);
    assert.equal(previewRes.ok, true);
    assert.equal(previewRes.preview.integrityVerified, true);
    assert.equal(previewRes.preview.packetCount, 2);
    assert.equal(previewRes.preview.newPacketsCount, 1);
    assert.equal(previewRes.preview.duplicatePacketsCount, 1);

    const tamperedBackup = Object.assign({}, backup, {
        packets: [existingPkt]
    });
    const tamperedPreview = ZenCore.parseAndPreviewBackup(JSON.stringify(tamperedBackup), [existingPkt]);
    assert.equal(tamperedPreview.ok, true);
    assert.equal(tamperedPreview.preview.integrityVerified, false);
    assert.ok(tamperedPreview.preview.warnings.includes('INTEGRITY_MISMATCH'));

    // Selective merge restoring ONLY packets, preserving existing settings/font
    const currentState = {
        nightMode: false,
        glowColor: '#FF9F0A',
        glowBtnColor: '',
        glowPalette: ['#FF9F0A'],
        font: 'nevera'
    };
    const applied = ZenCore.applyBackupSelection({
        currentState,
        currentPackets: [existingPkt],
        currentLogs: [],
        backupData: previewRes.data,
        selection: { settings: false, palette: false, packets: true, logs: false },
        mode: 'merge'
    });

    assert.equal(applied.state.font, 'nevera');
    assert.equal(applied.state.glowColor, '#FF9F0A');
    assert.equal(applied.packets.length, 2);
});

// =========================================================================
// LOCAL PHASES C, G & I: TERMINAL LOCAL COMMANDS, FILE FALLBACK & DIAGNOSTICS
// =========================================================================
test('Local Phases C, G & I: Full script.js runtime executes local commands, diagnostics, and file fallback restore', async () => {
    const ZenCore = loadZenCore();
    const mockIdb = createMockIndexedDB();
    const elementsById = new Map();
    const storageMap = new Map();

    const makeEl = (id) => {
        const set = new Set();
        const el = {
            id,
            hidden: false,
            disabled: false,
            checked: true,
            value: '',
            textContent: '',
            children: [],
            scrollTop: 0,
            scrollHeight: 100,
            classList: {
                add: (...c) => c.forEach((x) => set.add(x)),
                remove: (...c) => c.forEach((x) => set.delete(x)),
                toggle: (c, f) => { if (typeof f === 'boolean') { f ? set.add(c) : set.delete(c); return f; } set.has(c) ? set.delete(c) : set.add(c); },
                contains: (c) => set.has(c)
            },
            style: { setProperty() {}, removeProperty() {} },
            appendChild(ch) { this.children.push(ch); return ch; },
            removeChild(ch) { const i = this.children.indexOf(ch); if (i >= 0) this.children.splice(i, 1); },
            setAttribute() {},
            getAttribute() { return 'wide'; },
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
        'importPacketsBtn', 'backupNowBtn', 'restoreBackupBtn', 'openDiagBtn',
        'packetImportInput', 'backupImportInput', 'clearPacketsBtn', 'quickCmdBar',
        'consoleForm', 'consoleOutput', 'consoleInput', 'restoreModal',
        'restorePreviewSummary', 'restoreOptSettings', 'restoreOptPalette',
        'restoreOptPackets', 'restoreOptLogs', 'restoreReplaceCheck', 'confirmRestoreBtn',
        'cancelRestoreBtn', 'diagnosticsModal', 'diagnosticsList', 'refreshDiagnosticsBtn',
        'closeDiagnosticsBtn', 'addDeviceModal', 'closeAddDeviceBtn', 'offlineCacheStatus',
        'appModeBadge', 'appInstallHint', 'installAppBtn', 'saveWebsiteBtn', 'glowModal',
        'closeGlowBtn', 'glowToggleBtn', 'spectrumStage', 'glowSpectrumCanvas',
        'spectrumCursor', 'glowSatSlider', 'glowSatReadout', 'glowPreviewSwatch',
        'glowHexReadout', 'applyGlowColorBtn', 'addGlowColorBtn', 'glowPaletteList',
        'glowBtnColorDot', 'glowBtnColorReadout', 'applyGlowBtnColorBtn',
        'resetGlowBtnColorBtn', 'backupScopeSelect', 'persistStorageBtn', 'exportDiagnosticsBtn',
        'wakeLockToggleBtn', 'reducedMotionBtn', 'clockFormatBtn', 'telemetryToggleBtn',
        'wakeLockBadge', 'wakeLockHint', 'toastNotice'
    ];
    allIds.forEach(makeEl);
    const bodyEl = makeEl('aod-body');

    const win = {
        location: { protocol: 'http:', origin: 'http://127.0.0.1:3000', reload() {} },
        innerWidth: 1024,
        innerHeight: 768,
        indexedDB: mockIdb,
        navigator: {
            onLine: false,
            platform: 'iPadOS',
            userAgent: 'TestBrowser',
            maxTouchPoints: 5,
            clipboard: { writeText: async () => true },
            storage: { estimate: async () => ({ usage: 4096, quota: 104857600 }) }
        },
        localStorage: {
            getItem: (k) => storageMap.has(k) ? storageMap.get(k) : null,
            setItem: (k, v) => storageMap.set(k, String(v))
        },
        matchMedia: () => ({ matches: false }),
        setTimeout: (fn) => 1,
        clearTimeout: () => {},
        setInterval: () => 1,
        clearInterval: () => {},
        requestAnimationFrame: () => 1,
        cancelAnimationFrame: () => {},
        addEventListener: () => {},
        Blob: globalThis.Blob,
        URL: { createObjectURL: () => 'blob:mock', revokeObjectURL: () => {} },
        performance: { now: () => Date.now() },
        console, Date, Math, Set, Array, Object, JSON, Number, String, Boolean, RegExp, Error, Promise, Uint8Array,
        crypto: globalThis.crypto,
        ZenCore
    };
    win.window = win;
    win.globalThis = win;
    win.document = {
        readyState: 'complete',
        hidden: false,
        body: bodyEl,
        documentElement: { style: { setProperty() {}, removeProperty() {} } },
        getElementById: (id) => elementsById.get(id) || null,
        createElement: (tag) => makeEl(),
        addEventListener: () => {}
    };

    const zenCoreCode = fs.readFileSync(path.join(PUBLIC_DIR, 'zen-core.js'), 'utf8');
    const scriptCode = fs.readFileSync(path.join(PUBLIC_DIR, 'script.js'), 'utf8');
    vm.runInNewContext(zenCoreCode, win, { filename: 'zen-core.js' });
    vm.runInNewContext(scriptCode, win, { filename: 'script.js' });

    await new Promise((r) => setTimeout(r, 20));

    const outEl = elementsById.get('consoleOutput');
    const lastOut = () => outEl.children[outEl.children.length - 1]?.textContent || '';

    win.runTerminalCommand('version');
    assert.ok(lastOut().includes('v2.1.0'));

    win.runTerminalCommand('clock');
    assert.ok(lastOut().includes('LOCAL CLOCK:'));

    win.runTerminalCommand('storage');
    assert.ok(lastOut().includes('AutaiZenDB v2'));

    win.runTerminalCommand('offline');
    assert.ok(lastOut().includes('LOCAL_BUNDLED'));

    win.runTerminalCommand('note local_phase_test_payload');
    await new Promise((r) => setTimeout(r, 15));

    win.runTerminalCommand('packets search local_phase_test_payload');
    assert.ok(outEl.children.some((c) => c.textContent.includes('FOUND 1 PACKETS')));

    const backupRes = await win.exportFullBackup();
    assert.equal(backupRes.ok, true);
    assert.equal(backupRes.method, 'blob-download');

    const diag = await win.collectLocalDiagnostics();
    assert.equal(diag.appVersion, '2.1.0');
    assert.equal(diag.indexedDbAvailable, true);
    assert.equal(diag.localStorageAvailable, true);
    assert.equal(diag.totalPackets, 1);
    assert.equal(diag.pendingLocalPackets, 1);
    assert.equal(diag.runtimeStatus, 'HEALTHY_LOCAL_READY');

    win.cleanupAodRuntime();
});

