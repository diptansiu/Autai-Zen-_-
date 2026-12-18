/**
 * AUTAI-_- ZEN AOD: UNIVERSAL CORE ENGINE
 * Shared pure logic for IndexedDB v2 + LocalStorage persistence, schema migrations,
 * local packet engine (with full lifecycle states & archiving), scoped backup/restore,
 * clock scheduling, honest telemetry, and security validation.
 * Runs cleanly in iPadOS Safari/PWA, file:// standalone HTML, and Node.js tests.
 */
(function(root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    }
    root.ZenCore = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function() {
    'use strict';

    const APP_VERSION = '2.1.0';
    const SCHEMA_VERSION = 2;
    const IDB_NAME = 'AutaiZenDB';
    const IDB_VERSION = 2;
    const MAX_PACKETS = 100;
    const MAX_IDB_PACKETS = 1000;
    const MAX_CONSOLE_HISTORY = 80;
    const MAX_LATENCY_SAMPLES = 20;
    const MAX_PALETTE_COLORS = 24;
    const DEFAULT_GLOW_COLOR = '#FF9F0A';
    const DEFAULT_GLOW_PALETTE = ['#FF9F0A', '#34C759', '#00F0FF', '#BF5AF2', '#FF375F'];
    const VALID_FONTS = ['nevera', 'alexana'];
    const VALID_CLOCK_FORMATS = ['12h', '24h'];
    const VALID_MOTION_MODES = ['auto', 'reduce', 'full'];
    const PACKET_STATUSES = [
        'CREATED',
        'LOCAL_ONLY',
        'STORED_LOCALLY',
        'EXPORTED',
        'SHARED',
        'TRANSMITTED',
        'ACKNOWLEDGED'
    ];
    const PACKET_TYPES = ['SNAPSHOT', 'NOTE', 'COMMAND', 'SYSTEM'];
    const BACKUP_SCOPES = ['full', 'settings', 'packets', 'palette', 'logs'];
    const DEFAULT_HEALTH_ENDPOINT = '/api/health';
    const STATIC_HEALTH_ENDPOINT = '/manifest.json';

    const STORAGE_KEYS = {
        SCHEMA_VERSION: 'autai_zen_schema_version',
        NIGHT_MODE: 'autai_zen_night_mode',
        GLOW_COLOR: 'autai_zen_glow_color',
        GLOW_BTN_COLOR: 'autai_zen_glow_btn_color',
        GLOW_PALETTE: 'autai_zen_glow_palette',
        FONT: 'autai_zen_font',
        CLOCK_FORMAT: 'autai_zen_clock_format',
        REDUCED_MOTION: 'autai_zen_reduced_motion',
        WAKE_LOCK_ENABLED: 'autai_zen_wake_lock',
        OUTBOX: 'autai_zen_offline_packets',
        CONSOLE_HISTORY: 'autai_zen_console_history',
        TELEMETRY_CONFIG: 'autai_zen_telemetry_config',
        TEMP_CONFIG: 'autai_zen_temp_config',
        LAST_BACKUP_AT: 'autai_zen_last_backup_at',
        LAST_INIT_AT: 'autai_zen_last_init_at'
    };

    const sanitizeText = function(value, maxLen) {
        const limit = typeof maxLen === 'number' && maxLen > 0 ? maxLen : 240;
        const cleaned = String(value == null ? '' : value)
            .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
            .trim();
        return cleaned.length > limit ? cleaned.slice(0, limit) : cleaned;
    };

    const normalizeHexColor = function(hex) {
        const clean = String(hex || '').trim().toUpperCase();
        return /^#[0-9A-F]{6}$/.test(clean) ? clean : null;
    };

    const hexToRgb = function(hex) {
        const clean = normalizeHexColor(hex) || DEFAULT_GLOW_COLOR;
        return {
            r: parseInt(clean.slice(1, 3), 16),
            g: parseInt(clean.slice(3, 5), 16),
            b: parseInt(clean.slice(5, 7), 16)
        };
    };

    const rgbToHsl = function(r, g, b) {
        r /= 255;
        g /= 255;
        b /= 255;
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        let h = 0;
        let s = 0;
        const l = (max + min) / 2;
        if (max !== min) {
            const d = max - min;
            s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
            switch (max) {
                case r: h = (g - b) / d + (g < b ? 6 : 0); break;
                case g: h = (b - r) / d + 2; break;
                case b: h = (r - g) / d + 4; break;
            }
            h *= 60;
        }
        return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
    };

    const hslToHex = function(h, s, l) {
        const hue = ((Number(h) % 360) + 360) % 360;
        const sat = Math.max(0, Math.min(100, Number(s))) / 100;
        const light = Math.max(0, Math.min(100, Number(l))) / 100;
        const c = (1 - Math.abs(2 * light - 1)) * sat;
        const x = c * (1 - Math.abs((hue / 60) % 2 - 1));
        const m = light - c / 2;
        let r = 0, g = 0, b = 0;
        if (hue < 60) { r = c; g = x; }
        else if (hue < 120) { r = x; g = c; }
        else if (hue < 180) { g = c; b = x; }
        else if (hue < 240) { g = x; b = c; }
        else if (hue < 300) { r = x; b = c; }
        else { r = c; b = x; }
        const toHex = function(n) {
            return Math.round((n + m) * 255).toString(16).padStart(2, '0').toUpperCase();
        };
        return '#' + toHex(r) + toHex(g) + toHex(b);
    };

    const validateHttpUrl = function(rawUrl, allowRelative) {
        const trimmed = String(rawUrl || '').trim();
        if (!trimmed) {
            return { valid: false, url: null, reason: 'EMPTY_URL' };
        }
        if (/[\u0000-\u001F\u007F\\]/.test(trimmed)) {
            return { valid: false, url: null, reason: 'UNSAFE_CHARACTERS' };
        }
        if (allowRelative && trimmed.startsWith('/') && !trimmed.startsWith('//')) {
            return { valid: true, url: trimmed, reason: null };
        }
        try {
            const parsed = new URL(trimmed);
            if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
                return { valid: false, url: null, reason: 'DISALLOWED_PROTOCOL' };
            }
            return { valid: true, url: parsed.toString(), reason: null };
        } catch (err) {
            return { valid: false, url: null, reason: 'MALFORMED_URL' };
        }
    };

    const hasDangerousKeys = function(value, seen) {
        if (!value || typeof value !== 'object') return false;
        const visited = seen || new Set();
        if (visited.has(value)) return false;
        visited.add(value);

        if (Array.isArray(value)) {
            for (let i = 0; i < value.length; i++) {
                if (hasDangerousKeys(value[i], visited)) return true;
            }
            return false;
        }

        const keys = Object.keys(value);
        for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
                return true;
            }
            if (hasDangerousKeys(value[key], visited)) {
                return true;
            }
        }
        return false;
    };

    const computeFnv1aChecksum = function(input) {
        const str = typeof input === 'string' ? input : JSON.stringify(input || '');
        let hash = 0x811c9dc5;
        for (let i = 0; i < str.length; i++) {
            hash ^= str.charCodeAt(i);
            hash = Math.imul(hash, 0x01000193);
        }
        return (hash >>> 0).toString(16).padStart(8, '0').toUpperCase();
    };

    const parseJsonSafely = function(rawText) {
        if (typeof rawText !== 'string') {
            return { ok: false, value: null, error: 'INVALID_JSON_INPUT' };
        }
        try {
            const parsed = JSON.parse(rawText, function(key, val) {
                if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
                    throw new Error('UNSAFE_KEY');
                }
                return val;
            });
            return { ok: true, value: parsed, error: null };
        } catch (err) {
            return { ok: false, value: null, error: err && err.message ? err.message : 'PARSE_ERROR' };
        }
    };

    const generatePacketId = function() {
        const cryptoObj = typeof globalThis !== 'undefined' ? globalThis.crypto : null;
        if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
            return cryptoObj.randomUUID();
        }
        if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
            const bytes = new Uint8Array(16);
            cryptoObj.getRandomValues(bytes);
            bytes[6] = (bytes[6] & 0x0f) | 0x40;
            bytes[8] = (bytes[8] & 0x3f) | 0x80;
            const hex = Array.from(bytes, function(b) {
                return b.toString(16).padStart(2, '0');
            }).join('');
            return (
                hex.slice(0, 8) + '-' +
                hex.slice(8, 12) + '-' +
                hex.slice(12, 16) + '-' +
                hex.slice(16, 20) + '-' +
                hex.slice(20, 32)
            );
        }
        const nowPart = Date.now().toString(16).padStart(12, '0').slice(-12);
        const randA = Math.floor(Math.random() * 0x100000000).toString(16).padStart(8, '0');
        const randB = Math.floor(Math.random() * 0x10000).toString(16).padStart(4, '0');
        const randC = (0x4000 | Math.floor(Math.random() * 0x1000)).toString(16).padStart(4, '0');
        const randD = (0x8000 | Math.floor(Math.random() * 0x4000)).toString(16).padStart(4, '0');
        return randA + '-' + randB + '-' + randC + '-' + randD + '-' + nowPart;
    };

    const formatPacketShortId = function(id) {
        const clean = sanitizeText(id, 64);
        if (!clean) return 'UNKNOWN';
        if (clean.length <= 12) return clean.toUpperCase();
        return clean.slice(0, 8).toUpperCase();
    };

    const normalizePacket = function(raw, fallbackDate) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
            return null;
        }
        const id = sanitizeText(raw.id, 64) || generatePacketId();
        const tsCandidate = typeof raw.timestamp === 'string' ? Date.parse(raw.timestamp) : NaN;
        const timestamp = Number.isFinite(tsCandidate)
            ? new Date(tsCandidate).toISOString()
            : (fallbackDate || new Date()).toISOString();

        const rawPayload = raw.payload && typeof raw.payload === 'object' ? raw.payload : {};
        const mode = (raw.mode === 'AMBER' || raw.mode === 'GLOW' || rawPayload.mode === 'AMBER') ? 'AMBER' : 'ZEN';
        const network = (raw.network === 'ONLINE' || rawPayload.network === 'ONLINE') ? 'ONLINE' : 'OFFLINE';
        const status = PACKET_STATUSES.includes(raw.status) ? raw.status : 'STORED_LOCALLY';
        const type = PACKET_TYPES.includes(raw.type) ? raw.type : 'SNAPSHOT';
        const time = sanitizeText(raw.time || rawPayload.time, 32) || '00:00:00 AM';
        const date = sanitizeText(raw.date || rawPayload.date, 32) || '';
        const note = sanitizeText(raw.note || rawPayload.note, 240) || 'ZEN_SNAPSHOT';
        const font = VALID_FONTS.includes(rawPayload.font) ? rawPayload.font : (VALID_FONTS.includes(raw.font) ? raw.font : 'nevera');
        const glowColor = normalizeHexColor(rawPayload.glowColor || raw.glowColor) || DEFAULT_GLOW_COLOR;

        const exportInfoRaw = raw.exportInfo && typeof raw.exportInfo === 'object' ? raw.exportInfo : {};
        const exportCount = Number.isFinite(Number(exportInfoRaw.exportCount)) ? Math.max(0, Math.round(Number(exportInfoRaw.exportCount))) : 0;
        const lastExportedAt = typeof exportInfoRaw.lastExportedAt === 'string' && Number.isFinite(Date.parse(exportInfoRaw.lastExportedAt))
            ? new Date(Date.parse(exportInfoRaw.lastExportedAt)).toISOString()
            : (typeof raw.exportedAt === 'string' && Number.isFinite(Date.parse(raw.exportedAt))
                ? new Date(Date.parse(raw.exportedAt)).toISOString()
                : null);

        const validationRaw = raw.validation && typeof raw.validation === 'object' ? raw.validation : {};
        const validation = {
            valid: validationRaw.valid !== false,
            checkedAt: typeof validationRaw.checkedAt === 'string' ? validationRaw.checkedAt : timestamp,
            schemaVersion: SCHEMA_VERSION
        };

        const rawHistory = Array.isArray(raw.statusHistory) ? raw.statusHistory : [];
        const statusHistory = rawHistory
            .filter(function(h) { return h && typeof h === 'object' && PACKET_STATUSES.includes(h.status); })
            .slice(-12)
            .map(function(h) {
                return { status: h.status, at: sanitizeText(h.at || timestamp, 40) };
            });

        if (statusHistory.length === 0) {
            statusHistory.push({ status: 'CREATED', at: timestamp });
            if (status !== 'CREATED') {
                statusHistory.push({ status: status, at: timestamp });
            }
        }

        const normalized = {
            id: id,
            timestamp: timestamp,
            type: type,
            time: time,
            date: date,
            mode: mode,
            network: network,
            status: status,
            archived: Boolean(raw.archived),
            note: note,
            payload: {
                time: time,
                date: date,
                mode: mode,
                network: network,
                note: note,
                font: font,
                glowColor: glowColor
            },
            validation: validation,
            statusHistory: statusHistory,
            exportInfo: {
                exportCount: exportCount || (lastExportedAt ? 1 : 0),
                lastExportedAt: lastExportedAt
            }
        };

        if (lastExportedAt) {
            normalized.exportedAt = lastExportedAt;
        }
        if (typeof raw.transmittedAt === 'string' && Number.isFinite(Date.parse(raw.transmittedAt))) {
            normalized.transmittedAt = new Date(Date.parse(raw.transmittedAt)).toISOString();
        }
        if (typeof raw.acknowledgedAt === 'string' && Number.isFinite(Date.parse(raw.acknowledgedAt))) {
            normalized.acknowledgedAt = new Date(Date.parse(raw.acknowledgedAt)).toISOString();
        }
        return normalized;
    };

    const appendPacketStatusHistory = function(packet, nextStatus, extraFields) {
        const nowIso = new Date().toISOString();
        const history = Array.isArray(packet.statusHistory) ? packet.statusHistory.slice(-11) : [];
        history.push({ status: nextStatus, at: nowIso });
        return Object.assign({}, packet, {
            status: nextStatus,
            statusHistory: history
        }, extraFields || {});
    };

    const deduplicatePackets = function(list, maxLimit) {
        if (!Array.isArray(list)) return [];
        const cap = typeof maxLimit === 'number' && maxLimit > 0 ? maxLimit : MAX_PACKETS;
        const seen = new Set();
        const result = [];
        for (let i = 0; i < list.length; i++) {
            const normalized = normalizePacket(list[i]);
            if (!normalized) continue;
            if (seen.has(normalized.id)) continue;
            seen.add(normalized.id);
            result.push(normalized);
        }
        result.sort(function(a, b) {
            return Date.parse(a.timestamp) - Date.parse(b.timestamp);
        });
        if (result.length > cap) {
            return result.slice(result.length - cap);
        }
        return result;
    };

    const createPacketRecord = function(options) {
        const opts = options || {};
        const existing = Array.isArray(opts.existingPackets) ? opts.existingPackets : [];
        const cap = typeof opts.maxLimit === 'number' && opts.maxLimit > 0 ? opts.maxLimit : MAX_PACKETS;
        const existingIds = new Set(existing.map(function(p) { return p && p.id; }));

        let id = generatePacketId();
        let guard = 0;
        while (existingIds.has(id) && guard < 10) {
            id = generatePacketId();
            guard += 1;
        }
        if (existingIds.has(id)) {
            id = id + '-' + Date.now().toString(36);
        }

        const nowIso = opts.timestamp || new Date().toISOString();
        const noteText = sanitizeText(opts.note, 240) || 'ZEN_SNAPSHOT';
        const packetType = PACKET_TYPES.includes(opts.type)
            ? opts.type
            : (opts.note && opts.note !== 'ZEN_SNAPSHOT' ? 'NOTE' : 'SNAPSHOT');

        const packet = normalizePacket({
            id: id,
            timestamp: nowIso,
            type: packetType,
            time: opts.time || '00:00:00 AM',
            date: opts.date || '',
            mode: opts.mode || 'ZEN',
            network: opts.network || 'OFFLINE',
            status: 'STORED_LOCALLY',
            archived: false,
            note: noteText,
            statusHistory: [
                { status: 'CREATED', at: nowIso },
                { status: 'STORED_LOCALLY', at: nowIso }
            ],
            payload: {
                time: opts.time || '00:00:00 AM',
                date: opts.date || '',
                mode: opts.mode || 'ZEN',
                network: opts.network || 'OFFLINE',
                note: noteText,
                font: opts.font || 'nevera',
                glowColor: opts.glowColor || DEFAULT_GLOW_COLOR
            }
        });

        const nextPackets = existing.concat([packet]);
        if (nextPackets.length > cap) {
            nextPackets.splice(0, nextPackets.length - cap);
        }
        return {
            packet: packet,
            packets: nextPackets
        };
    };

    const queryPackets = function(packets, criteria) {
        const list = Array.isArray(packets) ? packets : [];
        const opts = criteria || {};
        const search = sanitizeText(opts.search, 100).toLowerCase();
        const statusFilter = opts.status ? String(opts.status).toUpperCase() : '';
        const typeFilter = opts.type ? String(opts.type).toUpperCase() : '';
        const includeArchived = Boolean(opts.includeArchived);

        return list.filter(function(pkt) {
            if (!pkt) return false;
            if (statusFilter === 'ARCHIVED') {
                if (!pkt.archived) return false;
            } else {
                if (!includeArchived && pkt.archived) return false;
                if (statusFilter && String(pkt.status).toUpperCase() !== statusFilter) return false;
            }
            if (typeFilter && String(pkt.type).toUpperCase() !== typeFilter) return false;
            if (search) {
                const hay = [
                    pkt.id,
                    formatPacketShortId(pkt.id),
                    pkt.note,
                    pkt.type,
                    pkt.status,
                    pkt.date,
                    pkt.time
                ].join(' ').toLowerCase();
                if (!hay.includes(search)) return false;
            }
            return true;
        });
    };

    const findPacketIndex = function(packets, idOrShortId) {
        const needle = sanitizeText(idOrShortId, 64).toLowerCase();
        if (!needle || !Array.isArray(packets)) return -1;
        return packets.findIndex(function(p) {
            if (!p || !p.id) return false;
            return p.id.toLowerCase() === needle ||
                   formatPacketShortId(p.id).toLowerCase() === needle;
        });
    };

    const setPacketArchivedInList = function(packets, idOrShortId, archived) {
        const list = Array.isArray(packets) ? packets.slice() : [];
        const idx = findPacketIndex(list, idOrShortId);
        if (idx === -1) {
            return { ok: false, error: 'PACKET_NOT_FOUND', packet: null, packets: list };
        }
        list[idx] = Object.assign({}, list[idx], { archived: Boolean(archived) });
        return { ok: true, error: null, packet: list[idx], packets: list };
    };

    const deletePacketFromList = function(packets, idOrShortId) {
        const list = Array.isArray(packets) ? packets.slice() : [];
        const idx = findPacketIndex(list, idOrShortId);
        if (idx === -1) {
            return { ok: false, error: 'PACKET_NOT_FOUND', removed: null, packets: list };
        }
        const removed = list.splice(idx, 1)[0];
        return { ok: true, error: null, removed: removed, packets: list };
    };

    const sanitizeImportedPacketsPayload = function(rawInput, existingPackets, maxLimit) {
        const cap = typeof maxLimit === 'number' && maxLimit > 0 ? maxLimit : MAX_PACKETS;
        let parsedPayload = rawInput;
        if (typeof rawInput === 'string') {
            if (rawInput.length > 1024 * 1024) {
                return { ok: false, error: 'IMPORT_PAYLOAD_TOO_LARGE', packets: existingPackets || [], added: 0, skippedDuplicates: 0 };
            }
            const parsedRes = parseJsonSafely(rawInput);
            if (!parsedRes.ok) {
                return { ok: false, error: 'INVALID_JSON', packets: existingPackets || [], added: 0, skippedDuplicates: 0 };
            }
            parsedPayload = parsedRes.value;
        }

        if (!parsedPayload || typeof parsedPayload !== 'object' || hasDangerousKeys(parsedPayload)) {
            return { ok: false, error: 'UNSAFE_OR_INVALID_SCHEMA', packets: existingPackets || [], added: 0, skippedDuplicates: 0 };
        }

        const rawList = Array.isArray(parsedPayload)
            ? parsedPayload
            : (Array.isArray(parsedPayload.packets) ? parsedPayload.packets : null);

        if (!rawList) {
            return { ok: false, error: 'MISSING_PACKETS_ARRAY', packets: existingPackets || [], added: 0, skippedDuplicates: 0 };
        }

        if (rawList.length > MAX_IDB_PACKETS) {
            return { ok: false, error: 'TOO_MANY_PACKETS', packets: existingPackets || [], added: 0, skippedDuplicates: 0 };
        }

        const base = deduplicatePackets(existingPackets || [], cap);
        const seenIds = new Set(base.map(function(p) { return p.id; }));
        let added = 0;
        let skippedDuplicates = 0;
        let invalidCount = 0;

        for (let i = 0; i < rawList.length; i++) {
            const candidate = rawList[i];
            if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
                invalidCount += 1;
                continue;
            }
            if (!candidate.id || typeof candidate.id !== 'string') {
                invalidCount += 1;
                continue;
            }
            const cleanId = sanitizeText(candidate.id, 64);
            if (seenIds.has(cleanId)) {
                skippedDuplicates += 1;
                continue;
            }
            const normalized = normalizePacket(candidate);
            if (!normalized) {
                invalidCount += 1;
                continue;
            }
            seenIds.add(normalized.id);
            base.push(normalized);
            added += 1;
        }

        base.sort(function(a, b) {
            return Date.parse(a.timestamp) - Date.parse(b.timestamp);
        });
        const bounded = base.length > cap ? base.slice(base.length - cap) : base;

        return {
            ok: true,
            error: null,
            packets: bounded,
            added: added,
            skippedDuplicates: skippedDuplicates,
            invalidCount: invalidCount
        };
    };

    const normalizeConsoleHistory = function(raw) {
        if (!Array.isArray(raw)) return [];
        const clean = [];
        for (let i = 0; i < raw.length; i++) {
            const item = raw[i];
            if (!item || typeof item !== 'object') continue;
            const text = sanitizeText(item.text, 500);
            if (!text) continue;
            clean.push({
                text: text,
                isCmd: Boolean(item.isCmd)
            });
        }
        return clean.length > MAX_CONSOLE_HISTORY
            ? clean.slice(clean.length - MAX_CONSOLE_HISTORY)
            : clean;
    };

    const normalizePalette = function(raw) {
        if (!Array.isArray(raw)) return DEFAULT_GLOW_PALETTE.slice();
        const unique = [];
        for (let i = 0; i < raw.length; i++) {
            const valid = normalizeHexColor(raw[i]);
            if (valid && !unique.includes(valid)) {
                unique.push(valid);
            }
            if (unique.length >= MAX_PALETTE_COLORS) break;
        }
        return unique.length > 0 ? unique : DEFAULT_GLOW_PALETTE.slice();
    };

    const normalizeTelemetryConfig = function(raw) {
        const defaults = { enabled: true, endpoint: DEFAULT_HEALTH_ENDPOINT, timeoutMs: 2500 };
        if (!raw || typeof raw !== 'object') return defaults;
        const urlCheck = validateHttpUrl(raw.endpoint, true);
        const timeout = Number(raw.timeoutMs);
        return {
            enabled: raw.enabled !== false,
            endpoint: urlCheck.valid ? urlCheck.url : DEFAULT_HEALTH_ENDPOINT,
            timeoutMs: Number.isFinite(timeout) ? Math.max(500, Math.min(10000, Math.round(timeout))) : 2500
        };
    };

    const normalizeTempConfig = function(raw) {
        const defaults = { mode: 'unavailable', value: null, unit: 'C', label: 'NONE' };
        if (!raw || typeof raw !== 'object') return defaults;
        if (raw.mode === 'manual' && Number.isFinite(Number(raw.value))) {
            const unit = raw.unit === 'F' ? 'F' : 'C';
            const minVal = unit === 'F' ? -130 : -90;
            const maxVal = unit === 'F' ? 190 : 90;
            const clamped = Math.max(minVal, Math.min(maxVal, Math.round(Number(raw.value) * 10) / 10));
            return {
                mode: 'manual',
                value: clamped,
                unit: unit,
                label: sanitizeText(raw.label || 'MANUAL', 24)
            };
        }
        return defaults;
    };

    const createTemperatureProvider = function(initialConfig) {
        let config = normalizeTempConfig(initialConfig);
        return {
            getConfig: function() {
                return Object.assign({}, config);
            },
            setManualReading: function(value, unit) {
                const parsed = Number(value);
                if (!Number.isFinite(parsed)) {
                    return { ok: false, error: 'INVALID_TEMPERATURE_NUMBER' };
                }
                const next = normalizeTempConfig({ mode: 'manual', value: parsed, unit: unit || 'C', label: 'MANUAL' });
                config = next;
                return { ok: true, config: Object.assign({}, config) };
            },
            reset: function() {
                config = normalizeTempConfig(null);
                return { ok: true, config: Object.assign({}, config) };
            },
            getDisplay: function() {
                if (config.mode === 'manual' && config.value !== null) {
                    return {
                        available: true,
                        display: config.value + '°' + config.unit,
                        source: config.label
                    };
                }
                return {
                    available: false,
                    display: 'TEMP N/A',
                    source: 'NO_SENSOR'
                };
            }
        };
    };

    const createLatencyTracker = function(maxSamples) {
        const limit = typeof maxSamples === 'number' && maxSamples > 0 ? maxSamples : MAX_LATENCY_SAMPLES;
        let samples = [];

        return {
            record: function(rttMs, ok, endpoint) {
                const cleanRtt = ok && Number.isFinite(Number(rttMs)) ? Math.max(0, Math.round(Number(rttMs))) : null;
                samples.push({
                    rttMs: cleanRtt,
                    ok: Boolean(ok),
                    endpoint: sanitizeText(endpoint || DEFAULT_HEALTH_ENDPOINT, 120),
                    timestamp: new Date().toISOString()
                });
                if (samples.length > limit) {
                    samples = samples.slice(samples.length - limit);
                }
                return this.getStats();
            },
            reset: function() {
                samples = [];
            },
            getStats: function() {
                const successful = samples.filter(function(s) { return s.ok && s.rttMs !== null; });
                const rtts = successful.map(function(s) { return s.rttMs; });
                const lastSample = samples.length > 0 ? samples[samples.length - 1] : null;
                const sum = rtts.reduce(function(acc, n) { return acc + n; }, 0);
                return {
                    mode: 'HTTP_RTT',
                    sampleCount: samples.length,
                    successCount: successful.length,
                    failCount: samples.length - successful.length,
                    lastMs: lastSample && lastSample.ok ? lastSample.rttMs : null,
                    avgMs: rtts.length > 0 ? Math.round(sum / rtts.length) : null,
                    minMs: rtts.length > 0 ? Math.min.apply(null, rtts) : null,
                    maxMs: rtts.length > 0 ? Math.max.apply(null, rtts) : null
                };
            }
        };
    };

    const getPacketLossDisplay = function(ackStats) {
        if (ackStats && ackStats.tracked === true && Number(ackStats.sent) > 0) {
            const sent = Number(ackStats.sent);
            const acked = Math.max(0, Math.min(sent, Number(ackStats.acked) || 0));
            const pct = Math.round(((sent - acked) / sent) * 100);
            return pct + '%';
        }
        return 'N/A';
    };

    const formatClockParts = function(dateInput, use24Hour) {
        const now = dateInput instanceof Date ? dateInput : new Date(dateInput || Date.now());
        const hourRaw = now.getHours();
        const isPM = hourRaw >= 12;
        const is24h = Boolean(use24Hour);
        let displayHour = hourRaw;
        if (!is24h) {
            displayHour = hourRaw % 12;
            if (displayHour === 0) displayHour = 12;
        }

        const hours = String(displayHour).padStart(2, '0');
        const minutes = String(now.getMinutes()).padStart(2, '0');
        const seconds = String(now.getSeconds()).padStart(2, '0');
        const weekdays = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
        const dayName = weekdays[now.getDay()] || 'DAY';
        const fullDate =
            String(now.getDate()).padStart(2, '0') + '/' +
            String(now.getMonth() + 1).padStart(2, '0') + '/' +
            now.getFullYear();
        const dateKey = now.getFullYear() + '-' + now.getMonth() + '-' + now.getDate() + '-' + (is24h ? '24' : '12');

        return {
            hours: hours,
            minutes: minutes,
            seconds: seconds,
            hm: hours + ':' + minutes,
            period: is24h ? '24H' : (isPM ? 'PM' : 'AM'),
            isPM: isPM,
            is24h: is24h,
            dayName: dayName,
            fullDate: fullDate,
            dateKey: dateKey
        };
    };

    const msUntilNextSecond = function(nowMs) {
        const ms = typeof nowMs === 'number' ? nowMs : Date.now();
        const remainder = ((ms % 1000) + 1000) % 1000;
        const wait = 1000 - remainder + 4;
        return Math.max(12, Math.min(1004, wait));
    };

    /**
     * LocalStorage Small Preferences & Fallback Cache
     */
    const createStorageManager = function(storageLike) {
        let storageAvailable = true;
        let lastError = null;

        const checkWritable = function() {
            if (!storageLike || typeof storageLike.getItem !== 'function' || typeof storageLike.setItem !== 'function') {
                storageAvailable = false;
                lastError = 'STORAGE_UNAVAILABLE';
                return false;
            }
            return true;
        };

        const readRaw = function(key) {
            if (!checkWritable()) return { ok: false, raw: null, error: 'STORAGE_UNAVAILABLE' };
            try {
                return { ok: true, raw: storageLike.getItem(key), error: null };
            } catch (err) {
                storageAvailable = false;
                lastError = 'STORAGE_READ_ERROR';
                return { ok: false, raw: null, error: lastError };
            }
        };

        const readJson = function(key, fallback) {
            const res = readRaw(key);
            if (!res.ok || res.raw === null || res.raw === '') {
                return { ok: res.ok, value: fallback, corrupted: false, error: res.error };
            }
            const parsed = parseJsonSafely(res.raw);
            if (!parsed.ok) {
                return { ok: false, value: fallback, corrupted: true, error: parsed.error };
            }
            return { ok: true, value: parsed.value, corrupted: false, error: null };
        };

        const writeJson = function(key, value) {
            if (!checkWritable()) {
                return { ok: false, quotaExceeded: false, error: 'STORAGE_UNAVAILABLE' };
            }
            try {
                storageLike.setItem(key, JSON.stringify(value));
                lastError = null;
                return { ok: true, quotaExceeded: false, error: null };
            } catch (err) {
                const name = err && err.name ? String(err.name) : '';
                const code = err && err.code;
                const isQuota = name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' || code === 22 || code === 1014;
                lastError = isQuota ? 'QUOTA_EXCEEDED' : 'STORAGE_WRITE_ERROR';
                return { ok: false, quotaExceeded: isQuota, error: lastError };
            }
        };

        const loadAndMigrate = function() {
            const warnings = [];
            const versionRes = readJson(STORAGE_KEYS.SCHEMA_VERSION, 1);
            const rawVersion = Number(versionRes.value);
            const sourceVersion = Number.isFinite(rawVersion) && rawVersion >= 1 ? rawVersion : 1;

            const nightRes = readJson(STORAGE_KEYS.NIGHT_MODE, false);
            if (nightRes.corrupted) warnings.push('REPAIRED_NIGHT_MODE');
            const nightMode = Boolean(nightRes.value);

            const glowRes = readJson(STORAGE_KEYS.GLOW_COLOR, DEFAULT_GLOW_COLOR);
            if (glowRes.corrupted) warnings.push('REPAIRED_GLOW_COLOR');
            const glowColor = normalizeHexColor(glowRes.value) || DEFAULT_GLOW_COLOR;

            const btnRes = readJson(STORAGE_KEYS.GLOW_BTN_COLOR, '');
            if (btnRes.corrupted) warnings.push('REPAIRED_GLOW_BTN_COLOR');
            const glowBtnColor = normalizeHexColor(btnRes.value) || '';

            const paletteRes = readJson(STORAGE_KEYS.GLOW_PALETTE, DEFAULT_GLOW_PALETTE);
            if (paletteRes.corrupted) warnings.push('REPAIRED_GLOW_PALETTE');
            const glowPalette = normalizePalette(paletteRes.value);

            const fontRes = readJson(STORAGE_KEYS.FONT, 'nevera');
            if (fontRes.corrupted) warnings.push('REPAIRED_FONT_PREF');
            const font = VALID_FONTS.includes(fontRes.value) ? fontRes.value : 'nevera';

            const clockFmtRes = readJson(STORAGE_KEYS.CLOCK_FORMAT, '12h');
            const clockFormat = VALID_CLOCK_FORMATS.includes(clockFmtRes.value) ? clockFmtRes.value : '12h';

            const motionRes = readJson(STORAGE_KEYS.REDUCED_MOTION, 'auto');
            const reducedMotion = VALID_MOTION_MODES.includes(motionRes.value) ? motionRes.value : 'auto';

            const wakeRes = readJson(STORAGE_KEYS.WAKE_LOCK_ENABLED, false);
            const wakeLockEnabled = Boolean(wakeRes.value);

            const outboxRes = readJson(STORAGE_KEYS.OUTBOX, []);
            if (outboxRes.corrupted) warnings.push('REPAIRED_OUTBOX');
            const packets = deduplicatePackets(outboxRes.value, MAX_PACKETS);

            const historyRes = readJson(STORAGE_KEYS.CONSOLE_HISTORY, []);
            if (historyRes.corrupted) warnings.push('REPAIRED_CONSOLE_HISTORY');
            const consoleHistory = normalizeConsoleHistory(historyRes.value);

            const telemetryRes = readJson(STORAGE_KEYS.TELEMETRY_CONFIG, null);
            const telemetryConfig = normalizeTelemetryConfig(telemetryRes.value);

            const tempRes = readJson(STORAGE_KEYS.TEMP_CONFIG, null);
            const tempConfig = normalizeTempConfig(tempRes.value);

            const lastBackupRes = readJson(STORAGE_KEYS.LAST_BACKUP_AT, null);
            const lastBackupAt = typeof lastBackupRes.value === 'string' && Number.isFinite(Date.parse(lastBackupRes.value))
                ? lastBackupRes.value
                : null;

            const nowIso = new Date().toISOString();

            const state = {
                schemaVersion: SCHEMA_VERSION,
                migratedFrom: sourceVersion < SCHEMA_VERSION ? sourceVersion : null,
                nightMode: nightMode,
                glowColor: glowColor,
                glowBtnColor: glowBtnColor,
                glowPalette: glowPalette,
                font: font,
                clockFormat: clockFormat,
                reducedMotion: reducedMotion,
                wakeLockEnabled: wakeLockEnabled,
                packets: packets,
                consoleHistory: consoleHistory,
                telemetryConfig: telemetryConfig,
                tempConfig: tempConfig,
                lastBackupAt: lastBackupAt,
                lastInitializedAt: nowIso,
                warnings: warnings,
                storageAvailable: checkWritable()
            };

            if (state.storageAvailable) {
                writeJson(STORAGE_KEYS.LAST_INIT_AT, nowIso);
                if (sourceVersion < SCHEMA_VERSION || warnings.length > 0) {
                    writeJson(STORAGE_KEYS.NIGHT_MODE, state.nightMode);
                    writeJson(STORAGE_KEYS.GLOW_COLOR, state.glowColor);
                    writeJson(STORAGE_KEYS.GLOW_BTN_COLOR, state.glowBtnColor);
                    writeJson(STORAGE_KEYS.GLOW_PALETTE, state.glowPalette);
                    writeJson(STORAGE_KEYS.FONT, state.font);
                    writeJson(STORAGE_KEYS.CLOCK_FORMAT, state.clockFormat);
                    writeJson(STORAGE_KEYS.REDUCED_MOTION, state.reducedMotion);
                    writeJson(STORAGE_KEYS.WAKE_LOCK_ENABLED, state.wakeLockEnabled);
                    writeJson(STORAGE_KEYS.OUTBOX, state.packets);
                    writeJson(STORAGE_KEYS.CONSOLE_HISTORY, state.consoleHistory);
                    writeJson(STORAGE_KEYS.TELEMETRY_CONFIG, state.telemetryConfig);
                    writeJson(STORAGE_KEYS.TEMP_CONFIG, state.tempConfig);
                    writeJson(STORAGE_KEYS.SCHEMA_VERSION, SCHEMA_VERSION);
                }
            }

            return state;
        };

        return {
            isAvailable: function() { return checkWritable() && storageAvailable; },
            getLastError: function() { return lastError; },
            readJson: readJson,
            writeJson: writeJson,
            loadAndMigrate: loadAndMigrate,
            getPackets: function() {
                const res = readJson(STORAGE_KEYS.OUTBOX, []);
                return deduplicatePackets(res.value, MAX_PACKETS);
            },
            setPackets: function(packets) {
                const clean = deduplicatePackets(packets, MAX_PACKETS);
                const writeRes = writeJson(STORAGE_KEYS.OUTBOX, clean);
                return Object.assign({ packets: clean }, writeRes);
            },
            getConsoleHistory: function() {
                const res = readJson(STORAGE_KEYS.CONSOLE_HISTORY, []);
                return normalizeConsoleHistory(res.value);
            },
            setConsoleHistory: function(history) {
                const clean = normalizeConsoleHistory(history);
                const writeRes = writeJson(STORAGE_KEYS.CONSOLE_HISTORY, clean);
                return Object.assign({ history: clean }, writeRes);
            }
        };
    };

    /**
     * IndexedDB Primary Structured Store (v2 with Settings, Packets, Command History,
     * Glow Palettes, Diagnostics, and Backups Metadata stores)
     */
    const createIndexedDbManager = function(idbFactory) {
        let dbInstance = null;
        let available = Boolean(idbFactory && typeof idbFactory.open === 'function');
        let lastError = null;

        const idbRequestToPromise = function(req) {
            return new Promise(function(resolve, reject) {
                req.onsuccess = function() { resolve(req.result); };
                req.onerror = function() { reject(req.error || new Error('IDB_REQUEST_FAILED')); };
            });
        };

        const openDatabase = function() {
            if (!available) {
                return Promise.resolve({ ok: false, error: 'INDEXEDDB_UNAVAILABLE' });
            }
            if (dbInstance) {
                return Promise.resolve({ ok: true, db: dbInstance });
            }
            return new Promise(function(resolve) {
                try {
                    const openReq = idbFactory.open(IDB_NAME, IDB_VERSION);
                    openReq.onupgradeneeded = function(ev) {
                        const db = ev.target.result;
                        if (!db.objectStoreNames.contains('packets')) {
                            const pktStore = db.createObjectStore('packets', { keyPath: 'id' });
                            if (typeof pktStore.createIndex === 'function') {
                                pktStore.createIndex('timestamp', 'timestamp', { unique: false });
                                pktStore.createIndex('status', 'status', { unique: false });
                                pktStore.createIndex('type', 'type', { unique: false });
                            }
                        }
                        if (!db.objectStoreNames.contains('settings')) {
                            db.createObjectStore('settings', { keyPath: 'key' });
                        }
                        if (!db.objectStoreNames.contains('logs')) {
                            db.createObjectStore('logs', { keyPath: 'id' });
                        }
                        if (!db.objectStoreNames.contains('palettes')) {
                            db.createObjectStore('palettes', { keyPath: 'hex' });
                        }
                        if (!db.objectStoreNames.contains('diagnostics')) {
                            db.createObjectStore('diagnostics', { keyPath: 'id' });
                        }
                        if (!db.objectStoreNames.contains('backups')) {
                            db.createObjectStore('backups', { keyPath: 'id' });
                        }
                        if (!db.objectStoreNames.contains('meta')) {
                            db.createObjectStore('meta', { keyPath: 'key' });
                        }
                    };
                    openReq.onsuccess = function(ev) {
                        dbInstance = ev.target.result;
                        resolve({ ok: true, db: dbInstance });
                    };
                    openReq.onerror = function() {
                        available = false;
                        lastError = 'INDEXEDDB_OPEN_FAILED';
                        resolve({ ok: false, error: lastError });
                    };
                    openReq.onblocked = function() {
                        lastError = 'INDEXEDDB_BLOCKED';
                        resolve({ ok: false, error: lastError });
                    };
                } catch (err) {
                    available = false;
                    lastError = err && err.message ? err.message : 'INDEXEDDB_EXCEPTION';
                    resolve({ ok: false, error: lastError });
                }
            });
        };

        const runTransaction = async function(storeNames, mode, executor) {
            const opened = await openDatabase();
            if (!opened.ok) return { ok: false, error: opened.error };

            return new Promise(function(resolve) {
                try {
                    const tx = opened.db.transaction(storeNames, mode);
                    let resultValue;
                    Promise.resolve(executor(tx)).then(function(val) {
                        resultValue = val;
                    }).catch(function(err) {
                        lastError = err && err.message ? err.message : 'IDB_TX_EXEC_ERR';
                        try { tx.abort(); } catch (e) {}
                    });

                    tx.oncomplete = function() {
                        resolve({ ok: true, value: resultValue, error: null });
                    };
                    tx.onerror = function() {
                        lastError = tx.error && tx.error.message ? tx.error.message : 'IDB_TX_ERROR';
                        resolve({ ok: false, error: lastError });
                    };
                    tx.onabort = function() {
                        lastError = lastError || 'IDB_TX_ABORTED';
                        resolve({ ok: false, error: lastError });
                    };
                } catch (err) {
                    lastError = err && err.message ? err.message : 'IDB_TX_EXCEPTION';
                    resolve({ ok: false, error: lastError });
                }
            });
        };

        const getAllFromStore = async function(storeName) {
            const res = await runTransaction([storeName], 'readonly', function(tx) {
                return idbRequestToPromise(tx.objectStore(storeName).getAll());
            });
            return res.ok && Array.isArray(res.value) ? { ok: true, items: res.value } : { ok: false, items: [], error: res.error };
        };

        const replacePackets = async function(packets) {
            const clean = deduplicatePackets(packets, MAX_IDB_PACKETS);
            return runTransaction(['packets'], 'readwrite', function(tx) {
                const store = tx.objectStore('packets');
                store.clear();
                for (let i = 0; i < clean.length; i++) {
                    store.put(clean[i]);
                }
                return clean.length;
            });
        };

        const replacePalette = async function(paletteArray) {
            const clean = normalizePalette(paletteArray);
            return runTransaction(['palettes'], 'readwrite', function(tx) {
                const store = tx.objectStore('palettes');
                store.clear();
                for (let i = 0; i < clean.length; i++) {
                    store.put({ hex: clean[i], order: i });
                }
                return clean.length;
            });
        };

        const saveSettingsMap = async function(settingsObj) {
            return runTransaction(['settings'], 'readwrite', function(tx) {
                const store = tx.objectStore('settings');
                const keys = Object.keys(settingsObj || {});
                for (let i = 0; i < keys.length; i++) {
                    store.put({ key: keys[i], value: settingsObj[keys[i]], updatedAt: new Date().toISOString() });
                }
            });
        };

        const saveLogs = async function(logsArray) {
            const clean = normalizeConsoleHistory(logsArray);
            return runTransaction(['logs'], 'readwrite', function(tx) {
                const store = tx.objectStore('logs');
                store.clear();
                for (let i = 0; i < clean.length; i++) {
                    store.put({ id: i + 1, text: clean[i].text, isCmd: clean[i].isCmd });
                }
            });
        };

        const recordDiagnosticSnapshot = async function(diagObj) {
            return runTransaction(['diagnostics'], 'readwrite', function(tx) {
                const store = tx.objectStore('diagnostics');
                store.put(Object.assign({ id: 'latest', recordedAt: new Date().toISOString() }, diagObj || {}));
            });
        };

        const recordBackupMetadata = async function(entry) {
            const id = (entry && entry.id) || ('bkp-' + Date.now());
            return runTransaction(['backups'], 'readwrite', function(tx) {
                const store = tx.objectStore('backups');
                store.put(Object.assign({ id: id, recordedAt: new Date().toISOString() }, entry || {}));
            });
        };

        const saveMeta = async function(metaObj) {
            return runTransaction(['meta'], 'readwrite', function(tx) {
                const store = tx.objectStore('meta');
                const keys = Object.keys(metaObj || {});
                for (let i = 0; i < keys.length; i++) {
                    store.put({ key: keys[i], value: metaObj[keys[i]] });
                }
            });
        };

        const hydrateAndSyncWithLocalState = async function(localState) {
            const opened = await openDatabase();
            if (!opened.ok) {
                return { ok: false, usedFallback: true, error: opened.error, state: localState };
            }

            const [pktRes, setRes, logRes, palRes, metaRes] = await Promise.all([
                getAllFromStore('packets'),
                getAllFromStore('settings'),
                getAllFromStore('logs'),
                getAllFromStore('palettes'),
                getAllFromStore('meta')
            ]);

            const settingsMap = {};
            setRes.items.forEach(function(row) {
                if (row && row.key) settingsMap[row.key] = row.value;
            });
            const metaMap = {};
            metaRes.items.forEach(function(row) {
                if (row && row.key) metaMap[row.key] = row.value;
            });

            const idbPalettes = palRes.items
                .sort(function(a, b) { return (a.order || 0) - (b.order || 0); })
                .map(function(row) { return row.hex; });

            const idbPackets = deduplicatePackets(pktRes.items, MAX_IDB_PACKETS);
            const mergedPackets = deduplicatePackets(idbPackets.concat(localState.packets || []), MAX_IDB_PACKETS);
            const idbLogs = logRes.items.length > 0 ? normalizeConsoleHistory(logRes.items) : (localState.consoleHistory || []);

            const hydrated = Object.assign({}, localState, {
                nightMode: typeof settingsMap.nightMode === 'boolean' ? settingsMap.nightMode : localState.nightMode,
                glowColor: normalizeHexColor(settingsMap.glowColor) || localState.glowColor,
                glowBtnColor: typeof settingsMap.glowBtnColor === 'string' ? (normalizeHexColor(settingsMap.glowBtnColor) || '') : localState.glowBtnColor,
                glowPalette: idbPalettes.length > 0
                    ? normalizePalette(idbPalettes)
                    : (Array.isArray(settingsMap.glowPalette) ? normalizePalette(settingsMap.glowPalette) : localState.glowPalette),
                font: VALID_FONTS.includes(settingsMap.font) ? settingsMap.font : localState.font,
                clockFormat: VALID_CLOCK_FORMATS.includes(settingsMap.clockFormat) ? settingsMap.clockFormat : (localState.clockFormat || '12h'),
                reducedMotion: VALID_MOTION_MODES.includes(settingsMap.reducedMotion) ? settingsMap.reducedMotion : localState.reducedMotion,
                wakeLockEnabled: typeof settingsMap.wakeLockEnabled === 'boolean' ? settingsMap.wakeLockEnabled : Boolean(localState.wakeLockEnabled),
                telemetryConfig: settingsMap.telemetryConfig ? normalizeTelemetryConfig(settingsMap.telemetryConfig) : localState.telemetryConfig,
                tempConfig: settingsMap.tempConfig ? normalizeTempConfig(settingsMap.tempConfig) : localState.tempConfig,
                packets: mergedPackets,
                consoleHistory: idbLogs,
                lastBackupAt: metaMap.lastBackupAt || localState.lastBackupAt || null
            });

            await replacePackets(hydrated.packets);
            await replacePalette(hydrated.glowPalette);
            await saveSettingsMap({
                nightMode: hydrated.nightMode,
                glowColor: hydrated.glowColor,
                glowBtnColor: hydrated.glowBtnColor,
                glowPalette: hydrated.glowPalette,
                font: hydrated.font,
                clockFormat: hydrated.clockFormat,
                reducedMotion: hydrated.reducedMotion,
                wakeLockEnabled: hydrated.wakeLockEnabled,
                telemetryConfig: hydrated.telemetryConfig,
                tempConfig: hydrated.tempConfig
            });
            await saveLogs(hydrated.consoleHistory);
            await saveMeta({
                dbVersion: IDB_VERSION,
                schemaVersion: SCHEMA_VERSION,
                lastInitializedAt: new Date().toISOString(),
                lastBackupAt: hydrated.lastBackupAt
            });

            return { ok: true, usedFallback: false, error: null, state: hydrated };
        };

        return {
            isAvailable: function() { return available; },
            getLastError: function() { return lastError; },
            openDatabase: openDatabase,
            getStoreNames: function() {
                return dbInstance ? Array.from(dbInstance.objectStoreNames || []) : [];
            },
            getPackets: async function() {
                const res = await getAllFromStore('packets');
                return res.ok ? deduplicatePackets(res.items, MAX_IDB_PACKETS) : null;
            },
            getPalette: async function() {
                const res = await getAllFromStore('palettes');
                return res.ok ? normalizePalette(res.items.map(function(r) { return r.hex; })) : null;
            },
            replacePackets: replacePackets,
            replacePalette: replacePalette,
            saveSettingsMap: saveSettingsMap,
            saveLogs: saveLogs,
            recordDiagnosticSnapshot: recordDiagnosticSnapshot,
            recordBackupMetadata: recordBackupMetadata,
            saveMeta: saveMeta,
            hydrateAndSyncWithLocalState: hydrateAndSyncWithLocalState
        };
    };

    /**
     * Scoped Backup & Restore Validation Engine (full, settings, packets, palette, logs)
     */
    const createBackupPayload = function(opts) {
        const input = opts || {};
        const scope = BACKUP_SCOPES.includes(String(input.scope || 'full').toLowerCase())
            ? String(input.scope || 'full').toLowerCase()
            : 'full';
        const exportedAt = new Date().toISOString();
        const includeSettings = scope === 'full' || scope === 'settings';
        const includePalette = scope === 'full' || scope === 'palette';
        const includePackets = scope === 'full' || scope === 'packets';
        const includeLogs = scope === 'full' || scope === 'logs';

        const packets = includePackets ? deduplicatePackets(input.packets || [], MAX_IDB_PACKETS) : [];
        const consoleHistory = includeLogs ? normalizeConsoleHistory(input.consoleHistory || []) : [];

        const settings = (includeSettings || includePalette) ? Object.assign(
            {},
            includeSettings ? {
                nightMode: Boolean(input.nightMode),
                glowColor: normalizeHexColor(input.glowColor) || DEFAULT_GLOW_COLOR,
                glowBtnColor: normalizeHexColor(input.glowBtnColor) || '',
                font: VALID_FONTS.includes(input.font) ? input.font : 'nevera',
                clockFormat: VALID_CLOCK_FORMATS.includes(input.clockFormat) ? input.clockFormat : '12h',
                reducedMotion: VALID_MOTION_MODES.includes(input.reducedMotion) ? input.reducedMotion : 'auto',
                wakeLockEnabled: Boolean(input.wakeLockEnabled),
                telemetryConfig: normalizeTelemetryConfig(input.telemetryConfig),
                tempConfig: normalizeTempConfig(input.tempConfig)
            } : {},
            includePalette ? {
                glowPalette: normalizePalette(input.glowPalette)
            } : {}
        ) : null;

        const packetsField = includePackets ? packets : undefined;
        const logsField = includeLogs ? consoleHistory : undefined;
        const checksumInput = JSON.stringify({
            scope: scope,
            settings: settings,
            packets: packetsField || null,
            consoleHistory: logsField || null
        });

        return {
            schema: 'autai-zen-backup',
            scope: scope,
            schemaVersion: SCHEMA_VERSION,
            appVersion: APP_VERSION,
            exportedAt: exportedAt,
            sourceProtocol: sanitizeText(input.sourceProtocol || 'https:', 24),
            settings: settings,
            packets: packetsField,
            consoleHistory: logsField,
            integrity: {
                algorithm: 'FNV1A-32',
                checksum: computeFnv1aChecksum(checksumInput)
            },
            meta: {
                scope: scope,
                totalPackets: packets.length,
                totalPaletteColors: settings && settings.glowPalette ? settings.glowPalette.length : 0,
                totalConsoleLines: consoleHistory.length
            }
        };
    };

    const parseAndPreviewBackup = function(rawInput, currentPackets) {
        let parsed = rawInput;
        if (typeof rawInput === 'string') {
            if (rawInput.length > 2 * 1024 * 1024) {
                return { ok: false, error: 'BACKUP_FILE_TOO_LARGE' };
            }
            const jsonRes = parseJsonSafely(rawInput);
            if (!jsonRes.ok) {
                return { ok: false, error: 'INVALID_BACKUP_JSON' };
            }
            parsed = jsonRes.value;
        }

        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || hasDangerousKeys(parsed)) {
            return { ok: false, error: 'UNSAFE_OR_MALFORMED_BACKUP' };
        }

        const isBackupEnvelope = parsed.schema === 'autai-zen-backup' || (parsed.settings && typeof parsed.settings === 'object');
        const hasPacketsArray = Array.isArray(parsed.packets);
        const hasLogsArray = Array.isArray(parsed.consoleHistory);

        if (!isBackupEnvelope && !hasPacketsArray && !hasLogsArray) {
            return { ok: false, error: 'UNRECOGNIZED_BACKUP_FORMAT' };
        }

        const warnings = [];
        if (parsed.integrity && typeof parsed.integrity === 'object' && parsed.integrity.checksum) {
            const expectedInput = JSON.stringify({
                scope: sanitizeText(parsed.scope || 'full', 24),
                settings: parsed.settings || null,
                packets: hasPacketsArray ? parsed.packets : null,
                consoleHistory: hasLogsArray ? parsed.consoleHistory : null
            });
            const computed = computeFnv1aChecksum(expectedInput);
            if (computed !== String(parsed.integrity.checksum).toUpperCase()) {
                warnings.push('INTEGRITY_MISMATCH');
            }
        }

        const rawSettings = parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : null;
        const hasCoreSettings = Boolean(rawSettings && (
            typeof rawSettings.nightMode === 'boolean' ||
            rawSettings.glowColor ||
            rawSettings.font
        ));
        const hasPalette = Boolean(rawSettings && Array.isArray(rawSettings.glowPalette));

        const normalizedSettings = rawSettings ? {
            hasCoreSettings: hasCoreSettings,
            hasPalette: hasPalette,
            nightMode: Boolean(rawSettings.nightMode),
            glowColor: normalizeHexColor(rawSettings.glowColor) || DEFAULT_GLOW_COLOR,
            glowBtnColor: normalizeHexColor(rawSettings.glowBtnColor) || '',
            glowPalette: hasPalette ? normalizePalette(rawSettings.glowPalette) : [],
            font: VALID_FONTS.includes(rawSettings.font) ? rawSettings.font : 'nevera',
            clockFormat: VALID_CLOCK_FORMATS.includes(rawSettings.clockFormat) ? rawSettings.clockFormat : '12h',
            reducedMotion: VALID_MOTION_MODES.includes(rawSettings.reducedMotion) ? rawSettings.reducedMotion : 'auto',
            wakeLockEnabled: Boolean(rawSettings.wakeLockEnabled),
            telemetryConfig: normalizeTelemetryConfig(rawSettings.telemetryConfig),
            tempConfig: normalizeTempConfig(rawSettings.tempConfig)
        } : null;

        const cleanPackets = hasPacketsArray ? deduplicatePackets(parsed.packets, MAX_IDB_PACKETS) : [];
        if (hasPacketsArray && cleanPackets.length < parsed.packets.length) {
            warnings.push('SKIPPED_' + (parsed.packets.length - cleanPackets.length) + '_DUPLICATE_OR_INVALID_PACKETS');
        }

        const existingIds = new Set((currentPackets || []).map(function(p) { return p && p.id; }));
        const newPacketsCount = cleanPackets.filter(function(p) { return !existingIds.has(p.id); }).length;
        const cleanLogs = hasLogsArray ? normalizeConsoleHistory(parsed.consoleHistory) : [];

        return {
            ok: true,
            error: null,
            preview: {
                schema: parsed.schema || 'packet-export',
                scope: sanitizeText(parsed.scope || 'full', 24),
                schemaVersion: Number(parsed.schemaVersion) || 1,
                appVersion: sanitizeText(parsed.appVersion || 'legacy', 24),
                exportedAt: sanitizeText(parsed.exportedAt || 'UNKNOWN', 40),
                integrityVerified: Boolean(parsed.integrity && parsed.integrity.checksum && !warnings.includes('INTEGRITY_MISMATCH')),
                hasSettings: hasCoreSettings,
                hasPalette: hasPalette,
                paletteCount: hasPalette ? normalizedSettings.glowPalette.length : 0,
                packetCount: cleanPackets.length,
                newPacketsCount: newPacketsCount,
                duplicatePacketsCount: cleanPackets.length - newPacketsCount,
                logCount: cleanLogs.length,
                warnings: warnings
            },
            data: {
                settings: normalizedSettings,
                packets: cleanPackets,
                consoleHistory: cleanLogs
            }
        };
    };

    const applyBackupSelection = function(opts) {
        const current = opts || {};
        const backup = current.backupData || {};
        const sel = Object.assign({ settings: true, palette: true, packets: true, logs: false }, current.selection || {});
        const mode = current.mode === 'replace' ? 'replace' : 'merge';

        const nextState = Object.assign({}, current.currentState);
        let nextPackets = deduplicatePackets(current.currentPackets || [], MAX_IDB_PACKETS);
        let nextLogs = normalizeConsoleHistory(current.currentLogs || []);

        if (backup.settings) {
            if (sel.settings && backup.settings.hasCoreSettings) {
                nextState.nightMode = backup.settings.nightMode;
                nextState.glowColor = backup.settings.glowColor;
                nextState.glowBtnColor = backup.settings.glowBtnColor;
                nextState.font = backup.settings.font;
                nextState.clockFormat = backup.settings.clockFormat || '12h';
                nextState.reducedMotion = backup.settings.reducedMotion;
                nextState.wakeLockEnabled = backup.settings.wakeLockEnabled;
                nextState.telemetryConfig = backup.settings.telemetryConfig;
                nextState.tempConfig = backup.settings.tempConfig;
            }
            if (sel.palette && backup.settings.hasPalette) {
                if (mode === 'replace') {
                    nextState.glowPalette = normalizePalette(backup.settings.glowPalette);
                } else {
                    nextState.glowPalette = normalizePalette(
                        (nextState.glowPalette || []).concat(backup.settings.glowPalette || [])
                    );
                }
            }
        }

        if (sel.packets && Array.isArray(backup.packets)) {
            if (mode === 'replace') {
                nextPackets = deduplicatePackets(backup.packets, MAX_IDB_PACKETS);
            } else {
                nextPackets = deduplicatePackets(nextPackets.concat(backup.packets), MAX_IDB_PACKETS);
            }
        }

        if (sel.logs && Array.isArray(backup.consoleHistory)) {
            if (mode === 'replace') {
                nextLogs = normalizeConsoleHistory(backup.consoleHistory);
            } else {
                nextLogs = normalizeConsoleHistory(nextLogs.concat(backup.consoleHistory));
            }
        }

        return {
            state: nextState,
            packets: nextPackets,
            consoleHistory: nextLogs
        };
    };

    return {
        APP_VERSION: APP_VERSION,
        SCHEMA_VERSION: SCHEMA_VERSION,
        IDB_NAME: IDB_NAME,
        IDB_VERSION: IDB_VERSION,
        MAX_PACKETS: MAX_PACKETS,
        MAX_IDB_PACKETS: MAX_IDB_PACKETS,
        MAX_CONSOLE_HISTORY: MAX_CONSOLE_HISTORY,
        MAX_LATENCY_SAMPLES: MAX_LATENCY_SAMPLES,
        DEFAULT_GLOW_COLOR: DEFAULT_GLOW_COLOR,
        DEFAULT_GLOW_PALETTE: DEFAULT_GLOW_PALETTE,
        DEFAULT_HEALTH_ENDPOINT: DEFAULT_HEALTH_ENDPOINT,
        STATIC_HEALTH_ENDPOINT: STATIC_HEALTH_ENDPOINT,
        STORAGE_KEYS: STORAGE_KEYS,
        PACKET_STATUSES: PACKET_STATUSES,
        PACKET_TYPES: PACKET_TYPES,
        BACKUP_SCOPES: BACKUP_SCOPES,
        VALID_CLOCK_FORMATS: VALID_CLOCK_FORMATS,
        VALID_MOTION_MODES: VALID_MOTION_MODES,
        sanitizeText: sanitizeText,
        normalizeHexColor: normalizeHexColor,
        hexToRgb: hexToRgb,
        rgbToHsl: rgbToHsl,
        hslToHex: hslToHex,
        validateHttpUrl: validateHttpUrl,
        hasDangerousKeys: hasDangerousKeys,
        computeFnv1aChecksum: computeFnv1aChecksum,
        parseJsonSafely: parseJsonSafely,
        generatePacketId: generatePacketId,
        formatPacketShortId: formatPacketShortId,
        normalizePacket: normalizePacket,
        appendPacketStatusHistory: appendPacketStatusHistory,
        deduplicatePackets: deduplicatePackets,
        createPacketRecord: createPacketRecord,
        queryPackets: queryPackets,
        findPacketIndex: findPacketIndex,
        setPacketArchivedInList: setPacketArchivedInList,
        deletePacketFromList: deletePacketFromList,
        sanitizeImportedPacketsPayload: sanitizeImportedPacketsPayload,
        normalizeConsoleHistory: normalizeConsoleHistory,
        normalizePalette: normalizePalette,
        normalizeTelemetryConfig: normalizeTelemetryConfig,
        normalizeTempConfig: normalizeTempConfig,
        createTemperatureProvider: createTemperatureProvider,
        createLatencyTracker: createLatencyTracker,
        getPacketLossDisplay: getPacketLossDisplay,
        formatClockParts: formatClockParts,
        msUntilNextSecond: msUntilNextSecond,
        createStorageManager: createStorageManager,
        createIndexedDbManager: createIndexedDbManager,
        createBackupPayload: createBackupPayload,
        parseAndPreviewBackup: parseAndPreviewBackup,
        applyBackupSelection: applyBackupSelection
    };
}));
