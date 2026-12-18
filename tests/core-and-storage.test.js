import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

function loadZenCore(extraGlobals = {}) {
    const code = fs.readFileSync(path.join(PUBLIC_DIR, 'zen-core.js'), 'utf8');
    const context = {
        console,
        Date,
        Math,
        Set,
        Array,
        Object,
        JSON,
        Number,
        String,
        Boolean,
        RegExp,
        Error,
        URL,
        Uint8Array,
        crypto: globalThis.crypto,
        ...extraGlobals
    };
    context.globalThis = context;
    vm.runInNewContext(code, context, { filename: 'zen-core.js' });
    return context.ZenCore;
}

function createMemoryStorage(seed = {}, options = {}) {
    const map = new Map(Object.entries(seed));
    return {
        _map: map,
        getItem(k) {
            if (options.throwOnRead) throw new Error('SecurityError');
            return map.has(k) ? map.get(k) : null;
        },
        setItem(k, v) {
            if (options.quotaExceeded) {
                const err = new Error('QuotaExceededError');
                err.name = 'QuotaExceededError';
                err.code = 22;
                throw err;
            }
            if (options.throwOnWrite) throw new Error('WriteError');
            map.set(k, String(v));
        },
        removeItem(k) {
            map.delete(k);
        }
    };
}

// =========================================================================
// A. SYNTAX, HTML CSP COMPLIANCE & STATIC ASSET TESTS
// =========================================================================
test('A1: All JS entrypoints pass Node syntax checks', () => {
    const files = ['server.js', 'public/zen-core.js', 'public/script.js', 'public/sw.js'];
    for (const rel of files) {
        execFileSync(process.execPath, ['--check', path.join(ROOT_DIR, rel)], { stdio: 'pipe' });
    }
});

test('A2: public/index.html contains zero inline JS event handlers (strict CSP)', () => {
    const html = fs.readFileSync(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
    const inlineEventMatches = html.match(/\son[a-z]+\s*=/gi) || [];
    assert.deepEqual(inlineEventMatches, []);
    assert.ok(html.includes('<script src="/zen-core.js"></script>'));
    assert.ok(html.includes('<script src="/script.js"></script>'));
});

test('A3: Manifest icons and bundled fonts exist on disk', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, 'manifest.json'), 'utf8'));
    assert.equal(manifest.display, 'standalone');
    assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 3);
    for (const icon of manifest.icons) {
        const iconPath = path.join(PUBLIC_DIR, icon.src.replace(/^\//, ''));
        assert.ok(fs.existsSync(iconPath), `Missing manifest icon: ${icon.src}`);
    }
    assert.ok(fs.existsSync(path.join(PUBLIC_DIR, 'Nevera-Regular.otf')));
    assert.ok(fs.existsSync(path.join(PUBLIC_DIR, 'Alexana.woff')));
});

// =========================================================================
// B. STORAGE & SCHEMA MIGRATION TESTS
// =========================================================================
test('B1: Legacy v1 localStorage keys migrate to v2 without losing preferences or packets', () => {
    const ZenCore = loadZenCore();
    const legacyStorage = createMemoryStorage({
        autai_zen_night_mode: JSON.stringify(true),
        autai_zen_glow_color: JSON.stringify('#00f0ff'),
        autai_zen_glow_btn_color: JSON.stringify('#bf5af2'),
        autai_zen_glow_palette: JSON.stringify(['#00F0FF', '#FF9F0A']),
        autai_zen_font: JSON.stringify('alexana'),
        autai_zen_offline_packets: JSON.stringify([
            {
                id: 'PKT-001',
                timestamp: '2026-02-28T06:30:00.000Z',
                time: '06:30:00 AM',
                date: '28/02/2026',
                mode: 'AMBER',
                network: 'OFFLINE',
                note: 'LEGACY_NOTE'
            }
        ]),
        autai_zen_console_history: JSON.stringify([{ text: '> help', isCmd: true }])
    });

    const mgr = ZenCore.createStorageManager(legacyStorage);
    const state = mgr.loadAndMigrate();

    assert.equal(state.schemaVersion, 2);
    assert.equal(state.migratedFrom, 1);
    assert.equal(state.nightMode, true);
    assert.equal(state.glowColor, '#00F0FF');
    assert.equal(state.glowBtnColor, '#BF5AF2');
    assert.deepEqual([...state.glowPalette], ['#00F0FF', '#FF9F0A']);
    assert.equal(state.font, 'alexana');
    assert.equal(state.packets.length, 1);
    assert.equal(state.packets[0].id, 'PKT-001');
    assert.equal(state.packets[0].status, 'STORED_LOCALLY');
    assert.equal(state.packets[0].note, 'LEGACY_NOTE');
    assert.equal(state.consoleHistory.length, 1);
    assert.equal(JSON.parse(legacyStorage.getItem('autai_zen_schema_version')), 2);
});

test('B2: Corrupted JSON and invalid field types repair gracefully with warnings', () => {
    const ZenCore = loadZenCore();
    const corruptStorage = createMemoryStorage({
        autai_zen_glow_color: '{broken-json',
        autai_zen_offline_packets: 'not-valid-json[',
        autai_zen_font: JSON.stringify('comic-sans'),
        autai_zen_glow_palette: JSON.stringify(['invalid', 123])
    });

    const mgr = ZenCore.createStorageManager(corruptStorage);
    const state = mgr.loadAndMigrate();

    assert.ok(state.warnings.includes('REPAIRED_GLOW_COLOR'));
    assert.ok(state.warnings.includes('REPAIRED_OUTBOX'));
    assert.equal(state.glowColor, ZenCore.DEFAULT_GLOW_COLOR);
    assert.equal(state.font, 'nevera');
    assert.deepEqual([...state.glowPalette], [...ZenCore.DEFAULT_GLOW_PALETTE]);
    assert.deepEqual([...state.packets], []);
});

test('B3: Unavailable storage and QuotaExceededError are handled without crashing', () => {
    const ZenCore = loadZenCore();

    const nullMgr = ZenCore.createStorageManager(null);
    const nullState = nullMgr.loadAndMigrate();
    assert.equal(nullState.storageAvailable, false);
    const failWrite = nullMgr.setPackets([]);
    assert.equal(failWrite.ok, false);
    assert.equal(failWrite.error, 'STORAGE_UNAVAILABLE');

    const quotaStorage = createMemoryStorage({}, { quotaExceeded: true });
    const quotaMgr = ZenCore.createStorageManager(quotaStorage);
    const quotaRes = quotaMgr.writeJson('test', { a: 1 });
    assert.equal(quotaRes.ok, false);
    assert.equal(quotaRes.quotaExceeded, true);
    assert.equal(quotaRes.error, 'QUOTA_EXCEEDED');
});

// =========================================================================
// C. PACKET LIFECYCLE & TELEMETRY HONESTY TESTS
// =========================================================================
test('C1: Packet IDs use unique UUIDs, prevent duplicates, and enforce bounded capacity', () => {
    const ZenCore = loadZenCore();
    let packets = [];
    const seen = new Set();

    for (let i = 0; i < 130; i++) {
        const res = ZenCore.createPacketRecord({
            time: '12:00:00 PM',
            date: '18/12/2026',
            mode: 'ZEN',
            network: 'OFFLINE',
            note: 'PKT_' + i,
            existingPackets: packets
        });
        assert.equal(res.packet.status, 'STORED_LOCALLY');
        assert.deepEqual([...res.packet.statusHistory.map((h) => h.status)], ['CREATED', 'STORED_LOCALLY']);
        assert.ok(!seen.has(res.packet.id), 'Duplicate UUID generated');
        seen.add(res.packet.id);
        packets = res.packets;
    }

    assert.equal(packets.length, ZenCore.MAX_PACKETS);
    assert.equal(packets[0].note, 'PKT_30');
    assert.equal(packets[packets.length - 1].note, 'PKT_129');
});

test('C2: Fallback UUID generator works cleanly even without global crypto', () => {
    const ZenCore = loadZenCore({ crypto: undefined });
    const a = ZenCore.generatePacketId();
    const b = ZenCore.generatePacketId();
    assert.ok(a.length >= 20);
    assert.notEqual(a, b);
});

test('C3: LatencyTracker, PacketLossDisplay, and TemperatureProvider never fabricate measurements', () => {
    const ZenCore = loadZenCore();

    assert.equal(ZenCore.getPacketLossDisplay(null), 'N/A');
    assert.equal(ZenCore.getPacketLossDisplay({ tracked: false, sent: 10, acked: 10 }), 'N/A');
    assert.equal(ZenCore.getPacketLossDisplay({ tracked: true, sent: 10, acked: 8 }), '20%');

    const tracker = ZenCore.createLatencyTracker(3);
    tracker.record(40, true, '/api/health');
    tracker.record(20, true, '/api/health');
    tracker.record(null, false, '/api/health');
    const stats = tracker.getStats();
    assert.equal(stats.mode, 'HTTP_RTT');
    assert.equal(stats.sampleCount, 3);
    assert.equal(stats.successCount, 2);
    assert.equal(stats.failCount, 1);
    assert.equal(stats.avgMs, 30);
    assert.equal(stats.minMs, 20);
    assert.equal(stats.lastMs, null);

    const temp = ZenCore.createTemperatureProvider();
    assert.deepEqual({ ...temp.getDisplay() }, { available: false, display: 'TEMP N/A', source: 'NO_SENSOR' });
    assert.equal(temp.setManualReading('abc').ok, false);
    assert.equal(temp.setManualReading(21.5, 'C').ok, true);
    assert.equal(temp.getDisplay().display, '21.5°C');
    temp.reset();
    assert.equal(temp.getDisplay().display, 'TEMP N/A');
});

// =========================================================================
// D. CLOCK FORMATTING & EXACT-SECOND SCHEDULING TESTS
// =========================================================================
test('D1: formatClockParts handles midnight, noon, AM/PM rollover and exact second alignment', () => {
    const ZenCore = loadZenCore();

    const midnight = ZenCore.formatClockParts(new Date(2026, 11, 18, 0, 5, 9));
    assert.equal(midnight.hm, '12:05');
    assert.equal(midnight.seconds, '09');
    assert.equal(midnight.period, 'AM');
    assert.equal(midnight.fullDate, '18/12/2026');

    const noon = ZenCore.formatClockParts(new Date(2026, 11, 18, 12, 30, 0));
    assert.equal(noon.hm, '12:30');
    assert.equal(noon.period, 'PM');

    const delay1 = ZenCore.msUntilNextSecond(1000.250 * 1000);
    assert.ok(delay1 >= 740 && delay1 <= 760);
    const delayBoundary = ZenCore.msUntilNextSecond(5000);
    assert.equal(delayBoundary, 1004);
});
