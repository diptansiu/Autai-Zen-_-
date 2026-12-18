/**
 * AUTAI-_- ZEN: MASTER SCRIPT ENGINE (OFFLINE-FIRST + FULL LOCAL SUPPORT)
 * Integrates IndexedDB + LocalStorage persistence, Local Packet Engine,
 * Backup/Restore preview, File System Access API with fallbacks,
 * Local Diagnostics, battery-optimized AOD clock, and standalone HTML export.
 */
(function() {
    'use strict';

    const Core = window.ZenCore;
    if (!Core) {
        console.error('AOD_CRITICAL: ZenCore module failed to load.');
        return;
    }

    const STORAGE_KEYS = Core.STORAGE_KEYS;

    const safeGetLocalStorage = function() {
        try {
            return window.localStorage;
        } catch (err) {
            return null;
        }
    };

    const safeGetIndexedDB = function() {
        try {
            return window.indexedDB || null;
        } catch (err) {
            return null;
        }
    };

    const storageManager = Core.createStorageManager(safeGetLocalStorage());
    const idbManager = Core.createIndexedDbManager(safeGetIndexedDB());
    const initialState = storageManager.loadAndMigrate();

    const runtimeState = {
        packets: initialState.packets.slice(),
        consoleHistory: initialState.consoleHistory.slice(),
        nightMode: initialState.nightMode,
        glowColor: initialState.glowColor,
        glowBtnColor: initialState.glowBtnColor,
        glowPalette: initialState.glowPalette.slice(),
        font: initialState.font,
        clockFormat: initialState.clockFormat || '12h',
        reducedMotion: initialState.reducedMotion || 'auto',
        wakeLockEnabled: Boolean(initialState.wakeLockEnabled),
        lastBackupAt: initialState.lastBackupAt,
        lastInitializedAt: initialState.lastInitializedAt,
        idbReady: false
    };

    const aodElements = {
        body: document.body,
        zenLayout: document.getElementById('zenLayout'),
        clockGroup: document.getElementById('clockGroup'),
        mainClock: document.getElementById('time'),
        secPulse: document.getElementById('ms-pulse'),
        terminalLog: document.getElementById('log'),
        pingLabel: document.getElementById('latLabel'),
        pingValue: document.getElementById('lat'),
        pingUnit: document.getElementById('latUnit'),
        packetLoss: document.getElementById('loss'),
        tempDisplay: document.getElementById('temp'),
        packetLine: document.getElementById('packet-pulse'),
        dayHeader: document.getElementById('day'),
        fullDate: document.getElementById('fullDate'),
        amPmLabel: document.getElementById('amPmLabel'),
        statusDot: document.getElementById('statusDot'),
        systemStateText: document.getElementById('systemStateText'),
        offlineBadge: document.getElementById('offlineBadge'),
        copyBtn: document.getElementById('copyBtn'),
        glowBtn: document.getElementById('glowBtn'),
        reloadBtn: document.getElementById('reloadBtn'),
        sendBtn: document.getElementById('sendBtn'),
        fontBtn: document.getElementById('fontBtn'),
        cmdBtn: document.getElementById('cmdBtn'),
        addDeviceBtn: document.getElementById('addDeviceBtn'),
        logsTrigger: document.getElementById('logsTrigger'),
        swUpdateBanner: document.getElementById('swUpdateBanner'),
        applySwUpdateBtn: document.getElementById('applySwUpdateBtn'),
        dismissSwUpdateBtn: document.getElementById('dismissSwUpdateBtn'),
        cmdDrawer: document.getElementById('cmdDrawer'),
        closeCmdBtn: document.getElementById('closeCmdBtn'),
        importPacketsBtn: document.getElementById('importPacketsBtn'),
        backupScopeSelect: document.getElementById('backupScopeSelect'),
        backupNowBtn: document.getElementById('backupNowBtn'),
        restoreBackupBtn: document.getElementById('restoreBackupBtn'),
        openDiagBtn: document.getElementById('openDiagBtn'),
        packetImportInput: document.getElementById('packetImportInput'),
        backupImportInput: document.getElementById('backupImportInput'),
        clearPacketsBtn: document.getElementById('clearPacketsBtn'),
        quickCmdBar: document.getElementById('quickCmdBar'),
        consoleForm: document.getElementById('consoleForm'),
        consoleOutput: document.getElementById('consoleOutput'),
        consoleInput: document.getElementById('consoleInput'),
        restoreModal: document.getElementById('restoreModal'),
        restorePreviewSummary: document.getElementById('restorePreviewSummary'),
        restoreOptSettings: document.getElementById('restoreOptSettings'),
        restoreOptPalette: document.getElementById('restoreOptPalette'),
        restoreOptPackets: document.getElementById('restoreOptPackets'),
        restoreOptLogs: document.getElementById('restoreOptLogs'),
        restoreReplaceCheck: document.getElementById('restoreReplaceCheck'),
        confirmRestoreBtn: document.getElementById('confirmRestoreBtn'),
        cancelRestoreBtn: document.getElementById('cancelRestoreBtn'),
        diagnosticsModal: document.getElementById('diagnosticsModal'),
        diagnosticsList: document.getElementById('diagnosticsList'),
        persistStorageBtn: document.getElementById('persistStorageBtn'),
        exportDiagnosticsBtn: document.getElementById('exportDiagnosticsBtn'),
        refreshDiagnosticsBtn: document.getElementById('refreshDiagnosticsBtn'),
        closeDiagnosticsBtn: document.getElementById('closeDiagnosticsBtn'),
        addDeviceModal: document.getElementById('addDeviceModal'),
        closeAddDeviceBtn: document.getElementById('closeAddDeviceBtn'),
        offlineCacheStatus: document.getElementById('offlineCacheStatus'),
        appModeBadge: document.getElementById('appModeBadge'),
        appInstallHint: document.getElementById('appInstallHint'),
        installAppBtn: document.getElementById('installAppBtn'),
        saveWebsiteBtn: document.getElementById('saveWebsiteBtn'),
        wakeLockBadge: document.getElementById('wakeLockBadge'),
        wakeLockHint: document.getElementById('wakeLockHint'),
        wakeLockToggleBtn: document.getElementById('wakeLockToggleBtn'),
        reducedMotionBtn: document.getElementById('reducedMotionBtn'),
        clockFormatBtn: document.getElementById('clockFormatBtn'),
        telemetryToggleBtn: document.getElementById('telemetryToggleBtn'),
        glowModal: document.getElementById('glowModal'),
        closeGlowBtn: document.getElementById('closeGlowBtn'),
        glowToggleBtn: document.getElementById('glowToggleBtn'),
        spectrumStage: document.getElementById('spectrumStage'),
        glowSpectrumCanvas: document.getElementById('glowSpectrumCanvas'),
        spectrumCursor: document.getElementById('spectrumCursor'),
        glowSatSlider: document.getElementById('glowSatSlider'),
        glowSatReadout: document.getElementById('glowSatReadout'),
        glowPreviewSwatch: document.getElementById('glowPreviewSwatch'),
        glowHexReadout: document.getElementById('glowHexReadout'),
        applyGlowColorBtn: document.getElementById('applyGlowColorBtn'),
        addGlowColorBtn: document.getElementById('addGlowColorBtn'),
        glowPaletteList: document.getElementById('glowPaletteList'),
        glowBtnColorDot: document.getElementById('glowBtnColorDot'),
        glowBtnColorReadout: document.getElementById('glowBtnColorReadout'),
        applyGlowBtnColorBtn: document.getElementById('applyGlowBtnColorBtn'),
        resetGlowBtnColorBtn: document.getElementById('resetGlowBtnColorBtn'),
        toastNotice: document.getElementById('toastNotice')
    };

    const latencyTracker = Core.createLatencyTracker(Core.MAX_LATENCY_SAMPLES);
    const temperatureProvider = Core.createTemperatureProvider(initialState.tempConfig);
    let telemetryConfig = Core.normalizeTelemetryConfig(initialState.telemetryConfig);
    let ackStats = { tracked: false, sent: 0, acked: 0 };
    let remoteTransportHandler = null;

    let pendingRestorePreview = null;
    let deferredInstallPrompt = null;
    let waitingWorker = null;
    let userRequestedSwReload = false;
    let toastTimer = null;
    let clockTimerId = null;
    let pollIntervalId = null;
    let resizeObserver = null;
    let resizeRafId = null;
    let clearPacketsArmed = false;
    let clearPacketsTimerId = null;
    let wakeLockSentinel = null;
    let resolvedStaticProbe = false;
    let lastFocusedBeforeModal = null;
    let lastLatencyMeasuredAt = null;

    const captureModalFocus = function() {
        try {
            if (document.activeElement && document.activeElement !== document.body) {
                lastFocusedBeforeModal = document.activeElement;
            }
        } catch (e) {}
    };

    const restoreModalFocus = function() {
        try {
            if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === 'function') {
                lastFocusedBeforeModal.focus();
            }
        } catch (e) {}
        lastFocusedBeforeModal = null;
    };

    let currentGlowHex = initialState.glowColor;
    let spectrumState = { hue: 36, sat: 100, light: 52 };

    let lastClockRender = {
        hm: '',
        seconds: '',
        period: '',
        dateKey: '',
        dotColor: ''
    };

    const prefersReducedMotion = function() {
        if (runtimeState.reducedMotion === 'reduce') return true;
        if (runtimeState.reducedMotion === 'full') return false;
        return typeof window.matchMedia === 'function' &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    };

    const reportStorageWrite = function(res, contextLabel) {
        if (!res || res.ok) return true;
        const reason = res.quotaExceeded ? 'STORAGE QUOTA FULL' : (res.error || 'STORAGE UNAVAILABLE');
        showToast(reason);
        setTerminalStatus('STORAGE_ERR // ' + reason);
        console.warn('AOD_STORAGE:', contextLabel, reason);
        return false;
    };

    const persistSettingsToAllStores = function() {
        const snapshot = {
            nightMode: runtimeState.nightMode,
            glowColor: runtimeState.glowColor,
            glowBtnColor: runtimeState.glowBtnColor,
            glowPalette: runtimeState.glowPalette,
            font: runtimeState.font,
            clockFormat: runtimeState.clockFormat,
            reducedMotion: runtimeState.reducedMotion,
            wakeLockEnabled: runtimeState.wakeLockEnabled,
            telemetryConfig: telemetryConfig,
            tempConfig: temperatureProvider.getConfig()
        };
        storageManager.writeJson(STORAGE_KEYS.NIGHT_MODE, snapshot.nightMode);
        storageManager.writeJson(STORAGE_KEYS.GLOW_COLOR, snapshot.glowColor);
        storageManager.writeJson(STORAGE_KEYS.GLOW_BTN_COLOR, snapshot.glowBtnColor);
        storageManager.writeJson(STORAGE_KEYS.GLOW_PALETTE, snapshot.glowPalette);
        storageManager.writeJson(STORAGE_KEYS.FONT, snapshot.font);
        storageManager.writeJson(STORAGE_KEYS.CLOCK_FORMAT, snapshot.clockFormat);
        storageManager.writeJson(STORAGE_KEYS.REDUCED_MOTION, snapshot.reducedMotion);
        storageManager.writeJson(STORAGE_KEYS.WAKE_LOCK_ENABLED, snapshot.wakeLockEnabled);
        storageManager.writeJson(STORAGE_KEYS.TELEMETRY_CONFIG, snapshot.telemetryConfig);
        storageManager.writeJson(STORAGE_KEYS.TEMP_CONFIG, snapshot.tempConfig);
        storageManager.writeJson(STORAGE_KEYS.SCHEMA_VERSION, Core.SCHEMA_VERSION);
        idbManager.saveSettingsMap(snapshot).catch(function() {});
        idbManager.replacePalette(snapshot.glowPalette).catch(function() {});
    };

    const persistPacketsToAllStores = function(nextPackets) {
        const cleanIdb = Core.deduplicatePackets(nextPackets, Core.MAX_IDB_PACKETS);
        runtimeState.packets = cleanIdb;
        const lsRes = storageManager.setPackets(cleanIdb.slice(-Core.MAX_PACKETS));
        idbManager.replacePackets(cleanIdb).catch(function() {});
        return {
            ok: lsRes.ok || idbManager.isAvailable(),
            lsOk: lsRes.ok,
            quotaExceeded: Boolean(lsRes.quotaExceeded),
            error: lsRes.error,
            packets: cleanIdb,
            total: cleanIdb.length
        };
    };

    const persistLogsToAllStores = function(nextLogs) {
        const clean = Core.normalizeConsoleHistory(nextLogs);
        runtimeState.consoleHistory = clean;
        const lsRes = storageManager.setConsoleHistory(clean);
        idbManager.saveLogs(clean).catch(function() {});
        return Object.assign({}, lsRes, { history: clean });
    };

    /**
     * Local File System Interaction (File System Access API + Blob/Input Fallbacks)
     */
    const saveTextFileWithFallback = async function(filename, textContent, mimeType, description) {
        if (typeof window.showSaveFilePicker === 'function') {
            try {
                const ext = filename.endsWith('.html') ? '.html' : '.json';
                const acceptObj = {};
                acceptObj[mimeType || 'application/octet-stream'] = [ext];
                const handle = await window.showSaveFilePicker({
                    suggestedName: filename,
                    types: [{
                        description: description || 'Autai Zen Local File',
                        accept: acceptObj
                    }]
                });
                const writable = await handle.createWritable();
                await writable.write(textContent);
                await writable.close();
                return { ok: true, method: 'file-system-access' };
            } catch (fsErr) {
                if (fsErr && fsErr.name === 'AbortError') {
                    return { ok: false, cancelled: true, error: 'USER_CANCELLED' };
                }
                // Fall through to Blob download fallback
            }
        }

        try {
            const blob = new Blob([textContent], { type: mimeType || 'application/octet-stream' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = filename;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            window.setTimeout(function() {
                URL.revokeObjectURL(url);
            }, 1500);
            return { ok: true, method: 'blob-download' };
        } catch (blobErr) {
            const copied = await copyTextWithFallback(textContent);
            return copied
                ? { ok: true, method: 'clipboard-fallback' }
                : { ok: false, error: 'FILE_SAVE_UNSUPPORTED' };
        }
    };

    /**
     * Toast & Terminal Feedback Helpers (XSS-safe text bindings only)
     */
    const showToast = function(message) {
        if (!aodElements.toastNotice) return;
        aodElements.toastNotice.textContent = Core.sanitizeText(message, 120);
        aodElements.toastNotice.hidden = false;
        if (toastTimer) window.clearTimeout(toastTimer);
        toastTimer = window.setTimeout(function() {
            if (aodElements.toastNotice) {
                aodElements.toastNotice.hidden = true;
            }
        }, 2400);
    };

    const setTerminalStatus = function(message) {
        if (aodElements.terminalLog) {
            aodElements.terminalLog.textContent = Core.sanitizeText(message, 140);
        }
    };

    const triggerPacketPulse = function() {
        if (!aodElements.packetLine || prefersReducedMotion() || document.hidden) return;
        aodElements.packetLine.classList.remove('packet-active');
        void aodElements.packetLine.offsetWidth;
        aodElements.packetLine.classList.add('packet-active');
    };

    const renderTemperatureDisplay = function() {
        if (!aodElements.tempDisplay) return;
        const tempInfo = temperatureProvider.getDisplay();
        aodElements.tempDisplay.textContent = tempInfo.display;
        aodElements.tempDisplay.title = tempInfo.available
            ? 'Configured temperature (' + tempInfo.source + ')'
            : 'No hardware temperature sensor connected';
    };

    /**
     * Service Worker Registration, Diagnostics & Update Prompt Lifecycle
     */
    const showSwUpdateBanner = function(worker) {
        waitingWorker = worker;
        if (aodElements.swUpdateBanner) {
            aodElements.swUpdateBanner.hidden = false;
        }
        setTerminalStatus('SW_UPDATE_READY // TAP ACTIVATE');
    };

    const activateSwUpdate = function() {
        if (!waitingWorker) return;
        userRequestedSwReload = true;
        waitingWorker.postMessage({ type: 'SKIP_WAITING' });
        if (aodElements.swUpdateBanner) {
            aodElements.swUpdateBanner.hidden = true;
        }
        showToast('APPLYING OFFLINE UPDATE...');
    };

    const dismissSwUpdateBanner = function() {
        if (aodElements.swUpdateBanner) {
            aodElements.swUpdateBanner.hidden = true;
        }
    };

    const querySwCacheDiagnostics = function() {
        if (!('serviceWorker' in navigator) || !navigator.serviceWorker.controller || typeof MessageChannel === 'undefined') {
            return Promise.resolve(null);
        }
        return new Promise(function(resolve) {
            const channel = new MessageChannel();
            const timer = window.setTimeout(function() {
                resolve(null);
            }, 900);

            channel.port1.onmessage = function(ev) {
                window.clearTimeout(timer);
                resolve(ev.data || null);
            };
            try {
                navigator.serviceWorker.controller.postMessage({ type: 'GET_CACHE_STATUS' }, [channel.port2]);
            } catch (err) {
                window.clearTimeout(timer);
                resolve(null);
            }
        });
    };

    const registerServiceWorker = function() {
        if (!('serviceWorker' in navigator)) return;
        if (window.location.protocol !== 'https:' && window.location.protocol !== 'http:') return;

        navigator.serviceWorker.register('/sw.js', { scope: '/' })
            .then(function(registration) {
                if (registration.waiting) {
                    showSwUpdateBanner(registration.waiting);
                }

                registration.addEventListener('updatefound', function() {
                    const installing = registration.installing;
                    if (!installing) return;
                    installing.addEventListener('statechange', function() {
                        if (installing.state === 'installed' && navigator.serviceWorker.controller) {
                            showSwUpdateBanner(registration.waiting || installing);
                        }
                    });
                });
            })
            .catch(function(error) {
                console.warn('AOD_SYSTEM: OFFLINE_PROTOCOL_FAILED', error);
            });

        navigator.serviceWorker.addEventListener('controllerchange', function() {
            if (userRequestedSwReload) {
                userRequestedSwReload = false;
                window.location.reload();
            } else {
                refreshAddDeviceModalUI();
            }
        });

        navigator.serviceWorker.addEventListener('message', function(event) {
            if (event.data && event.data.type === 'SW_ACTIVATED') {
                refreshAddDeviceModalUI();
            }
        });
    };

    /**
     * Dynamic iPad Tab / Split View / Stage Manager Layout Controller
     */
    const updateResponsiveLayout = function() {
        const vv = window.visualViewport;
        const width = Math.round(vv ? vv.width : window.innerWidth);
        const height = Math.round(vv ? vv.height : window.innerHeight);

        let mode = 'wide';
        if (width < 580 && height < 480) {
            mode = 'micro';
        } else if (width < 820) {
            mode = 'compact-width';
        } else if (height < 540) {
            mode = 'compact-height';
        }

        if (aodElements.body && aodElements.body.getAttribute('data-layout') !== mode) {
            aodElements.body.setAttribute('data-layout', mode);
        }

        const availableClockWidth = mode === 'wide'
            ? Math.max(220, width - 240)
            : mode === 'compact-height'
                ? Math.max(220, width - 130)
                : Math.max(220, width - 48);

        const availableClockHeight = mode === 'compact-width'
            ? Math.max(120, height - 290)
            : mode === 'micro'
                ? Math.max(90, height - 220)
                : Math.max(140, height - 220);

        const clockByWidth = availableClockWidth / 3.9;
        const clockByHeight = availableClockHeight * 0.62;
        const clockPx = Math.round(Math.max(44, Math.min(300, clockByWidth, clockByHeight)));
        const secPx = Math.round(Math.max(18, Math.min(78, clockPx * 0.27)));

        const dayByWidth = (width - 40) / 11;
        const dayByHeight = height * 0.085;
        const dayPx = Math.round(Math.max(18, Math.min(72, dayByWidth, dayByHeight)));
        const daySpacing = Math.round(Math.max(3, Math.min(16, dayPx * 0.2)));

        const rootStyle = document.documentElement.style;
        rootStyle.setProperty('--vvh', height + 'px');
        rootStyle.setProperty('--clock-size', clockPx + 'px');
        rootStyle.setProperty('--sec-size', secPx + 'px');
        rootStyle.setProperty('--day-size', dayPx + 'px');
        rootStyle.setProperty('--day-spacing', daySpacing + 'px');

        if (aodElements.body) {
            aodElements.body.classList.toggle('is-standalone-pwa', isStandaloneMode());
        }
    };

    const scheduleResponsiveLayout = function() {
        if (resizeRafId !== null) return;
        resizeRafId = window.requestAnimationFrame(function() {
            resizeRafId = null;
            updateResponsiveLayout();
        });
    };

    const setupResizeObserver = function() {
        updateResponsiveLayout();

        if (typeof ResizeObserver !== 'undefined' && aodElements.zenLayout) {
            resizeObserver = new ResizeObserver(scheduleResponsiveLayout);
            resizeObserver.observe(document.documentElement);
            resizeObserver.observe(aodElements.zenLayout);
        }

        window.addEventListener('resize', scheduleResponsiveLayout);
        window.addEventListener('orientationchange', scheduleResponsiveLayout);
        if (window.visualViewport) {
            window.visualViewport.addEventListener('resize', scheduleResponsiveLayout);
        }
    };

    /**
     * Battery-Optimized AOD Clock Engine (System-clock aligned setTimeout, 12h/24h support)
     */
    const resetClockRenderCache = function() {
        lastClockRender.hm = '';
        lastClockRender.seconds = '';
        lastClockRender.period = '';
        lastClockRender.dateKey = '';
        lastClockRender.dotColor = '';
    };

    const renderClockTick = function(nowDate) {
        const use24 = runtimeState.clockFormat === '24h';
        const parts = Core.formatClockParts(nowDate || new Date(), use24);

        if (aodElements.mainClock && parts.hm !== lastClockRender.hm) {
            lastClockRender.hm = parts.hm;
            aodElements.mainClock.textContent = parts.hm;
        }

        if (aodElements.secPulse && parts.seconds !== lastClockRender.seconds) {
            lastClockRender.seconds = parts.seconds;
            aodElements.secPulse.textContent = parts.seconds;
        }

        if (aodElements.amPmLabel && parts.period !== lastClockRender.period) {
            lastClockRender.period = parts.period;
            aodElements.amPmLabel.textContent = parts.period;
        }

        if (parts.dateKey !== lastClockRender.dateKey) {
            lastClockRender.dateKey = parts.dateKey;
            if (aodElements.dayHeader) {
                aodElements.dayHeader.textContent = parts.dayName;
            }
            if (aodElements.fullDate) {
                aodElements.fullDate.textContent = parts.fullDate;
            }
        }

        if (aodElements.statusDot && aodElements.body) {
            const isNightMode = aodElements.body.classList.contains('night-mode');
            const dotColor = isNightMode ? currentGlowHex : (parts.isPM ? '#FF9F0A' : '#34C759');
            if (dotColor !== lastClockRender.dotColor) {
                lastClockRender.dotColor = dotColor;
                aodElements.statusDot.style.backgroundColor = dotColor;
                aodElements.statusDot.style.boxShadow = '0px 0px 8px ' + dotColor;
            }
        }
    };

    const stopAodClock = function() {
        if (clockTimerId !== null) {
            window.clearTimeout(clockTimerId);
            clockTimerId = null;
        }
    };

    const scheduleNextClockTick = function() {
        stopAodClock();
        if (document.hidden) return;
        const delayMs = Core.msUntilNextSecond(Date.now());
        clockTimerId = window.setTimeout(function() {
            clockTimerId = null;
            renderClockTick(new Date());
            scheduleNextClockTick();
        }, delayMs);
    };

    const initializeAodClock = function() {
        renderClockTick(new Date());
        scheduleNextClockTick();
        return stopAodClock;
    };

    /**
     * Honest Connectivity & HTTP Round-Trip Latency Monitor
     */
    const updatePacketLossUI = function() {
        if (aodElements.packetLoss) {
            aodElements.packetLoss.textContent = Core.getPacketLossDisplay(ackStats);
        }
    };

    const applyOfflineUIState = function(isOnline, reasonText) {
        if (aodElements.offlineBadge) {
            aodElements.offlineBadge.hidden = isOnline;
        }
        if (aodElements.systemStateText) {
            aodElements.systemStateText.textContent = isOnline ? 'SYSTEM ACTIVE' : 'OFFLINE READY';
        }
        updatePacketLossUI();

        if (!isOnline) {
            if (aodElements.pingValue) aodElements.pingValue.textContent = 'LOC';
            if (aodElements.pingUnit) aodElements.pingUnit.textContent = 'OFFLINE';
            setTerminalStatus(reasonText || 'AOD_SYNC_LOCAL // OFFLINE_READY');
        } else if (telemetryConfig.enabled === false) {
            if (aodElements.pingValue) aodElements.pingValue.textContent = 'OFF';
            if (aodElements.pingUnit) aodElements.pingUnit.textContent = 'DISABLED';
            setTerminalStatus('NET_PROBE // DISABLED BY USER');
        }
    };

    const runSmartMatchingPulse = async function() {
        if (document.hidden) return null;

        if (telemetryConfig.enabled === false) {
            applyOfflineUIState(Boolean(navigator.onLine));
            return { ok: false, disabled: true, rttMs: null };
        }

        if (!navigator.onLine) {
            applyOfflineUIState(false, 'AOD_SYNC_LOCAL // OFFLINE_READY');
            return { ok: false, offline: true, rttMs: null };
        }

        if (window.location.protocol === 'file:' && telemetryConfig.endpoint.startsWith('/')) {
            if (aodElements.offlineBadge) aodElements.offlineBadge.hidden = false;
            if (aodElements.systemStateText) aodElements.systemStateText.textContent = 'STANDALONE FILE';
            if (aodElements.pingValue) aodElements.pingValue.textContent = 'FILE';
            if (aodElements.pingUnit) aodElements.pingUnit.textContent = 'LOCAL';
            updatePacketLossUI();
            setTerminalStatus('STANDALONE_LOCAL // NO_REMOTE_PROBE');
            return { ok: false, standaloneFile: true, rttMs: null };
        }

        const urlCheck = Core.validateHttpUrl(telemetryConfig.endpoint, true);
        if (!urlCheck.valid) {
            if (aodElements.pingValue) aodElements.pingValue.textContent = '--';
            if (aodElements.pingUnit) aodElements.pingUnit.textContent = 'ERR';
            setTerminalStatus('PROBE_CONFIG_INVALID // ' + urlCheck.reason);
            return { ok: false, error: urlCheck.reason, rttMs: null };
        }

        const pulseStart = performance.now();
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timeoutId = controller ? window.setTimeout(function() {
            controller.abort();
        }, telemetryConfig.timeoutMs) : null;

        try {
            const usingDefaultHealth = telemetryConfig.endpoint === Core.DEFAULT_HEALTH_ENDPOINT;
            let activeUrl = (usingDefaultHealth && resolvedStaticProbe)
                ? (Core.STATIC_HEALTH_ENDPOINT + '?probe=' + Date.now())
                : urlCheck.url;

            const probeFetch = function(targetUrl) {
                const isSameOrigin = targetUrl.startsWith('/') ||
                    (window.location && targetUrl.startsWith(window.location.origin));
                return fetch(targetUrl, {
                    method: 'GET',
                    mode: isSameOrigin ? 'same-origin' : 'cors',
                    cache: 'no-store',
                    signal: controller ? controller.signal : undefined
                });
            };

            let response = await probeFetch(activeUrl);

            // Static HTTPS hosts (Cloudflare Pages, Netlify, GitHub Pages) have no Express /api/health
            if (!response.ok && (response.status === 404 || response.status === 405) && usingDefaultHealth && !resolvedStaticProbe) {
                resolvedStaticProbe = true;
                activeUrl = Core.STATIC_HEALTH_ENDPOINT + '?probe=' + Date.now();
                response = await probeFetch(activeUrl);
            }

            if (timeoutId) window.clearTimeout(timeoutId);

            if (!response.ok) {
                throw new Error('HTTP_' + response.status);
            }

            const rttMs = Math.max(0, Math.round(performance.now() - pulseStart));
            const stats = latencyTracker.record(rttMs, true, activeUrl.split('?')[0]);
            lastLatencyMeasuredAt = new Date().toISOString();

            applyOfflineUIState(true);
            if (aodElements.pingValue) aodElements.pingValue.textContent = String(rttMs);
            if (aodElements.pingUnit) aodElements.pingUnit.textContent = 'MS';
            if (aodElements.pingLabel && aodElements.pingLabel.parentElement) {
                aodElements.pingLabel.parentElement.title =
                    'HTTP RTT (not ICMP ping) | last ' + rttMs + 'ms | avg ' +
                    stats.avgMs + 'ms | min ' + stats.minMs + 'ms (' + stats.successCount + '/' + stats.sampleCount + ')';
            }
            setTerminalStatus('HTTP_RTT // ' + rttMs + 'MS (AVG ' + stats.avgMs + 'MS)');
            triggerPacketPulse();
            return { ok: true, rttMs: rttMs, stats: stats, endpoint: activeUrl.split('?')[0], measuredAt: lastLatencyMeasuredAt };
        } catch (networkError) {
            if (timeoutId) window.clearTimeout(timeoutId);
            const stats = latencyTracker.record(null, false, urlCheck.url);

            if (!navigator.onLine) {
                applyOfflineUIState(false, 'AOD_SYNC_LOCAL // OFFLINE_READY');
            } else {
                if (aodElements.offlineBadge) aodElements.offlineBadge.hidden = true;
                if (aodElements.systemStateText) aodElements.systemStateText.textContent = 'LINK UNREACHABLE';
                if (aodElements.pingValue) aodElements.pingValue.textContent = '--';
                if (aodElements.pingUnit) aodElements.pingUnit.textContent = 'FAIL';
                updatePacketLossUI();
                setTerminalStatus('HTTP_RTT_FAILED // ' + (networkError && networkError.name === 'AbortError' ? 'TIMEOUT' : 'UNREACHABLE'));
            }
            return { ok: false, rttMs: null, stats: stats };
        }
    };

    const setTelemetryEndpoint = function(rawUrl) {
        if (!rawUrl || rawUrl === 'reset' || rawUrl === 'default') {
            telemetryConfig = Core.normalizeTelemetryConfig(null);
            resolvedStaticProbe = false;
            latencyTracker.reset();
            persistSettingsToAllStores();
            return { ok: true, endpoint: telemetryConfig.endpoint };
        }

        const check = Core.validateHttpUrl(rawUrl, true);
        if (!check.valid) {
            return { ok: false, error: check.reason };
        }
        telemetryConfig = Core.normalizeTelemetryConfig({
            enabled: telemetryConfig.enabled,
            endpoint: check.url,
            timeoutMs: telemetryConfig.timeoutMs
        });
        latencyTracker.reset();
        persistSettingsToAllStores();
        return { ok: true, endpoint: telemetryConfig.endpoint };
    };

    const stopNetworkPolling = function() {
        if (pollIntervalId !== null) {
            window.clearInterval(pollIntervalId);
            pollIntervalId = null;
        }
    };

    const startNetworkPolling = function() {
        stopNetworkPolling();
        if (document.hidden || telemetryConfig.enabled === false) return;
        pollIntervalId = window.setInterval(runSmartMatchingPulse, 8000);
    };

    const applyTelemetryToggleUI = function() {
        const enabled = telemetryConfig.enabled !== false;
        if (aodElements.telemetryToggleBtn) {
            aodElements.telemetryToggleBtn.textContent = enabled ? 'NET PROBE: ON' : 'NET PROBE: OFF';
            aodElements.telemetryToggleBtn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
        }
    };

    const toggleTelemetryPolling = function(forceState, silent) {
        const nextEnabled = typeof forceState === 'boolean'
            ? forceState
            : telemetryConfig.enabled === false;
        telemetryConfig = Core.normalizeTelemetryConfig({
            enabled: nextEnabled,
            endpoint: telemetryConfig.endpoint,
            timeoutMs: telemetryConfig.timeoutMs
        });
        persistSettingsToAllStores();
        applyTelemetryToggleUI();
        if (nextEnabled) {
            runSmartMatchingPulse();
            startNetworkPolling();
        } else {
            stopNetworkPolling();
            applyOfflineUIState(Boolean(navigator.onLine));
        }
        if (!silent) {
            const label = nextEnabled ? 'NET PROBE: ON' : 'NET PROBE: OFF';
            showToast(label);
            setTerminalStatus(label);
            appendConsoleLine('SYSTEM: ' + label);
        }
        return nextEnabled;
    };

    /**
     * Interactive Glow Spectrum Color Engine (100% Offline)
     */
    const refreshGlowToggleButton = function() {
        const isOn = Boolean(aodElements.body && aodElements.body.classList.contains('night-mode'));
        if (aodElements.glowBtn) {
            aodElements.glowBtn.classList.toggle('active', isOn);
            aodElements.glowBtn.setAttribute('aria-pressed', isOn ? 'true' : 'false');
        }
        if (aodElements.glowToggleBtn) {
            aodElements.glowToggleBtn.textContent = isOn ? 'GLOW: ON' : 'GLOW: OFF';
            aodElements.glowToggleBtn.classList.toggle('is-on', isOn);
            aodElements.glowToggleBtn.setAttribute('aria-pressed', isOn ? 'true' : 'false');
        }
    };

    const updateSpectrumCursorFromState = function() {
        if (!aodElements.spectrumCursor) return;
        const xPct = Math.max(0, Math.min(100, (spectrumState.hue / 360) * 100));
        const yPct = Math.max(0, Math.min(100, ((82 - spectrumState.light) / 50) * 100));
        aodElements.spectrumCursor.style.left = xPct + '%';
        aodElements.spectrumCursor.style.top = yPct + '%';
    };

    const renderGlowSpectrumCanvas = function() {
        const canvas = aodElements.glowSpectrumCanvas;
        if (!canvas || !canvas.getContext) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const w = canvas.width;
        const h = canvas.height;
        const sat = spectrumState.sat;

        const hueGrad = ctx.createLinearGradient(0, 0, w, 0);
        for (let stop = 0; stop <= 6; stop++) {
            const deg = stop * 60;
            hueGrad.addColorStop(stop / 6, 'hsl(' + deg + ', ' + sat + '%, 52%)');
        }
        ctx.fillStyle = hueGrad;
        ctx.fillRect(0, 0, w, h);

        const lumGrad = ctx.createLinearGradient(0, 0, 0, h);
        lumGrad.addColorStop(0, 'rgba(255, 255, 255, 0.62)');
        lumGrad.addColorStop(0.58, 'rgba(255, 255, 255, 0)');
        lumGrad.addColorStop(1, 'rgba(0, 0, 0, 0.48)');
        ctx.fillStyle = lumGrad;
        ctx.fillRect(0, 0, w, h);
    };

    const getGlowPalette = function() {
        return Core.normalizePalette(runtimeState.glowPalette);
    };

    const renderGlowPalette = function() {
        const listEl = aodElements.glowPaletteList;
        if (!listEl) return;
        listEl.textContent = '';

        const palette = getGlowPalette();
        palette.forEach(function(hex) {
            const chip = document.createElement('div');
            chip.className = 'glow-swatch-chip' + (hex === currentGlowHex ? ' is-selected' : '');
            chip.style.setProperty('--chip-color', hex);
            chip.setAttribute('role', 'button');
            chip.setAttribute('tabindex', '0');

            const selectChip = function() {
                applyGlowColor(hex, true, true);
                setTerminalStatus('GLOW_AURA // ' + hex);
                showToast('GLOW: ' + hex);
            };
            chip.addEventListener('click', selectChip);
            chip.addEventListener('keydown', function(ev) {
                if (ev.key === 'Enter' || ev.key === ' ') {
                    ev.preventDefault();
                    selectChip();
                }
            });

            const dot = document.createElement('span');
            dot.className = 'glow-chip-dot';
            chip.appendChild(dot);

            const label = document.createElement('span');
            label.textContent = hex;
            chip.appendChild(label);

            if (palette.length > 1) {
                const removeBtn = document.createElement('button');
                removeBtn.type = 'button';
                removeBtn.className = 'glow-chip-remove';
                removeBtn.textContent = '×';
                removeBtn.title = 'Remove ' + hex;
                removeBtn.setAttribute('aria-label', 'Remove color ' + hex);
                removeBtn.addEventListener('click', function(ev) {
                    ev.stopPropagation();
                    removeGlowColor(hex);
                });
                chip.appendChild(removeBtn);
            }

            listEl.appendChild(chip);
        });
    };

    const applyGlowColor = function(hex, activateGlow, syncSpectrum) {
        const valid = Core.normalizeHexColor(hex);
        if (!valid) return false;
        currentGlowHex = valid;
        runtimeState.glowColor = valid;

        const rgb = Core.hexToRgb(valid);
        const darkHex = '#' +
            Math.round(rgb.r * 0.34).toString(16).padStart(2, '0').toUpperCase() +
            Math.round(rgb.g * 0.34).toString(16).padStart(2, '0').toUpperCase() +
            Math.round(rgb.b * 0.34).toString(16).padStart(2, '0').toUpperCase();

        const rootStyle = document.documentElement.style;
        rootStyle.setProperty('--glow-color', valid);
        rootStyle.setProperty('--glow-dark', darkHex);
        rootStyle.setProperty('--glow-soft', 'rgba(' + rgb.r + ', ' + rgb.g + ', ' + rgb.b + ', 0.16)');
        rootStyle.setProperty('--glow-border', 'rgba(' + rgb.r + ', ' + rgb.g + ', ' + rgb.b + ', 0.48)');
        rootStyle.setProperty('--glow-shadow', 'rgba(' + rgb.r + ', ' + rgb.g + ', ' + rgb.b + ', 0.58)');

        persistSettingsToAllStores();
        lastClockRender.dotColor = '';

        if (aodElements.glowHexReadout) aodElements.glowHexReadout.textContent = valid;
        if (aodElements.glowPreviewSwatch) {
            aodElements.glowPreviewSwatch.style.backgroundColor = valid;
            aodElements.glowPreviewSwatch.style.boxShadow = '0 0 12px ' + valid;
        }

        if (syncSpectrum) {
            const hsl = Core.rgbToHsl(rgb.r, rgb.g, rgb.b);
            spectrumState.hue = hsl.h;
            spectrumState.sat = Math.max(25, Math.min(100, hsl.s || 100));
            spectrumState.light = Math.max(32, Math.min(82, hsl.l));
            if (aodElements.glowSatSlider) aodElements.glowSatSlider.value = String(spectrumState.sat);
            if (aodElements.glowSatReadout) aodElements.glowSatReadout.textContent = spectrumState.sat + '%';
            renderGlowSpectrumCanvas();
            updateSpectrumCursorFromState();
        }

        if (activateGlow) {
            toggleNightMode(true, true);
        }

        renderClockTick(new Date());
        renderGlowPalette();
        return true;
    };

    const addCurrentGlowColor = function() {
        const hex = Core.normalizeHexColor(currentGlowHex);
        if (!hex) return;
        const palette = getGlowPalette();
        if (!palette.includes(hex)) {
            palette.push(hex);
            runtimeState.glowPalette = Core.normalizePalette(palette);
            persistSettingsToAllStores();
            showToast('ADDED GLOW: ' + hex);
            appendConsoleLine('ADDED GLOW COLOR -> ' + hex);
        } else {
            showToast('ALREADY IN PALETTE: ' + hex);
        }
        applyGlowColor(hex, true, false);
    };

    const removeGlowColor = function(hex) {
        const palette = getGlowPalette().filter(function(item) {
            return item !== hex;
        });
        if (palette.length === 0) return;
        runtimeState.glowPalette = palette;
        persistSettingsToAllStores();
        if (currentGlowHex === hex) {
            applyGlowColor(palette[0], Boolean(aodElements.body && aodElements.body.classList.contains('night-mode')), true);
        } else {
            renderGlowPalette();
        }
        showToast('REMOVED ' + hex);
    };

    const handleSaturationSlide = function(val) {
        spectrumState.sat = Math.max(25, Math.min(100, Number(val) || 100));
        if (aodElements.glowSatReadout) {
            aodElements.glowSatReadout.textContent = spectrumState.sat + '%';
        }
        renderGlowSpectrumCanvas();
        const pickedHex = Core.hslToHex(spectrumState.hue, spectrumState.sat, spectrumState.light);
        applyGlowColor(pickedHex, true, false);
    };

    const pickFromSpectrumPointer = function(clientX, clientY) {
        const stage = aodElements.spectrumStage;
        if (!stage || !stage.getBoundingClientRect) return;
        const rect = stage.getBoundingClientRect();
        if (!rect.width || !rect.height) return;

        const xRatio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
        const yRatio = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));

        spectrumState.hue = Math.round(xRatio * 360);
        spectrumState.light = Math.round(82 - yRatio * 50);
        updateSpectrumCursorFromState();

        const pickedHex = Core.hslToHex(spectrumState.hue, spectrumState.sat, spectrumState.light);
        applyGlowColor(pickedHex, true, false);
    };

    const setupGlowSpectrumInteractions = function() {
        const canvas = aodElements.glowSpectrumCanvas;
        if (!canvas || !canvas.addEventListener) return;

        let dragging = false;
        canvas.addEventListener('pointerdown', function(ev) {
            dragging = true;
            if (canvas.setPointerCapture) {
                try { canvas.setPointerCapture(ev.pointerId); } catch (e) {}
            }
            pickFromSpectrumPointer(ev.clientX, ev.clientY);
        });
        canvas.addEventListener('pointermove', function(ev) {
            if (!dragging) return;
            pickFromSpectrumPointer(ev.clientX, ev.clientY);
        });
        const stopDrag = function() {
            if (!dragging) return;
            dragging = false;
            setTerminalStatus('GLOW_AURA // ' + currentGlowHex);
        };
        canvas.addEventListener('pointerup', stopDrag);
        canvas.addEventListener('pointercancel', stopDrag);
    };

    const openGlowModal = function() {
        if (!aodElements.glowModal) return;
        captureModalFocus();
        aodElements.glowModal.hidden = false;
        renderGlowSpectrumCanvas();
        updateSpectrumCursorFromState();
        renderGlowPalette();
        refreshGlowToggleButton();
        if (aodElements.closeGlowBtn && typeof aodElements.closeGlowBtn.focus === 'function') {
            aodElements.closeGlowBtn.focus();
        }
    };

    const closeGlowModal = function() {
        if (aodElements.glowModal && !aodElements.glowModal.hidden) {
            aodElements.glowModal.hidden = true;
            restoreModalFocus();
        }
    };

    const applySelectedGlowColor = function() {
        applyGlowColor(currentGlowHex, true, false);
        closeGlowModal();
        setTerminalStatus('GLOW_APPLIED // ' + currentGlowHex);
        showToast('APPLIED GLOW: ' + currentGlowHex);
        appendConsoleLine('APPLIED GLOW COLOR -> ' + currentGlowHex);
    };

    const applyColorToGlowButton = function(hexOverride, silent) {
        const targetHex = Core.normalizeHexColor(hexOverride || currentGlowHex);
        if (!targetHex) return;

        runtimeState.glowBtnColor = targetHex;
        const rgb = Core.hexToRgb(targetHex);
        const btn = aodElements.glowBtn;
        if (btn) {
            btn.style.setProperty('--glow-btn-color', targetHex);
            btn.style.setProperty('--glow-btn-bg', 'rgba(' + rgb.r + ', ' + rgb.g + ', ' + rgb.b + ', 0.20)');
            btn.style.setProperty('--glow-btn-border', 'rgba(' + rgb.r + ', ' + rgb.g + ', ' + rgb.b + ', 0.65)');
            btn.style.setProperty('--glow-btn-shadow', 'rgba(' + rgb.r + ', ' + rgb.g + ', ' + rgb.b + ', 0.65)');
            btn.classList.add('has-button-glow');
        }

        if (aodElements.glowBtnColorDot) {
            aodElements.glowBtnColorDot.style.backgroundColor = targetHex;
            aodElements.glowBtnColorDot.style.boxShadow = '0 0 8px ' + targetHex;
        }
        if (aodElements.glowBtnColorReadout) {
            aodElements.glowBtnColorReadout.textContent = targetHex;
        }

        persistSettingsToAllStores();

        if (!silent) {
            setTerminalStatus('GLOW_BTN_COLOR // ' + targetHex);
            showToast('GLOW BTN: ' + targetHex);
            appendConsoleLine('GLOW BUTTON COLOR -> ' + targetHex);
        }
    };

    const resetGlowButtonColor = function(silent) {
        runtimeState.glowBtnColor = '';
        const btn = aodElements.glowBtn;
        if (btn) {
            btn.classList.remove('has-button-glow');
            btn.style.removeProperty('--glow-btn-color');
            btn.style.removeProperty('--glow-btn-bg');
            btn.style.removeProperty('--glow-btn-border');
            btn.style.removeProperty('--glow-btn-shadow');
        }

        if (aodElements.glowBtnColorDot) {
            aodElements.glowBtnColorDot.style.backgroundColor = 'rgba(255, 255, 255, 0.35)';
            aodElements.glowBtnColorDot.style.boxShadow = 'none';
        }
        if (aodElements.glowBtnColorReadout) {
            aodElements.glowBtnColorReadout.textContent = 'DEFAULT';
        }

        persistSettingsToAllStores();

        if (!silent) {
            setTerminalStatus('GLOW_BTN_COLOR // DEFAULT');
            showToast('GLOW BTN: DEFAULT');
            appendConsoleLine('GLOW BUTTON COLOR -> DEFAULT');
        }
    };

    const toggleNightMode = function(forceState, silent) {
        const nextState = typeof forceState === 'boolean'
            ? forceState
            : !(aodElements.body && aodElements.body.classList.contains('night-mode'));

        runtimeState.nightMode = nextState;
        if (aodElements.body) {
            aodElements.body.classList.toggle('night-mode', nextState);
        }
        lastClockRender.dotColor = '';
        renderClockTick(new Date());
        refreshGlowToggleButton();
        persistSettingsToAllStores();

        if (!silent) {
            const msg = nextState ? ('GLOW_MODE // ' + currentGlowHex) : 'GLOW_MODE // ZEN_ACTIVE';
            setTerminalStatus(msg);
            showToast(nextState ? ('GLOW: ' + currentGlowHex) : 'GLOW: OFF');
            appendConsoleLine('SYSTEM: ' + msg);
        }
    };

    const applyFontPreference = function(fontKey, silent) {
        const useAlexana = fontKey === 'alexana';
        runtimeState.font = useAlexana ? 'alexana' : 'nevera';
        if (aodElements.body) {
            aodElements.body.classList.toggle('font-alexana', useAlexana);
        }
        if (aodElements.fontBtn) {
            aodElements.fontBtn.classList.toggle('font-active', useAlexana);
            aodElements.fontBtn.textContent = useAlexana ? 'ALEX' : 'FONT';
        }
        persistSettingsToAllStores();

        if (useAlexana && document.fonts && document.fonts.load) {
            document.fonts.load('16px Alexana').catch(function() {});
        }

        if (!silent) {
            const msg = useAlexana ? 'FONT_ENGINE // ALEXANA' : 'FONT_ENGINE // NEVERA';
            setTerminalStatus(msg);
            showToast(useAlexana ? 'FONT: ALEXANA' : 'FONT: NEVERA');
            appendConsoleLine('SYSTEM: ' + msg);
        }
    };

    const toggleFontFamily = function(targetFont) {
        const currentIsAlexana = Boolean(aodElements.body && aodElements.body.classList.contains('font-alexana'));
        const nextFont = targetFont ? String(targetFont).toLowerCase() : (currentIsAlexana ? 'nevera' : 'alexana');
        applyFontPreference(nextFont === 'alexana' ? 'alexana' : 'nevera', false);
    };

    const applyClockFormatPreference = function(formatKey, silent) {
        const clean = Core.VALID_CLOCK_FORMATS.includes(String(formatKey || '').toLowerCase())
            ? String(formatKey).toLowerCase()
            : '12h';
        runtimeState.clockFormat = clean;
        if (aodElements.clockFormatBtn) {
            aodElements.clockFormatBtn.textContent = 'CLOCK: ' + clean.toUpperCase();
            aodElements.clockFormatBtn.setAttribute('aria-pressed', clean === '24h' ? 'true' : 'false');
        }
        resetClockRenderCache();
        renderClockTick(new Date());
        persistSettingsToAllStores();

        if (!silent) {
            const msg = 'CLOCK_FORMAT // ' + clean.toUpperCase();
            setTerminalStatus(msg);
            showToast('CLOCK: ' + clean.toUpperCase());
            appendConsoleLine('SYSTEM: ' + msg);
        }
        return clean;
    };

    const toggleClockFormat = function(targetFormat) {
        const next = targetFormat
            ? String(targetFormat).toLowerCase()
            : (runtimeState.clockFormat === '24h' ? '12h' : '24h');
        return applyClockFormatPreference(next, false);
    };

    const copyTextWithFallback = async function(text) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            try {
                await navigator.clipboard.writeText(text);
                return true;
            } catch (err) {}
        }
        try {
            const temp = document.createElement('textarea');
            temp.value = text;
            temp.setAttribute('readonly', '');
            temp.style.position = 'fixed';
            temp.style.opacity = '0';
            document.body.appendChild(temp);
            temp.select();
            const ok = document.execCommand('copy');
            document.body.removeChild(temp);
            return ok;
        } catch (err) {
            return false;
        }
    };

    const copyTime = async function() {
        const timeStr = (aodElements.mainClock ? aodElements.mainClock.textContent : '00:00') + ':' +
                        (aodElements.secPulse ? aodElements.secPulse.textContent : '00') + ' ' +
                        (aodElements.amPmLabel ? aodElements.amPmLabel.textContent : '');
        const dateStr = aodElements.fullDate ? aodElements.fullDate.textContent : '';
        const fullCopy = timeStr.trim() + (dateStr ? ' — ' + dateStr : '');

        const copied = await copyTextWithFallback(fullCopy);
        const status = copied ? 'CLIPBOARD_SYNCED // ' + timeStr.trim() : 'TIME_SNAPSHOT // ' + timeStr.trim();
        setTerminalStatus(status);
        showToast(copied ? 'COPIED ' + timeStr.trim() : timeStr.trim());
        appendConsoleLine('CMD COPY -> ' + fullCopy);
    };

    const reloadApp = function() {
        const hasSwController = 'serviceWorker' in navigator && Boolean(navigator.serviceWorker.controller);
        if (!navigator.onLine && !hasSwController) {
            updateResponsiveLayout();
            applyOfflineUIState(false);
            triggerPacketPulse();
            setTerminalStatus('SOFT_RELOAD // LOCAL_REFRESH');
            showToast('SOFT RELOAD COMPLETE');
            return;
        }
        setTerminalStatus('AOD_RELOAD // LOCAL_CACHE');
        showToast('RELOADING FROM CACHE...');
        window.setTimeout(function() {
            window.location.reload();
        }, 120);
    };

    /**
     * Local Packet Engine (Create, Read, Search/Filter, Update w/ Status History, Archive, Delete w/ Confirmation, Export, Import)
     */
    const updatePacketRecordStatus = function(packetId, nextStatus, extraFields) {
        let updated = null;
        const nextList = runtimeState.packets.map(function(pkt) {
            if (pkt.id !== packetId) return pkt;
            updated = Core.appendPacketStatusHistory(pkt, nextStatus, extraFields);
            return updated;
        });
        if (!updated) return { ok: false, packet: null };
        const res = persistPacketsToAllStores(nextList);
        return { ok: res.ok, packet: updated, error: res.error };
    };

    const setPacketArchived = function(idOrShortId, archived) {
        const res = Core.setPacketArchivedInList(runtimeState.packets, idOrShortId, archived);
        if (!res.ok) return res;
        const saveRes = persistPacketsToAllStores(res.packets);
        return Object.assign({}, res, { saved: saveRes.ok });
    };

    const buildSnapshotPacket = function(customNote, packetType) {
        const timeStr = (aodElements.mainClock ? aodElements.mainClock.textContent : '00:00') + ':' +
                        (aodElements.secPulse ? aodElements.secPulse.textContent : '00') + ' ' +
                        (aodElements.amPmLabel ? aodElements.amPmLabel.textContent : '');
        const dateStr = aodElements.fullDate ? aodElements.fullDate.textContent : '';
        const created = Core.createPacketRecord({
            time: timeStr.trim(),
            date: dateStr,
            mode: aodElements.body && aodElements.body.classList.contains('night-mode') ? 'AMBER' : 'ZEN',
            network: navigator.onLine ? 'ONLINE' : 'OFFLINE',
            note: customNote || 'ZEN_SNAPSHOT',
            type: packetType,
            font: runtimeState.font,
            glowColor: runtimeState.glowColor,
            existingPackets: runtimeState.packets,
            maxLimit: Core.MAX_IDB_PACKETS
        });

        const saveRes = persistPacketsToAllStores(created.packets);
        return {
            ok: saveRes.ok,
            error: saveRes.error || null,
            quotaExceeded: Boolean(saveRes.quotaExceeded),
            packet: created.packet,
            total: saveRes.total
        };
    };

    const setTransportHandler = function(handlerFn) {
        remoteTransportHandler = typeof handlerFn === 'function' ? handlerFn : null;
    };

    const sendCommandPacket = async function(customNote) {
        const saved = buildSnapshotPacket(customNote, customNote ? 'NOTE' : 'SNAPSHOT');
        if (!saved.ok) {
            const msg = saved.quotaExceeded ? 'OUTBOX FULL — EXPORT & CLEAR OLD PACKETS' : 'LOCAL STORAGE UNAVAILABLE';
            appendConsoleLine('ERROR: PACKET NOT SAVED (' + msg + ')');
            setTerminalStatus('SAVE_FAILED // ' + (saved.error || 'STORAGE_ERR'));
            showToast(msg);
            return saved;
        }

        triggerPacketPulse();
        const shortId = Core.formatPacketShortId(saved.packet.id);

        if (remoteTransportHandler && navigator.onLine) {
            try {
                const txResult = await remoteTransportHandler(saved.packet);
                if (txResult && txResult.ok) {
                    const nextStatus = txResult.acknowledged ? 'ACKNOWLEDGED' : 'TRANSMITTED';
                    const extra = txResult.acknowledged
                        ? { transmittedAt: new Date().toISOString(), acknowledgedAt: new Date().toISOString() }
                        : { transmittedAt: new Date().toISOString() };
                    const updated = updatePacketRecordStatus(saved.packet.id, nextStatus, extra);
                    setTerminalStatus(nextStatus + ' // ' + shortId);
                    appendConsoleLine(nextStatus + ' -> ' + saved.packet.id + ' (' + saved.packet.note + ')');
                    showToast(nextStatus + ': ' + shortId);
                    return Object.assign({}, saved, { packet: updated.packet || saved.packet });
                }
            } catch (txErr) {
                appendConsoleLine('REMOTE TRANSPORT FAILED — KEPT IN LOCAL OUTBOX: ' + shortId);
            }
        }

        setTerminalStatus('STORED_LOCALLY // ' + shortId);
        appendConsoleLine(
            'SAVED LOCAL PACKET -> ' + saved.packet.id + ' [' + saved.packet.type + ' | ' + saved.packet.status + ']' +
            (customNote ? ' — ' + saved.packet.note : '')
        );

        const shareData = {
            title: 'Autai-_- Zen Snapshot',
            text: 'ZEN AOD ' + saved.packet.time + ' (' + saved.packet.date + ') [' + saved.packet.id + ']'
        };
        const canShareNow = navigator.share && (!navigator.canShare || navigator.canShare(shareData));
        if (canShareNow && !customNote) {
            try {
                await navigator.share(shareData);
                const updatedShare = updatePacketRecordStatus(saved.packet.id, 'SHARED');
                setTerminalStatus('SHARED // ' + shortId);
                showToast('SHARED & SAVED: ' + shortId);
                return Object.assign({}, saved, { packet: updatedShare.packet || saved.packet });
            } catch (shareErr) {}
        }

        showToast('STORED LOCALLY: ' + shortId + ' (' + saved.total + ')');
        return saved;
    };

    /**
     * Scoped Backup Export & Validated Restore Preview (full, settings, packets, palette, logs)
     */
    const exportFullBackup = async function(scopeOverride) {
        const rawScope = typeof scopeOverride === 'string'
            ? scopeOverride
            : (aodElements.backupScopeSelect ? aodElements.backupScopeSelect.value : 'full');
        const scope = Core.BACKUP_SCOPES.includes(String(rawScope || 'full').toLowerCase())
            ? String(rawScope || 'full').toLowerCase()
            : 'full';

        const backupObj = Core.createBackupPayload({
            scope: scope,
            nightMode: runtimeState.nightMode,
            glowColor: runtimeState.glowColor,
            glowBtnColor: runtimeState.glowBtnColor,
            glowPalette: runtimeState.glowPalette,
            font: runtimeState.font,
            clockFormat: runtimeState.clockFormat,
            reducedMotion: runtimeState.reducedMotion,
            wakeLockEnabled: runtimeState.wakeLockEnabled,
            telemetryConfig: telemetryConfig,
            tempConfig: temperatureProvider.getConfig(),
            packets: runtimeState.packets,
            consoleHistory: runtimeState.consoleHistory,
            sourceProtocol: window.location.protocol
        });

        const filename = scope === 'full'
            ? 'autai-zen-backup.json'
            : 'autai-zen-backup-' + scope + '.json';
        const jsonStr = JSON.stringify(backupObj, null, 2);
        const saveRes = await saveTextFileWithFallback(
            filename,
            jsonStr,
            'application/json',
            'Autai Zen Backup (' + scope + ')'
        );

        if (!saveRes.ok) {
            if (!saveRes.cancelled) {
                appendConsoleLine('BACKUP FAILED: ' + (saveRes.error || 'WRITE_ERROR'));
                showToast('BACKUP FAILED');
            }
            return saveRes;
        }

        runtimeState.lastBackupAt = backupObj.exportedAt;
        storageManager.writeJson(STORAGE_KEYS.LAST_BACKUP_AT, runtimeState.lastBackupAt);
        idbManager.saveMeta({ lastBackupAt: runtimeState.lastBackupAt }).catch(function() {});
        idbManager.recordBackupMetadata({
            scope: scope,
            filename: filename,
            method: saveRes.method,
            meta: backupObj.meta
        }).catch(function() {});

        appendConsoleLine(
            scope.toUpperCase() + ' BACKUP SAVED (' + filename + ' | ' +
            backupObj.meta.totalPackets + ' PKTS, ' +
            backupObj.meta.totalPaletteColors + ' COLORS) VIA ' + saveRes.method.toUpperCase() + '.'
        );
        setTerminalStatus('BACKUP_' + scope.toUpperCase() + ' // SAVED');
        showToast(scope.toUpperCase() + ' BACKUP SAVED');
        return Object.assign({ ok: true, scope: scope, filename: filename, backup: backupObj }, saveRes);
    };

    const openRestorePreviewFromText = function(rawJsonText) {
        const previewRes = Core.parseAndPreviewBackup(rawJsonText, runtimeState.packets);
        if (!previewRes.ok) {
            appendConsoleLine('RESTORE REJECTED: ' + previewRes.error);
            showToast('INVALID BACKUP: ' + previewRes.error);
            return previewRes;
        }

        pendingRestorePreview = previewRes;
        const p = previewRes.preview;
        if (aodElements.restorePreviewSummary) {
            aodElements.restorePreviewSummary.textContent =
                'Backup v' + p.schemaVersion + ' (' + p.exportedAt + '): ' +
                p.packetCount + ' packets (' + p.newPacketsCount + ' new), ' +
                p.paletteCount + ' palette colors, ' + p.logCount + ' logs' +
                (p.integrityVerified ? ' | Checksum OK.' : '.') +
                (p.warnings.length ? ' Warnings: ' + p.warnings.join(', ') : '');
        }
        if (aodElements.restoreOptSettings) {
            aodElements.restoreOptSettings.disabled = !p.hasSettings;
            aodElements.restoreOptSettings.checked = p.hasSettings;
        }
        if (aodElements.restoreOptPalette) {
            aodElements.restoreOptPalette.disabled = !p.hasPalette;
            aodElements.restoreOptPalette.checked = p.hasPalette;
        }
        if (aodElements.restoreOptPackets) {
            aodElements.restoreOptPackets.disabled = p.packetCount === 0;
            aodElements.restoreOptPackets.checked = p.packetCount > 0;
        }
        if (aodElements.restoreOptLogs) {
            aodElements.restoreOptLogs.disabled = p.logCount === 0;
            aodElements.restoreOptLogs.checked = p.logCount > 0 && p.scope === 'logs';
        }
        if (aodElements.restoreReplaceCheck) {
            aodElements.restoreReplaceCheck.checked = false;
        }
        if (aodElements.restoreModal) {
            captureModalFocus();
            aodElements.restoreModal.hidden = false;
            if (aodElements.confirmRestoreBtn && typeof aodElements.confirmRestoreBtn.focus === 'function') {
                aodElements.confirmRestoreBtn.focus();
            }
        }
        return previewRes;
    };

    const closeRestoreModal = function() {
        pendingRestorePreview = null;
        if (aodElements.restoreModal && !aodElements.restoreModal.hidden) {
            aodElements.restoreModal.hidden = true;
            restoreModalFocus();
        }
    };

    const confirmApplyBackup = function() {
        if (!pendingRestorePreview || !pendingRestorePreview.ok) {
            return { ok: false, error: 'NO_PENDING_RESTORE' };
        }

        const selection = {
            settings: Boolean(aodElements.restoreOptSettings && aodElements.restoreOptSettings.checked),
            palette: Boolean(aodElements.restoreOptPalette && aodElements.restoreOptPalette.checked),
            packets: Boolean(aodElements.restoreOptPackets && aodElements.restoreOptPackets.checked),
            logs: Boolean(aodElements.restoreOptLogs && aodElements.restoreOptLogs.checked)
        };
        const mode = aodElements.restoreReplaceCheck && aodElements.restoreReplaceCheck.checked ? 'replace' : 'merge';

        const applied = Core.applyBackupSelection({
            currentState: {
                nightMode: runtimeState.nightMode,
                glowColor: runtimeState.glowColor,
                glowBtnColor: runtimeState.glowBtnColor,
                glowPalette: runtimeState.glowPalette,
                font: runtimeState.font,
                clockFormat: runtimeState.clockFormat,
                reducedMotion: runtimeState.reducedMotion,
                wakeLockEnabled: runtimeState.wakeLockEnabled,
                telemetryConfig: telemetryConfig,
                tempConfig: temperatureProvider.getConfig()
            },
            currentPackets: runtimeState.packets,
            currentLogs: runtimeState.consoleHistory,
            backupData: pendingRestorePreview.data,
            selection: selection,
            mode: mode
        });

        runtimeState.glowPalette = applied.state.glowPalette;
        if (selection.settings) {
            telemetryConfig = Core.normalizeTelemetryConfig(applied.state.telemetryConfig);
            resolvedStaticProbe = false;
            applyTelemetryToggleUI();
            if (telemetryConfig.enabled === false) {
                stopNetworkPolling();
            } else {
                startNetworkPolling();
            }
            const nextTemp = applied.state.tempConfig;
            if (nextTemp && nextTemp.mode === 'manual') {
                temperatureProvider.setManualReading(nextTemp.value, nextTemp.unit);
            } else {
                temperatureProvider.reset();
            }
            renderTemperatureDisplay();
            applyFontPreference(applied.state.font, true);
            applyClockFormatPreference(applied.state.clockFormat || '12h', true);
            applyReducedMotionPreference(applied.state.reducedMotion || 'auto', true);
            applyWakeLockState(Boolean(applied.state.wakeLockEnabled), true);
            applyGlowColor(applied.state.glowColor, applied.state.nightMode, true);
            if (applied.state.glowBtnColor) {
                applyColorToGlowButton(applied.state.glowBtnColor, true);
            } else {
                resetGlowButtonColor(true);
            }
            toggleNightMode(applied.state.nightMode, true);
        } else if (selection.palette) {
            persistSettingsToAllStores();
            renderGlowPalette();
        }

        if (selection.packets) {
            persistPacketsToAllStores(applied.packets);
        }
        if (selection.logs) {
            persistLogsToAllStores(applied.consoleHistory);
            renderConsoleHistory(applied.consoleHistory);
        }

        closeRestoreModal();
        appendConsoleLine('BACKUP RESTORED (' + mode.toUpperCase() + '): ' + runtimeState.packets.length + ' PACKETS.');
        setTerminalStatus('RESTORE_COMPLETE // ' + runtimeState.packets.length + ' PKTS');
        showToast('RESTORE COMPLETE');
        return { ok: true, packetsCount: runtimeState.packets.length };
    };

    /**
     * Local Diagnostics Subsystem + Display / Wake Lock & Reduced Motion Controls
     */
    const updateWakeLockUI = function(badgeLabel) {
        const supported = Boolean(navigator.wakeLock && typeof navigator.wakeLock.request === 'function');
        if (aodElements.wakeLockToggleBtn) {
            if (!supported) {
                aodElements.wakeLockToggleBtn.textContent = 'WAKE LOCK: N/A';
                aodElements.wakeLockToggleBtn.disabled = true;
            } else {
                aodElements.wakeLockToggleBtn.disabled = false;
                aodElements.wakeLockToggleBtn.textContent = runtimeState.wakeLockEnabled ? 'WAKE LOCK: ON' : 'WAKE LOCK: OFF';
            }
        }
        if (aodElements.wakeLockBadge) {
            aodElements.wakeLockBadge.textContent = badgeLabel ||
                (!supported ? 'UNSUPPORTED' : (wakeLockSentinel ? 'ACTIVE' : (runtimeState.wakeLockEnabled ? 'REQUESTED' : 'SLEEP POLICY')));
        }
        if (aodElements.wakeLockHint) {
            aodElements.wakeLockHint.textContent = !supported
                ? 'Screen Wake Lock API is not exposed in this browser context. iPadOS Auto-Lock controls screen sleep.'
                : (wakeLockSentinel
                    ? 'Screen Wake Lock is active while Zen AOD stays visible in foreground. iPadOS Lock Screen and Low Power Mode policies can still override.'
                    : 'Screen Wake Lock only requests keeping the screen awake while Zen AOD is in the foreground; iPadOS system Auto-Lock, Lock Screen, and Low Power Mode policies still apply.');
        }
    };

    const releaseWakeLock = async function() {
        if (!wakeLockSentinel) return;
        const sentinel = wakeLockSentinel;
        wakeLockSentinel = null;
        try {
            if (typeof sentinel.release === 'function') {
                await sentinel.release();
            }
        } catch (err) {}
        updateWakeLockUI(runtimeState.wakeLockEnabled ? 'PAUSED' : 'OFF');
    };

    const requestWakeLock = async function() {
        if (!navigator.wakeLock || typeof navigator.wakeLock.request !== 'function') {
            updateWakeLockUI('UNSUPPORTED');
            return { ok: false, unsupported: true, active: false };
        }
        if (document.hidden) {
            updateWakeLockUI('PAUSED');
            return { ok: false, hidden: true, active: false };
        }
        try {
            if (wakeLockSentinel) {
                updateWakeLockUI('ACTIVE');
                return { ok: true, active: true };
            }
            const sentinel = await navigator.wakeLock.request('screen');
            wakeLockSentinel = sentinel;
            if (sentinel && typeof sentinel.addEventListener === 'function') {
                sentinel.addEventListener('release', function() {
                    if (wakeLockSentinel === sentinel) {
                        wakeLockSentinel = null;
                        updateWakeLockUI(runtimeState.wakeLockEnabled ? 'RELEASED' : 'OFF');
                    }
                });
            }
            updateWakeLockUI('ACTIVE');
            return { ok: true, active: true };
        } catch (err) {
            wakeLockSentinel = null;
            updateWakeLockUI('SLEEP POLICY');
            return { ok: false, error: err && err.name ? err.name : 'WAKE_LOCK_BLOCKED', active: false };
        }
    };

    const applyWakeLockState = async function(enabled, silent) {
        runtimeState.wakeLockEnabled = Boolean(enabled);
        persistSettingsToAllStores();

        let statusRes;
        if (runtimeState.wakeLockEnabled) {
            statusRes = await requestWakeLock();
        } else {
            await releaseWakeLock();
            statusRes = { ok: true, active: false };
        }

        if (!silent) {
            const label = statusRes && statusRes.unsupported
                ? 'WAKE LOCK UNSUPPORTED'
                : (runtimeState.wakeLockEnabled
                    ? (statusRes.active ? 'WAKE LOCK: ACTIVE' : 'WAKE LOCK: BLOCKED BY OS')
                    : 'WAKE LOCK: OFF');
            showToast(label);
            setTerminalStatus(label);
            appendConsoleLine('SYSTEM: ' + label);
        }
        return statusRes;
    };

    const toggleWakeLock = function() {
        return applyWakeLockState(!runtimeState.wakeLockEnabled, false);
    };

    const applyReducedMotionPreference = function(mode, silent) {
        const cleanMode = Core.VALID_MOTION_MODES.includes(String(mode || '').toLowerCase())
            ? String(mode || '').toLowerCase()
            : 'auto';
        runtimeState.reducedMotion = cleanMode;
        const effectiveReduced = prefersReducedMotion();
        if (aodElements.body) {
            aodElements.body.classList.toggle('reduced-motion', effectiveReduced);
        }
        if (aodElements.reducedMotionBtn) {
            aodElements.reducedMotionBtn.textContent = 'MOTION: ' + cleanMode.toUpperCase();
        }
        persistSettingsToAllStores();

        if (!silent) {
            const msg = 'MOTION_MODE // ' + cleanMode.toUpperCase();
            setTerminalStatus(msg);
            showToast('MOTION: ' + cleanMode.toUpperCase());
            appendConsoleLine('SYSTEM: ' + msg);
        }
        return cleanMode;
    };

    const cycleReducedMotion = function() {
        const order = Core.VALID_MOTION_MODES;
        const idx = order.indexOf(runtimeState.reducedMotion);
        const next = order[(idx + 1) % order.length];
        return applyReducedMotionPreference(next, false);
    };

    const collectLocalDiagnostics = async function() {
        const swSupported = 'serviceWorker' in navigator;
        const swReg = swSupported && navigator.serviceWorker.getRegistration
            ? await navigator.serviceWorker.getRegistration().catch(function() { return null; })
            : null;
        const cacheDiag = await querySwCacheDiagnostics();

        let storageEstimate = { supported: false, usageBytes: null, quotaBytes: null };
        if (navigator.storage && typeof navigator.storage.estimate === 'function') {
            try {
                const est = await navigator.storage.estimate();
                storageEstimate = {
                    supported: true,
                    usageBytes: typeof est.usage === 'number' ? est.usage : null,
                    quotaBytes: typeof est.quota === 'number' ? est.quota : null
                };
            } catch (e) {}
        }

        const pendingLocalPackets = runtimeState.packets.filter(function(p) {
            return p.status === 'LOCAL_ONLY' || p.status === 'STORED_LOCALLY' || p.status === 'CREATED';
        }).length;
        const archivedPackets = runtimeState.packets.filter(function(p) {
            return Boolean(p.archived);
        }).length;

        let storagePersisted = 'UNSUPPORTED';
        if (navigator.storage && typeof navigator.storage.persisted === 'function') {
            try {
                storagePersisted = (await navigator.storage.persisted()) ? 'GRANTED' : 'BEST_EFFORT';
            } catch (e) {
                storagePersisted = 'UNAVAILABLE';
            }
        }

        const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection || null;
        const connectionInfo = conn
            ? {
                effectiveType: conn.effectiveType || 'unknown',
                rtt: typeof conn.rtt === 'number' ? conn.rtt : null,
                saveData: Boolean(conn.saveData)
            }
            : null;
        const rttStats = latencyTracker.getStats();

        const isFile = window.location.protocol === 'file:';
        const runtimeStatus = isFile
            ? 'STANDALONE_FILE_MODE'
            : (storageManager.isAvailable() || idbManager.isAvailable())
                ? 'HEALTHY_LOCAL_READY'
                : 'DEGRADED_STORAGE';

        const diag = {
            appVersion: Core.APP_VERSION,
            platform: navigator.platform || 'UNKNOWN',
            online: Boolean(navigator.onLine),
            protocol: window.location.protocol,
            standaloneMode: isStandaloneMode(),
            layoutMode: aodElements.body ? aodElements.body.getAttribute('data-layout') : 'wide',
            clockFormat: runtimeState.clockFormat,
            indexedDbAvailable: idbManager.isAvailable(),
            dbName: Core.IDB_NAME,
            dbVersion: Core.IDB_VERSION,
            idbStores: idbManager.getStoreNames(),
            localStorageAvailable: storageManager.isAvailable(),
            schemaVersion: Core.SCHEMA_VERSION,
            storagePersisted: storagePersisted,
            cacheAvailable: typeof caches !== 'undefined',
            cacheStatus: cacheDiag ? (cacheDiag.cacheName + ' (' + cacheDiag.essentialCached + '/' + cacheDiag.essentialTotal + ')') : (isFile ? 'N/A (file://)' : 'UNAVAILABLE_OR_SYNCING'),
            serviceWorkerStatus: !swSupported ? 'UNSUPPORTED' : (navigator.serviceWorker.controller ? 'ACTIVE' : (swReg ? 'REGISTERED' : 'NOT_ACTIVE')),
            telemetryEnabled: telemetryConfig.enabled !== false,
            lastLatencyMeasuredAt: lastLatencyMeasuredAt || 'NONE',
            rttStats: rttStats,
            connectionInfo: connectionInfo,
            wakeLockSupported: Boolean(navigator.wakeLock && typeof navigator.wakeLock.request === 'function'),
            wakeLockEnabled: runtimeState.wakeLockEnabled,
            wakeLockActive: Boolean(wakeLockSentinel),
            reducedMotion: runtimeState.reducedMotion,
            storageEstimate: storageEstimate,
            fontsBundled: 'Nevera-Regular.otf + Alexana.woff',
            totalPackets: runtimeState.packets.length,
            pendingLocalPackets: pendingLocalPackets,
            archivedPackets: archivedPackets,
            lastBackupAt: runtimeState.lastBackupAt || 'NEVER',
            lastInitializedAt: runtimeState.lastInitializedAt || 'UNKNOWN',
            runtimeStatus: runtimeStatus
        };

        idbManager.recordDiagnosticSnapshot(diag).catch(function() {});
        return diag;
    };

    const requestPersistentStorage = async function(silent) {
        if (!navigator.storage || typeof navigator.storage.persist !== 'function') {
            if (!silent) {
                showToast('PERSISTENT STORAGE UNSUPPORTED');
                appendConsoleLine('STORAGE PERSISTENCE API UNSUPPORTED BY THIS BROWSER.');
            }
            return { ok: false, persisted: false, unsupported: true };
        }
        try {
            const granted = await navigator.storage.persist();
            if (!silent) {
                const msg = granted ? 'PERSISTENT STORAGE GRANTED' : 'STORAGE: BEST-EFFORT (OS MANAGED)';
                showToast(msg);
                setTerminalStatus(granted ? 'STORAGE_PERSISTED' : 'STORAGE_BEST_EFFORT');
                appendConsoleLine('SYSTEM: ' + msg);
            }
            if (aodElements.diagnosticsModal && !aodElements.diagnosticsModal.hidden) {
                renderDiagnosticsModal();
            }
            return { ok: true, persisted: Boolean(granted), unsupported: false };
        } catch (err) {
            return { ok: false, persisted: false, error: 'PERSIST_FAILED' };
        }
    };

    const exportDiagnosticsJson = async function() {
        const diag = await collectLocalDiagnostics();
        const payload = JSON.stringify({
            schema: 'autai-zen-diagnostics',
            exportedAt: new Date().toISOString(),
            diagnostics: diag
        }, null, 2);

        const saveRes = await saveTextFileWithFallback(
            'autai-zen-diagnostics.json',
            payload,
            'application/json',
            'Autai Zen Diagnostics'
        );

        if (saveRes.ok) {
            appendConsoleLine('EXPORTED DIAGNOSTICS JSON VIA ' + saveRes.method.toUpperCase() + '.');
            setTerminalStatus('DIAGNOSTICS_EXPORTED');
            showToast('DIAGNOSTICS EXPORTED');
        }
        return Object.assign({ ok: saveRes.ok, diagnostics: diag }, saveRes);
    };

    const renderDiagnosticsModal = async function() {
        const listEl = aodElements.diagnosticsList;
        if (!listEl) return;
        listEl.textContent = '';

        const diag = await collectLocalDiagnostics();
        const rows = [
            ['APP VERSION', diag.appVersion],
            ['RUNTIME STATUS', diag.runtimeStatus],
            ['PROTOCOL / MODE', diag.protocol + (diag.standaloneMode ? ' (STANDALONE PWA)' : '')],
            ['LAYOUT / CLOCK', (diag.layoutMode || 'wide') + ' / ' + String(diag.clockFormat || '12h').toUpperCase()],
            ['NETWORK / PROBE', (diag.online ? 'ONLINE' : 'OFFLINE') + ' / ' + (diag.telemetryEnabled ? 'PROBE ON' : 'PROBE OFF')],
            ['HTTP RTT / CONNECTION', (diag.rttStats && diag.rttStats.avgMs !== null ? (diag.rttStats.lastMs + 'ms avg ' + diag.rttStats.avgMs + 'ms') : 'NO SAMPLES') + (diag.connectionInfo ? (' (' + diag.connectionInfo.effectiveType + ')') : '')],
            ['LAST RTT CHECK', diag.lastLatencyMeasuredAt],
            ['INDEXEDDB', diag.indexedDbAvailable ? (diag.dbName + ' v' + diag.dbVersion + ' (' + diag.idbStores.length + ' stores)') : 'UNAVAILABLE'],
            ['LOCALSTORAGE', diag.localStorageAvailable ? ('READY (SCHEMA v' + diag.schemaVersion + ')') : 'UNAVAILABLE'],
            ['PERSISTENT STORAGE', diag.storagePersisted],
            ['SERVICE WORKER', diag.serviceWorkerStatus],
            ['CACHE STORAGE', diag.cacheStatus],
            ['WAKE LOCK', !diag.wakeLockSupported ? 'UNSUPPORTED' : (diag.wakeLockActive ? 'ACTIVE' : (diag.wakeLockEnabled ? 'ENABLED (PAUSED)' : 'OFF'))],
            ['REDUCED MOTION', String(diag.reducedMotion || 'auto').toUpperCase()],
            ['STORAGE QUOTA', diag.storageEstimate.supported && diag.storageEstimate.quotaBytes
                ? (Math.round(diag.storageEstimate.usageBytes / 1024) + ' KB / ' + Math.round(diag.storageEstimate.quotaBytes / (1024 * 1024)) + ' MB')
                : 'UNSUPPORTED'],
            ['LOCAL FONTS', diag.fontsBundled],
            ['PACKETS (TOTAL / LOCAL / ARCHIVED)', diag.totalPackets + ' / ' + diag.pendingLocalPackets + ' / ' + diag.archivedPackets],
            ['LAST BACKUP', diag.lastBackupAt],
            ['LAST INITIALIZED', diag.lastInitializedAt]
        ];

        rows.forEach(function(pair) {
            const row = document.createElement('div');
            row.className = 'zen-diag-row';
            const k = document.createElement('span');
            k.className = 'zen-diag-key';
            k.textContent = pair[0];
            const v = document.createElement('span');
            v.className = 'zen-diag-val';
            v.textContent = String(pair[1]);
            row.appendChild(k);
            row.appendChild(v);
            listEl.appendChild(row);
        });
    };

    const openDiagnosticsModal = function() {
        if (aodElements.diagnosticsModal) {
            captureModalFocus();
            aodElements.diagnosticsModal.hidden = false;
            renderDiagnosticsModal();
            if (aodElements.closeDiagnosticsBtn && typeof aodElements.closeDiagnosticsBtn.focus === 'function') {
                aodElements.closeDiagnosticsBtn.focus();
            }
        }
    };

    const closeDiagnosticsModal = function() {
        if (aodElements.diagnosticsModal && !aodElements.diagnosticsModal.hidden) {
            aodElements.diagnosticsModal.hidden = true;
            restoreModalFocus();
        }
    };

    /**
     * Offline Nevera Command Console (Local Phase C)
     */
    const renderConsoleHistory = function(history) {
        if (!aodElements.consoleOutput) return;
        aodElements.consoleOutput.textContent = '';
        const items = Array.isArray(history) ? history : runtimeState.consoleHistory;

        if (items.length === 0) {
            const welcome = document.createElement('div');
            welcome.className = 'console-line';
            welcome.textContent = 'NEVERA LOCAL SHELL READY. TYPE "help" FOR COMMANDS.';
            aodElements.consoleOutput.appendChild(welcome);
            return;
        }

        items.forEach(function(entry) {
            const line = document.createElement('div');
            line.className = 'console-line' + (entry.isCmd ? ' is-cmd' : '');
            line.textContent = entry.text;
            aodElements.consoleOutput.appendChild(line);
        });
        aodElements.consoleOutput.scrollTop = aodElements.consoleOutput.scrollHeight;
    };

    const appendConsoleLine = function(text, isCmd) {
        const cleanText = Core.sanitizeText(text, 500);
        if (!cleanText) return;
        const nextHistory = runtimeState.consoleHistory.concat([{ text: cleanText, isCmd: Boolean(isCmd) }]);
        const writeRes = persistLogsToAllStores(nextHistory);
        renderConsoleHistory(writeRes.history);
    };

    const toggleTerminalDrawer = function(forceOpen) {
        if (!aodElements.cmdDrawer) return;
        const shouldOpen = typeof forceOpen === 'boolean' ? forceOpen : aodElements.cmdDrawer.hidden;
        if (shouldOpen) {
            if (aodElements.cmdDrawer.hidden) captureModalFocus();
            aodElements.cmdDrawer.hidden = false;
            renderConsoleHistory();
            if (aodElements.consoleInput) {
                window.setTimeout(function() {
                    if (aodElements.consoleInput) aodElements.consoleInput.focus();
                }, 60);
            }
        } else if (!aodElements.cmdDrawer.hidden) {
            aodElements.cmdDrawer.hidden = true;
            restoreModalFocus();
        }
    };

    const exportOfflinePackets = async function() {
        const exportedAt = new Date().toISOString();
        const packets = runtimeState.packets.map(function(pkt) {
            const prevExport = pkt.exportInfo || { exportCount: 0, lastExportedAt: null };
            const shouldMarkExported = pkt.status === 'LOCAL_ONLY' || pkt.status === 'STORED_LOCALLY' || pkt.status === 'CREATED';
            const base = shouldMarkExported
                ? Core.appendPacketStatusHistory(pkt, 'EXPORTED', { exportedAt: exportedAt })
                : Object.assign({}, pkt, { exportedAt: exportedAt });
            return Object.assign({}, base, {
                exportInfo: {
                    exportCount: prevExport.exportCount + 1,
                    lastExportedAt: exportedAt
                }
            });
        });

        persistPacketsToAllStores(packets);

        const payload = JSON.stringify({
            app: 'Autai-_- Zen AOD',
            schemaVersion: Core.SCHEMA_VERSION,
            exportedAt: exportedAt,
            offlineMode: !navigator.onLine,
            packets: packets
        }, null, 2);

        const saveRes = await saveTextFileWithFallback(
            'autai-zen-offline-logs.json',
            payload,
            'application/json',
            'Autai Zen Packets'
        );

        if (saveRes.ok) {
            appendConsoleLine('EXPORTED ' + packets.length + ' PACKETS TO JSON (' + saveRes.method.toUpperCase() + ').');
            setTerminalStatus('EXPORTED // ' + packets.length + ' PACKETS');
            showToast('EXPORTED ' + packets.length + ' PACKETS');
        }
        return Object.assign({ ok: saveRes.ok, count: packets.length, payload: payload }, saveRes);
    };

    const importPacketsFromJson = function(jsonText) {
        const merged = Core.sanitizeImportedPacketsPayload(jsonText, runtimeState.packets, Core.MAX_IDB_PACKETS);
        if (!merged.ok) {
            appendConsoleLine('IMPORT FAILED: ' + merged.error);
            showToast('IMPORT FAILED: ' + merged.error);
            return merged;
        }
        const saveRes = persistPacketsToAllStores(merged.packets);
        if (!reportStorageWrite(saveRes, 'packet_import')) {
            return { ok: false, error: saveRes.error, added: 0 };
        }
        const summary = 'IMPORTED ' + merged.added + ' NEW PACKETS' +
            (merged.skippedDuplicates ? ' (' + merged.skippedDuplicates + ' DUPLICATES SKIPPED)' : '') +
            (merged.invalidCount ? ' (' + merged.invalidCount + ' INVALID SKIPPED)' : '') + '.';
        appendConsoleLine(summary);
        setTerminalStatus('OUTBOX_IMPORTED // +' + merged.added);
        showToast('IMPORTED +' + merged.added + ' PACKETS');
        return merged;
    };

    const clearOutboxPacketsConfirmed = function() {
        const count = runtimeState.packets.length;
        const saveRes = persistPacketsToAllStores([]);
        if (!reportStorageWrite(saveRes, 'clear_packets')) return false;
        appendConsoleLine('CLEARED ' + count + ' SAVED PACKETS FROM LOCAL OUTBOX.');
        setTerminalStatus('OUTBOX_CLEARED');
        showToast('CLEARED ' + count + ' PACKETS');
        return true;
    };

    const handleClearPacketsButtonClick = function() {
        const btn = aodElements.clearPacketsBtn;
        if (!clearPacketsArmed) {
            if (runtimeState.packets.length === 0) {
                showToast('OUTBOX ALREADY EMPTY');
                return;
            }
            clearPacketsArmed = true;
            if (btn) {
                btn.textContent = 'CONFIRM?';
                btn.classList.add('zen-danger-confirm');
            }
            if (clearPacketsTimerId) window.clearTimeout(clearPacketsTimerId);
            clearPacketsTimerId = window.setTimeout(function() {
                clearPacketsArmed = false;
                if (btn) {
                    btn.textContent = 'CLEAR PKTS';
                    btn.classList.remove('zen-danger-confirm');
                }
            }, 4000);
            return;
        }

        clearPacketsArmed = false;
        if (clearPacketsTimerId) window.clearTimeout(clearPacketsTimerId);
        if (btn) {
            btn.textContent = 'CLEAR PKTS';
            btn.classList.remove('zen-danger-confirm');
        }
        clearOutboxPacketsConfirmed();
    };

    const runTerminalCommand = function(rawInput) {
        const trimmed = Core.sanitizeText(rawInput, 300);
        if (!trimmed) {
            appendConsoleLine('EMPTY COMMAND. TYPE "help" FOR AVAILABLE COMMANDS.');
            return;
        }

        appendConsoleLine('> ' + trimmed, true);

        const parts = trimmed.split(/\s+/);
        const cmd = parts[0].toLowerCase();
        const arg = parts.slice(1).join(' ');

        switch (cmd) {
            case 'help':
                appendConsoleLine('COMMANDS: help, status, clock, time, date, glow, font, motion, wakelock, send, note, packets, logs, export, import, backup, restore, storage, cache, offline, diagnostics, version, save, ping, temp, clear, reload');
                break;
            case 'clock':
            case 'time': {
                const subClock = (arg || '').trim().toLowerCase();
                if (subClock === '12h' || subClock === '24h') {
                    applyClockFormatPreference(subClock, false);
                } else {
                    const nowParts = Core.formatClockParts(new Date(), runtimeState.clockFormat === '24h');
                    appendConsoleLine('LOCAL CLOCK: ' + nowParts.dayName + ' ' + nowParts.fullDate + ' ' + nowParts.hm + ':' + nowParts.seconds + ' ' + nowParts.period);
                }
                break;
            }
            case 'date':
                appendConsoleLine('LOCAL DATE: ' + (aodElements.dayHeader ? aodElements.dayHeader.textContent : '') + ' // ' + (aodElements.fullDate ? aodElements.fullDate.textContent : ''));
                break;
            case 'version':
                appendConsoleLine('AUTAI-_- ZEN AOD v' + Core.APP_VERSION + ' | SCHEMA v' + Core.SCHEMA_VERSION + ' | IDB v' + Core.IDB_VERSION);
                break;
            case 'status': {
                const rttStats = latencyTracker.getStats();
                const tempInfo = temperatureProvider.getDisplay();
                appendConsoleLine(
                    'NET: ' + (navigator.onLine ? 'ONLINE' : 'OFFLINE') +
                    ' | HTTP_RTT: ' + (telemetryConfig.enabled === false ? 'DISABLED' : (rttStats.avgMs !== null ? rttStats.lastMs + 'MS (AVG ' + rttStats.avgMs + 'MS)' : 'NO_SAMPLES')) +
                    ' | LOSS: ' + Core.getPacketLossDisplay(ackStats) +
                    ' | TEMP: ' + tempInfo.display +
                    ' | MODE: ' + (runtimeState.nightMode ? currentGlowHex : 'ZEN') +
                    ' | FONT: ' + runtimeState.font.toUpperCase() +
                    ' | CLOCK: ' + runtimeState.clockFormat.toUpperCase() +
                    ' | IDB: ' + (idbManager.isAvailable() ? 'READY v' + Core.IDB_VERSION : 'FALLBACK') +
                    ' | PACKETS: ' + runtimeState.packets.length
                );
                break;
            }
            case 'motion': {
                const sub = (arg || '').trim().toLowerCase();
                if (!sub) {
                    cycleReducedMotion();
                } else if (Core.VALID_MOTION_MODES.includes(sub)) {
                    applyReducedMotionPreference(sub, false);
                } else {
                    appendConsoleLine('USAGE: motion [auto|reduce|full]');
                }
                break;
            }
            case 'wakelock': {
                const sub = (arg || '').trim().toLowerCase();
                if (!sub || sub === 'toggle') {
                    toggleWakeLock();
                } else if (sub === 'on') {
                    applyWakeLockState(true, false);
                } else if (sub === 'off') {
                    applyWakeLockState(false, false);
                } else if (sub === 'status') {
                    const sup = Boolean(navigator.wakeLock && typeof navigator.wakeLock.request === 'function');
                    appendConsoleLine('WAKE LOCK: SUPPORTED=' + sup + ' | ENABLED=' + runtimeState.wakeLockEnabled + ' | ACTIVE=' + Boolean(wakeLockSentinel));
                } else {
                    appendConsoleLine('USAGE: wakelock [on|off|status]');
                }
                break;
            }
            case 'glow': {
                const sub = (arg || '').trim().toLowerCase();
                if (!sub) {
                    toggleNightMode();
                } else if (sub === 'on') {
                    toggleNightMode(true);
                } else if (sub === 'off') {
                    toggleNightMode(false);
                } else if (sub === 'spectrum') {
                    toggleTerminalDrawer(false);
                    openGlowModal();
                } else if (sub.startsWith('btn')) {
                    const btnArg = sub.replace(/^btn\s*/, '').trim();
                    if (btnArg === 'off' || btnArg === 'reset') {
                        resetGlowButtonColor();
                    } else if (Core.normalizeHexColor(btnArg)) {
                        applyColorToGlowButton(Core.normalizeHexColor(btnArg));
                    } else if (!btnArg) {
                        applyColorToGlowButton();
                    } else {
                        appendConsoleLine('INVALID HEX COLOR. USAGE: glow btn [#RRGGBB|off]');
                    }
                } else if (Core.normalizeHexColor(sub)) {
                    const hex = Core.normalizeHexColor(sub);
                    applyGlowColor(hex, true, true);
                    appendConsoleLine('GLOW COLOR SET -> ' + hex);
                    showToast('GLOW: ' + hex);
                } else {
                    appendConsoleLine('USAGE: glow [on|off|spectrum|#RRGGBB|btn #RRGGBB|btn off]');
                }
                break;
            }
            case 'font':
                if (!arg) {
                    toggleFontFamily();
                } else if (arg.toLowerCase() === 'nevera' || arg.toLowerCase() === 'alexana') {
                    toggleFontFamily(arg.toLowerCase());
                } else {
                    appendConsoleLine('INVALID FONT "' + arg + '". USAGE: font [nevera|alexana]');
                }
                break;
            case 'copy':
                copyTime();
                break;
            case 'send':
                sendCommandPacket(arg || undefined);
                break;
            case 'note':
                if (!arg) {
                    appendConsoleLine('USAGE: note <your message>');
                } else {
                    sendCommandPacket(arg);
                }
                break;
            case 'packets': {
                const subParts = (arg || '').trim().split(/\s+/).filter(Boolean);
                const subCmd = subParts[0] ? subParts[0].toLowerCase() : 'list';
                if (subCmd === 'list') {
                    appendConsoleLine('LOCAL PACKETS: ' + runtimeState.packets.length + ' TOTAL (USE: packets search <q> | filter <status|ARCHIVED> | archive <id> | delete <id> confirm)');
                    Core.queryPackets(runtimeState.packets, { includeArchived: true }).slice(-6).forEach(function(p) {
                        appendConsoleLine(Core.formatPacketShortId(p.id) + ' [' + p.type + ' | ' + p.status + (p.archived ? ' | ARCHIVED' : '') + ' | ' + p.time + '] ' + p.note);
                    });
                } else if (subCmd === 'search') {
                    const term = subParts.slice(1).join(' ');
                    if (!term) {
                        appendConsoleLine('USAGE: packets search <keyword>');
                        break;
                    }
                    const matches = Core.queryPackets(runtimeState.packets, { search: term, includeArchived: true });
                    appendConsoleLine('FOUND ' + matches.length + ' PACKETS MATCHING "' + term + '":');
                    matches.slice(-8).forEach(function(p) {
                        appendConsoleLine(Core.formatPacketShortId(p.id) + ' [' + p.type + ' | ' + p.status + (p.archived ? ' | ARCHIVED' : '') + '] ' + p.note);
                    });
                } else if (subCmd === 'filter') {
                    const statusVal = subParts[1] ? subParts[1].toUpperCase() : '';
                    if (statusVal !== 'ARCHIVED' && !Core.PACKET_STATUSES.includes(statusVal)) {
                        appendConsoleLine('USAGE: packets filter [' + Core.PACKET_STATUSES.concat(['ARCHIVED']).join('|') + ']');
                        break;
                    }
                    const matches = Core.queryPackets(runtimeState.packets, { status: statusVal });
                    appendConsoleLine('FILTER ' + statusVal + ': ' + matches.length + ' PACKETS');
                    matches.slice(-8).forEach(function(p) {
                        appendConsoleLine(Core.formatPacketShortId(p.id) + ' [' + p.time + '] ' + p.note);
                    });
                } else if (subCmd === 'archive' || subCmd === 'unarchive') {
                    const targetId = subParts[1];
                    if (!targetId) {
                        appendConsoleLine('USAGE: packets ' + subCmd + ' <id>');
                        break;
                    }
                    const archRes = setPacketArchived(targetId, subCmd === 'archive');
                    if (!archRes.ok) {
                        appendConsoleLine('PACKET NOT FOUND: ' + targetId);
                    } else {
                        appendConsoleLine((subCmd === 'archive' ? 'ARCHIVED ' : 'UNARCHIVED ') + Core.formatPacketShortId(archRes.packet.id));
                    }
                } else if (subCmd === 'delete') {
                    const targetId = subParts[1];
                    const confirmed = subParts[2] && subParts[2].toLowerCase() === 'confirm';
                    if (!targetId) {
                        appendConsoleLine('USAGE: packets delete <id> confirm');
                        break;
                    }
                    if (!confirmed) {
                        appendConsoleLine('CONFIRMATION REQUIRED: TYPE "packets delete ' + targetId + ' confirm"');
                        break;
                    }
                    const delRes = Core.deletePacketFromList(runtimeState.packets, targetId);
                    if (!delRes.ok) {
                        appendConsoleLine('PACKET NOT FOUND: ' + targetId);
                    } else {
                        persistPacketsToAllStores(delRes.packets);
                        appendConsoleLine('DELETED PACKET ' + Core.formatPacketShortId(delRes.removed.id));
                    }
                } else {
                    appendConsoleLine('USAGE: packets [list|search <term>|filter <status|ARCHIVED>|archive <id>|unarchive <id>|delete <id> confirm]');
                }
                break;
            }
            case 'logs': {
                if (runtimeState.packets.length === 0) {
                    appendConsoleLine('NO LOCAL PACKETS SAVED YET.');
                } else {
                    const countReq = arg ? Number(arg) : 8;
                    const limit = Number.isFinite(countReq) && countReq > 0 ? Math.min(25, Math.round(countReq)) : 8;
                    runtimeState.packets.slice(-limit).forEach(function(p) {
                        appendConsoleLine(Core.formatPacketShortId(p.id) + ' [' + p.status + ' | ' + p.time + ' | ' + p.network + '] ' + p.note);
                    });
                }
                break;
            }
            case 'export':
                exportOfflinePackets();
                break;
            case 'import':
                if (aodElements.packetImportInput) {
                    aodElements.packetImportInput.click();
                    appendConsoleLine('SELECT AN EXPORTED JSON FILE TO IMPORT INTO LOCAL OUTBOX.');
                } else {
                    appendConsoleLine('IMPORT PICKER UNAVAILABLE.');
                }
                break;
            case 'backup': {
                const scopeArg = (arg || '').trim().toLowerCase();
                if (scopeArg && !Core.BACKUP_SCOPES.includes(scopeArg)) {
                    appendConsoleLine('USAGE: backup [' + Core.BACKUP_SCOPES.join('|') + ']');
                } else {
                    exportFullBackup(scopeArg || undefined);
                }
                break;
            }
            case 'restore':
                if (aodElements.backupImportInput) {
                    aodElements.backupImportInput.click();
                    appendConsoleLine('SELECT A BACKUP JSON FILE TO PREVIEW & RESTORE.');
                } else {
                    appendConsoleLine('BACKUP RESTORE PICKER UNAVAILABLE.');
                }
                break;
            case 'storage':
                if ((arg || '').trim().toLowerCase() === 'persist') {
                    requestPersistentStorage(false);
                } else {
                    appendConsoleLine(
                        'STORAGE -> IDB: ' + (idbManager.isAvailable() ? Core.IDB_NAME + ' v' + Core.IDB_VERSION + ' (' + idbManager.getStoreNames().length + ' stores)' : 'UNAVAILABLE') +
                        ' | LOCALSTORAGE: ' + (storageManager.isAvailable() ? 'READY v' + Core.SCHEMA_VERSION : 'UNAVAILABLE') +
                        ' | PACKETS: ' + runtimeState.packets.length +
                        ' | LOGS: ' + runtimeState.consoleHistory.length +
                        ' | LAST BACKUP: ' + (runtimeState.lastBackupAt || 'NEVER')
                    );
                }
                break;
            case 'cache':
                querySwCacheDiagnostics().then(function(diag) {
                    if (diag && typeof diag.essentialCached === 'number') {
                        appendConsoleLine('CACHE ' + diag.cacheName + ': ' + diag.essentialCached + '/' + diag.essentialTotal + ' CORE, ' + diag.optionalCached + '/' + diag.optionalTotal + ' OPTIONAL (READY=' + diag.offlineReady + ')');
                    } else {
                        appendConsoleLine('CACHE DIAGNOSTICS: ' + (window.location.protocol === 'file:' ? 'N/A ON file://' : 'SW NOT CONTROLLING YET'));
                    }
                });
                break;
            case 'offline':
                appendConsoleLine(
                    'OFFLINE ENGINE -> NET: ' + (navigator.onLine ? 'ONLINE' : 'OFFLINE') +
                    ' | PROTOCOL: ' + window.location.protocol +
                    ' | FONTS: LOCAL_BUNDLED (NEVERA+ALEXANA)' +
                    ' | SW: ' + ('serviceWorker' in navigator && navigator.serviceWorker.controller ? 'ACTIVE' : 'INACTIVE')
                );
                break;
            case 'diagnostics':
                if ((arg || '').trim().toLowerCase() === 'export') {
                    exportDiagnosticsJson();
                } else {
                    collectLocalDiagnostics().then(function(d) {
                        appendConsoleLine(
                            'DIAGNOSTICS [' + d.runtimeStatus + '] v' + d.appVersion +
                            ' | IDB=' + d.indexedDbAvailable + ' v' + d.dbVersion +
                            ' | LS=' + d.localStorageAvailable +
                            ' | SW=' + d.serviceWorkerStatus +
                            ' | PKTS=' + d.totalPackets + ' (' + d.pendingLocalPackets + ' LOCAL)'
                        );
                    });
                }
                break;
            case 'save':
                downloadStandaloneWebsite();
                break;
            case 'ping': {
                const target = (arg || '').trim();
                const lower = target.toLowerCase();
                if (lower === 'off' || lower === 'disable') {
                    toggleTelemetryPolling(false, false);
                    break;
                }
                if (lower === 'on' || lower === 'enable') {
                    toggleTelemetryPolling(true, false);
                    break;
                }
                if (target) {
                    const configRes = setTelemetryEndpoint(target);
                    if (!configRes.ok) {
                        appendConsoleLine('INVALID PROBE URL (' + configRes.error + '). ONLY HTTP/HTTPS ALLOWED.');
                        break;
                    }
                    appendConsoleLine('HTTP RTT PROBE TARGET -> ' + configRes.endpoint);
                }
                if (telemetryConfig.enabled === false) {
                    appendConsoleLine('NET PROBE DISABLED. TYPE "ping on" TO ENABLE.');
                    break;
                }
                appendConsoleLine(navigator.onLine ? 'PROBING HTTP RTT (' + telemetryConfig.endpoint + ')...' : 'OFFLINE: REMOTE PROBE SKIPPED');
                runSmartMatchingPulse();
                break;
            }
            case 'temp': {
                const sub = (arg || '').trim();
                if (!sub || sub === 'status') {
                    const info = temperatureProvider.getDisplay();
                    appendConsoleLine('TEMP PROVIDER: ' + info.display + ' [SOURCE: ' + info.source + ']');
                } else if (sub.toLowerCase() === 'reset' || sub.toLowerCase() === 'off') {
                    temperatureProvider.reset();
                    persistSettingsToAllStores();
                    renderTemperatureDisplay();
                    appendConsoleLine('TEMP PROVIDER RESET -> TEMP N/A');
                } else if (sub.toLowerCase().startsWith('manual')) {
                    const rawVal = sub.replace(/^manual\s*/i, '').trim();
                    const match = /^(-?\d+(?:\.\d+)?)\s*([CFcf])?$/.exec(rawVal);
                    if (!match) {
                        appendConsoleLine('USAGE: temp manual <number>[C|F] (e.g. temp manual 22C)');
                        break;
                    }
                    const unit = match[2] ? match[2].toUpperCase() : 'C';
                    const setRes = temperatureProvider.setManualReading(Number(match[1]), unit);
                    if (!setRes.ok) {
                        appendConsoleLine('TEMP ERROR: ' + setRes.error);
                        break;
                    }
                    persistSettingsToAllStores();
                    renderTemperatureDisplay();
                    appendConsoleLine('TEMP SET -> ' + temperatureProvider.getDisplay().display);
                } else {
                    appendConsoleLine('USAGE: temp [status|manual <val>[C|F]|reset]');
                }
                break;
            }
            case 'clear': {
                const sub = (arg || '').trim().toLowerCase();
                if (!sub || sub === 'console' || sub === 'logs') {
                    persistLogsToAllStores([]);
                    renderConsoleHistory([]);
                } else if (sub === 'packets') {
                    appendConsoleLine('CONFIRMATION REQUIRED: TYPE "clear packets confirm" TO DELETE ' + runtimeState.packets.length + ' SAVED PACKETS.');
                } else if (sub === 'packets confirm') {
                    clearOutboxPacketsConfirmed();
                } else {
                    appendConsoleLine('USAGE: clear [logs|packets confirm]');
                }
                break;
            }
            case 'reload':
                reloadApp();
                break;
            default:
                appendConsoleLine('UNKNOWN COMMAND "' + cmd + '". TYPE "help".');
        }
    };

    const handleTerminalSubmit = function(event) {
        event.preventDefault();
        if (!aodElements.consoleInput) return;
        const value = aodElements.consoleInput.value;
        aodElements.consoleInput.value = '';
        runTerminalCommand(value);
    };

    /**
     * Unified Add to Device: PWA App Install + Single-File Standalone Website Export
     */
    const isStandaloneMode = function() {
        return (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches) ||
               window.navigator.standalone === true;
    };

    const isAppleTouchDevice = function() {
        const ua = window.navigator.userAgent.toLowerCase();
        return /iphone|ipad|ipod/.test(ua) ||
               (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    };

    const isDesktopSafari = function() {
        const ua = window.navigator.userAgent.toLowerCase();
        return ua.includes('safari') && !ua.includes('chrome') && !ua.includes('chromium') && !isAppleTouchDevice();
    };

    const arrayBufferToBase64 = function(buffer) {
        const bytes = new Uint8Array(buffer);
        const chunkSize = 0x8000;
        let binary = '';
        for (let i = 0; i < bytes.length; i += chunkSize) {
            const slice = bytes.subarray(i, i + chunkSize);
            binary += String.fromCharCode.apply(null, slice);
        }
        return btoa(binary);
    };

    const refreshAddDeviceModalUI = async function() {
        const isFileProtocol = window.location.protocol === 'file:';
        const hasSwController = 'serviceWorker' in navigator && Boolean(navigator.serviceWorker.controller);

        if (aodElements.offlineCacheStatus) {
            if (isFileProtocol) {
                aodElements.offlineCacheStatus.textContent = 'MODE: STANDALONE LOCAL HTML FILE (NO SERVICE WORKER)';
            } else if (hasSwController) {
                const diag = await querySwCacheDiagnostics();
                if (diag && typeof diag.essentialCached === 'number') {
                    aodElements.offlineCacheStatus.textContent = diag.offlineReady
                        ? 'OFFLINE CACHE: READY (' + diag.essentialCached + '/' + diag.essentialTotal + ' CORE)'
                        : 'OFFLINE CACHE: PARTIAL (' + diag.essentialCached + '/' + diag.essentialTotal + ' CORE)';
                } else {
                    aodElements.offlineCacheStatus.textContent = 'OFFLINE CACHE: ACTIVE';
                }
            } else {
                aodElements.offlineCacheStatus.textContent = 'OFFLINE CACHE: SYNCING FOR LOCAL USE';
            }
        }

        if (!aodElements.installAppBtn || !aodElements.appInstallHint || !aodElements.appModeBadge) return;

        if (isStandaloneMode()) {
            aodElements.appModeBadge.textContent = 'INSTALLED';
            aodElements.appInstallHint.textContent = 'Zen AOD is already installed and running as a standalone app on this device.';
            aodElements.installAppBtn.textContent = 'RUNNING AS APP';
            aodElements.installAppBtn.disabled = true;
            return;
        }

        aodElements.installAppBtn.disabled = false;

        if (isFileProtocol) {
            aodElements.appModeBadge.textContent = 'LOCAL FILE';
            aodElements.appInstallHint.textContent = 'You are running the local HTML website file. Open the hosted URL in Safari/Chrome to also add it as a Home Screen app.';
            aodElements.installAppBtn.textContent = 'HOW TO INSTALL AS APP';
        } else if (deferredInstallPrompt) {
            aodElements.appModeBadge.textContent = 'ONE-TAP';
            aodElements.appInstallHint.textContent = 'Install Zen AOD directly onto your device as a standalone offline app.';
            aodElements.installAppBtn.textContent = 'INSTALL APP NOW';
        } else if (isAppleTouchDevice()) {
            aodElements.appModeBadge.textContent = 'IPADOS / IOS';
            aodElements.appInstallHint.textContent = 'In Safari: tap the Share button in the toolbar, then tap "Add to Home Screen" to install it as a standalone offline app.';
            aodElements.installAppBtn.textContent = 'SHOW IPAD INSTALL STEPS';
        } else if (isDesktopSafari()) {
            aodElements.appModeBadge.textContent = 'SAFARI';
            aodElements.appInstallHint.textContent = 'In Safari menu bar: click File -> Add to Dock to install it as a standalone desktop app.';
            aodElements.installAppBtn.textContent = 'SHOW SAFARI STEPS';
        } else {
            aodElements.appModeBadge.textContent = 'BROWSER PWA';
            aodElements.appInstallHint.textContent = 'Click the Install App icon in your browser address bar (or browser menu -> Install ZenAOD) to install as a standalone app.';
            aodElements.installAppBtn.textContent = 'SHOW INSTALL STEPS';
        }
    };

    const openAddDeviceModal = function() {
        refreshAddDeviceModalUI();
        if (aodElements.addDeviceModal) {
            captureModalFocus();
            aodElements.addDeviceModal.hidden = false;
            if (aodElements.closeAddDeviceBtn && typeof aodElements.closeAddDeviceBtn.focus === 'function') {
                aodElements.closeAddDeviceBtn.focus();
            }
        }
    };

    const closeAddDeviceModal = function() {
        if (aodElements.addDeviceModal && !aodElements.addDeviceModal.hidden) {
            aodElements.addDeviceModal.hidden = true;
            restoreModalFocus();
        }
    };

    const installAsApp = async function() {
        if (deferredInstallPrompt) {
            await deferredInstallPrompt.prompt();
            const choice = await deferredInstallPrompt.userChoice;
            if (choice && choice.outcome === 'accepted') {
                deferredInstallPrompt = null;
                refreshAddDeviceModalUI();
                closeAddDeviceModal();
                showToast('INSTALLED AS STANDALONE APP');
                setTerminalStatus('APP_INSTALLED // STANDALONE_READY');
            }
            return;
        }

        refreshAddDeviceModalUI();
        if (isAppleTouchDevice()) {
            showToast('TAP SHARE -> ADD TO HOME SCREEN');
        } else if (isDesktopSafari()) {
            showToast('USE FILE -> ADD TO DOCK IN SAFARI');
        } else {
            showToast('USE BROWSER ADDRESS BAR INSTALL ICON');
        }
    };

    const buildStandaloneWebsiteHtml = async function() {
        if (window.location.protocol === 'file:') {
            return '<!DOCTYPE html>\n' + document.documentElement.outerHTML;
        }

        const [htmlRes, cssRes, coreRes, jsRes, fontRes, alexanaRes, svgRes, pngRes] = await Promise.all([
            fetch('/index.html'),
            fetch('/style.css'),
            fetch('/zen-core.js'),
            fetch('/script.js'),
            fetch('/Nevera-Regular.otf'),
            fetch('/Alexana.woff'),
            fetch('/icon.svg'),
            fetch('/apple-touch-icon.png')
        ]);

        const responses = [htmlRes, cssRes, coreRes, jsRes, fontRes, alexanaRes, svgRes, pngRes];
        for (let i = 0; i < responses.length; i++) {
            if (!responses[i].ok) {
                throw new Error('ASSET_FETCH_FAILED_' + responses[i].status);
            }
        }

        let htmlText = await htmlRes.text();
        let cssText = await cssRes.text();
        const coreText = await coreRes.text();
        const jsText = await jsRes.text();
        const fontBase64 = arrayBufferToBase64(await fontRes.arrayBuffer());
        const alexanaBase64 = arrayBufferToBase64(await alexanaRes.arrayBuffer());
        const svgBase64 = arrayBufferToBase64(await svgRes.arrayBuffer());
        const pngBase64 = arrayBufferToBase64(await pngRes.arrayBuffer());

        cssText = cssText.replace(/url\(['"]?\/?Nevera-Regular\.otf['"]?\)/g, function() {
            return "url('data:font/otf;base64," + fontBase64 + "')";
        });
        cssText = cssText.replace(/url\(['"]?\/?Alexana\.woff['"]?\)/g, function() {
            return "url('data:font/woff;base64," + alexanaBase64 + "')";
        });

        const endScriptRe = new RegExp('<' + '/script', 'gi');
        const safeCore = coreText.replace(endScriptRe, '<' + '\\/script');
        const safeJs = jsText.replace(endScriptRe, '<' + '\\/script');

        const svgDataUri = 'data:image/svg+xml;base64,' + svgBase64;
        const pngDataUri = 'data:image/png;base64,' + pngBase64;

        htmlText = htmlText.replace(/<html\b([^>]*)>/i, '<html$1 data-standalone="true">');
        htmlText = htmlText.replace(/<link\s+rel="manifest"[^>]*>\s*/i, '');
        htmlText = htmlText.replace(/<link\s+rel="icon"\s+href="\/favicon\.ico"[^>]*>\s*/i, '');
        htmlText = htmlText.replace(/<link\s+rel="icon"\s+type="image\/png"[^>]*>\s*/i, '');
        htmlText = htmlText.replace(/<link\s+rel="icon"\s+type="image\/svg\+xml"[^>]*>/i, function() {
            return '<link rel="icon" type="image/svg+xml" href="' + svgDataUri + '">';
        });
        htmlText = htmlText.replace(/<link\s+rel="apple-touch-icon"[^>]*>/i, function() {
            return '<link rel="apple-touch-icon" href="' + pngDataUri + '">';
        });
        htmlText = htmlText.replace(/src="\/icon\.svg"/gi, function() {
            return 'src="' + svgDataUri + '"';
        });
        htmlText = htmlText.replace(/<link\s+rel="stylesheet"\s+href="\/style\.css"[^>]*>/i, function() {
            return '<style>\n' + cssText + '\n</style>';
        });
        htmlText = htmlText.replace(/<script\s+src="\/zen-core\.js"[^>]*><\/script>/i, function() {
            return '<script>\n' + safeCore + '\n</script>';
        });
        htmlText = htmlText.replace(/<script\s+src="\/script\.js"[^>]*><\/script>/i, function() {
            return '<script>\n' + safeJs + '\n</script>';
        });

        return htmlText;
    };

    const downloadStandaloneWebsite = async function() {
        const btn = aodElements.saveWebsiteBtn;
        const prevLabel = btn ? btn.textContent : '';
        if (btn) {
            btn.disabled = true;
            btn.textContent = 'PACKAGING STANDALONE SITE...';
        }

        try {
            const standaloneHtml = await buildStandaloneWebsiteHtml();
            const saveRes = await saveTextFileWithFallback(
                'autai-zen-standalone.html',
                standaloneHtml,
                'text/html;charset=utf-8',
                'Autai Zen Standalone HTML'
            );

            if (!saveRes.ok && saveRes.cancelled) {
                return { ok: false, cancelled: true };
            }

            setTerminalStatus('STANDALONE_HTML_SAVED // OFFLINE_FILE_READY');
            appendConsoleLine('SAVED STANDALONE WEBSITE -> autai-zen-standalone.html');
            showToast('SAVED: autai-zen-standalone.html');
            return { ok: true };
        } catch (err) {
            setTerminalStatus('STANDALONE_EXPORT_FAILED');
            showToast('EXPORT FAILED — TRY RELOADING ONCE ONLINE');
            return { ok: false, error: err && err.message ? err.message : 'EXPORT_FAILED' };
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.textContent = prevLabel || 'DOWNLOAD STANDALONE WEBSITE';
            }
        }
    };

    /**
     * Bind All DOM Event Listeners Cleanly (Strict CSP Compliant)
     */
    const readFileInputText = function(file, onText) {
        if (!file) return;
        if (file.size > 2 * 1024 * 1024) {
            showToast('FILE TOO LARGE (MAX 2MB)');
            appendConsoleLine('FILE REJECTED: EXCEEDS 2MB SIZE LIMIT.');
            return;
        }
        const reader = new FileReader();
        reader.onload = function() {
            onText(String(reader.result || ''));
        };
        reader.onerror = function() {
            showToast('FAILED TO READ FILE');
        };
        reader.readAsText(file);
    };

    const setupEventListeners = function() {
        if (aodElements.copyBtn) aodElements.copyBtn.addEventListener('click', copyTime);
        if (aodElements.glowBtn) aodElements.glowBtn.addEventListener('click', openGlowModal);
        if (aodElements.reloadBtn) aodElements.reloadBtn.addEventListener('click', reloadApp);
        if (aodElements.sendBtn) aodElements.sendBtn.addEventListener('click', function() { sendCommandPacket(); });
        if (aodElements.fontBtn) aodElements.fontBtn.addEventListener('click', function() { toggleFontFamily(); });
        if (aodElements.cmdBtn) aodElements.cmdBtn.addEventListener('click', function() { toggleTerminalDrawer(); });
        if (aodElements.addDeviceBtn) aodElements.addDeviceBtn.addEventListener('click', openAddDeviceModal);

        if (aodElements.logsTrigger) {
            aodElements.logsTrigger.addEventListener('click', function() { toggleTerminalDrawer(); });
            aodElements.logsTrigger.addEventListener('keydown', function(ev) {
                if (ev.key === 'Enter' || ev.key === ' ') {
                    ev.preventDefault();
                    toggleTerminalDrawer();
                }
            });
        }

        if (aodElements.applySwUpdateBtn) aodElements.applySwUpdateBtn.addEventListener('click', activateSwUpdate);
        if (aodElements.dismissSwUpdateBtn) aodElements.dismissSwUpdateBtn.addEventListener('click', dismissSwUpdateBanner);

        if (aodElements.cmdDrawer) {
            aodElements.cmdDrawer.addEventListener('click', function(ev) {
                if (ev.target === aodElements.cmdDrawer) toggleTerminalDrawer(false);
            });
        }
        if (aodElements.closeCmdBtn) aodElements.closeCmdBtn.addEventListener('click', function() { toggleTerminalDrawer(false); });
        if (aodElements.backupNowBtn) aodElements.backupNowBtn.addEventListener('click', function() { exportFullBackup(); });
        if (aodElements.openDiagBtn) aodElements.openDiagBtn.addEventListener('click', openDiagnosticsModal);
        if (aodElements.clearPacketsBtn) aodElements.clearPacketsBtn.addEventListener('click', handleClearPacketsButtonClick);

        if (aodElements.importPacketsBtn && aodElements.packetImportInput) {
            aodElements.importPacketsBtn.addEventListener('click', function() {
                aodElements.packetImportInput.click();
            });
            aodElements.packetImportInput.addEventListener('change', function(ev) {
                const file = ev.target && ev.target.files ? ev.target.files[0] : null;
                ev.target.value = '';
                readFileInputText(file, importPacketsFromJson);
            });
        }

        if (aodElements.restoreBackupBtn && aodElements.backupImportInput) {
            aodElements.restoreBackupBtn.addEventListener('click', function() {
                aodElements.backupImportInput.click();
            });
            aodElements.backupImportInput.addEventListener('change', function(ev) {
                const file = ev.target && ev.target.files ? ev.target.files[0] : null;
                ev.target.value = '';
                readFileInputText(file, openRestorePreviewFromText);
            });
        }

        if (aodElements.restoreModal) {
            aodElements.restoreModal.addEventListener('click', function(ev) {
                if (ev.target === aodElements.restoreModal) closeRestoreModal();
            });
        }
        if (aodElements.cancelRestoreBtn) aodElements.cancelRestoreBtn.addEventListener('click', closeRestoreModal);
        if (aodElements.confirmRestoreBtn) aodElements.confirmRestoreBtn.addEventListener('click', confirmApplyBackup);

        if (aodElements.diagnosticsModal) {
            aodElements.diagnosticsModal.addEventListener('click', function(ev) {
                if (ev.target === aodElements.diagnosticsModal) closeDiagnosticsModal();
            });
        }
        if (aodElements.persistStorageBtn) aodElements.persistStorageBtn.addEventListener('click', function() { requestPersistentStorage(false); });
        if (aodElements.exportDiagnosticsBtn) aodElements.exportDiagnosticsBtn.addEventListener('click', exportDiagnosticsJson);
        if (aodElements.refreshDiagnosticsBtn) aodElements.refreshDiagnosticsBtn.addEventListener('click', renderDiagnosticsModal);
        if (aodElements.closeDiagnosticsBtn) aodElements.closeDiagnosticsBtn.addEventListener('click', closeDiagnosticsModal);

        if (aodElements.quickCmdBar) {
            aodElements.quickCmdBar.addEventListener('click', function(ev) {
                const btn = ev.target && ev.target.closest ? ev.target.closest('.quick-cmd[data-cmd]') : null;
                if (btn) {
                    runTerminalCommand(btn.getAttribute('data-cmd'));
                }
            });
        }
        if (aodElements.consoleForm) {
            aodElements.consoleForm.addEventListener('submit', handleTerminalSubmit);
        }

        if (aodElements.addDeviceModal) {
            aodElements.addDeviceModal.addEventListener('click', function(ev) {
                if (ev.target === aodElements.addDeviceModal) closeAddDeviceModal();
            });
        }
        if (aodElements.closeAddDeviceBtn) aodElements.closeAddDeviceBtn.addEventListener('click', closeAddDeviceModal);
        if (aodElements.installAppBtn) aodElements.installAppBtn.addEventListener('click', installAsApp);
        if (aodElements.saveWebsiteBtn) aodElements.saveWebsiteBtn.addEventListener('click', downloadStandaloneWebsite);
        if (aodElements.wakeLockToggleBtn) aodElements.wakeLockToggleBtn.addEventListener('click', toggleWakeLock);
        if (aodElements.reducedMotionBtn) aodElements.reducedMotionBtn.addEventListener('click', cycleReducedMotion);
        if (aodElements.clockFormatBtn) aodElements.clockFormatBtn.addEventListener('click', function() { toggleClockFormat(); });
        if (aodElements.telemetryToggleBtn) aodElements.telemetryToggleBtn.addEventListener('click', function() { toggleTelemetryPolling(); });

        if (aodElements.glowModal) {
            aodElements.glowModal.addEventListener('click', function(ev) {
                if (ev.target === aodElements.glowModal) closeGlowModal();
            });
        }
        if (aodElements.closeGlowBtn) aodElements.closeGlowBtn.addEventListener('click', closeGlowModal);
        if (aodElements.glowToggleBtn) aodElements.glowToggleBtn.addEventListener('click', function() { toggleNightMode(); });
        if (aodElements.glowSatSlider) {
            aodElements.glowSatSlider.addEventListener('input', function() {
                handleSaturationSlide(aodElements.glowSatSlider.value);
            });
        }
        if (aodElements.applyGlowColorBtn) aodElements.applyGlowColorBtn.addEventListener('click', applySelectedGlowColor);
        if (aodElements.addGlowColorBtn) aodElements.addGlowColorBtn.addEventListener('click', addCurrentGlowColor);
        if (aodElements.applyGlowBtnColorBtn) aodElements.applyGlowBtnColorBtn.addEventListener('click', function() { applyColorToGlowButton(); });
        if (aodElements.resetGlowBtnColorBtn) aodElements.resetGlowBtnColorBtn.addEventListener('click', function() { resetGlowButtonColor(); });

        document.addEventListener('visibilitychange', function() {
            if (document.hidden) {
                if (aodElements.body) aodElements.body.classList.add('is-hidden');
                stopAodClock();
                stopNetworkPolling();
                releaseWakeLock();
            } else {
                if (aodElements.body) aodElements.body.classList.remove('is-hidden');
                resetClockRenderCache();
                renderClockTick(new Date());
                scheduleNextClockTick();
                updateResponsiveLayout();
                runSmartMatchingPulse();
                startNetworkPolling();
                if (runtimeState.wakeLockEnabled) {
                    requestWakeLock();
                }
            }
        });

        window.addEventListener('pageshow', function(ev) {
            if (ev && ev.persisted) {
                resetClockRenderCache();
                renderClockTick(new Date());
                scheduleNextClockTick();
                updateResponsiveLayout();
            }
        });

        window.addEventListener('beforeinstallprompt', function(event) {
            event.preventDefault();
            deferredInstallPrompt = event;
            refreshAddDeviceModalUI();
        });

        window.addEventListener('appinstalled', function() {
            deferredInstallPrompt = null;
            refreshAddDeviceModalUI();
            showToast('APP INSTALLED OFFLINE');
        });

        window.addEventListener('online', function() {
            applyOfflineUIState(true);
            runSmartMatchingPulse();
            showToast('LINK RESTORED');
        });

        window.addEventListener('offline', function() {
            applyOfflineUIState(false);
            showToast('OFFLINE MODE ACTIVE');
        });

        window.addEventListener('keydown', function(event) {
            if (event.key === 'Escape') {
                toggleTerminalDrawer(false);
                closeAddDeviceModal();
                closeGlowModal();
                closeRestoreModal();
                closeDiagnosticsModal();
            }
        });

        window.addEventListener('pagehide', cleanupAodRuntime);
    };

    const cleanupAodRuntime = function() {
        stopAodClock();
        stopNetworkPolling();
        releaseWakeLock();
        if (toastTimer) window.clearTimeout(toastTimer);
        if (clearPacketsTimerId) window.clearTimeout(clearPacketsTimerId);
        if (resizeRafId !== null) window.cancelAnimationFrame(resizeRafId);
        if (resizeObserver && typeof resizeObserver.disconnect === 'function') {
            resizeObserver.disconnect();
        }
    };

    /**
     * Boot Sequence
     */
    const bootAod = function() {
        applyGlowColor(runtimeState.glowColor, false, true);

        if (runtimeState.glowBtnColor) {
            applyColorToGlowButton(runtimeState.glowBtnColor, true);
        }

        if (runtimeState.nightMode && aodElements.body) {
            aodElements.body.classList.add('night-mode');
        }
        refreshGlowToggleButton();
        setupGlowSpectrumInteractions();

        applyFontPreference(runtimeState.font, true);
        applyClockFormatPreference(runtimeState.clockFormat, true);
        applyTelemetryToggleUI();
        applyReducedMotionPreference(runtimeState.reducedMotion, true);
        updateWakeLockUI();
        if (runtimeState.wakeLockEnabled && !document.hidden) {
            requestWakeLock();
        }
        renderTemperatureDisplay();
        updatePacketLossUI();
        setupEventListeners();
        setupResizeObserver();
        initializeAodClock();
        refreshAddDeviceModalUI();
        registerServiceWorker();

        // Hydrate & reconcile with IndexedDB asynchronously without blocking initial paint
        idbManager.hydrateAndSyncWithLocalState(initialState).then(function(syncRes) {
            if (!syncRes || !syncRes.ok || !syncRes.state) return;
            runtimeState.idbReady = true;

            const mergedPackets = Core.deduplicatePackets(
                (syncRes.state.packets || []).concat(runtimeState.packets || []),
                Core.MAX_IDB_PACKETS
            );
            const packetsChanged = mergedPackets.length !== (syncRes.state.packets || []).length;
            runtimeState.packets = mergedPackets;

            if ((syncRes.state.consoleHistory || []).length > runtimeState.consoleHistory.length) {
                runtimeState.consoleHistory = syncRes.state.consoleHistory;
            }
            runtimeState.glowPalette = Core.normalizePalette(
                (syncRes.state.glowPalette || []).concat(runtimeState.glowPalette || [])
            );
            runtimeState.lastBackupAt = syncRes.state.lastBackupAt || runtimeState.lastBackupAt;

            storageManager.setPackets(runtimeState.packets.slice(-Core.MAX_PACKETS));
            if (packetsChanged) {
                idbManager.replacePackets(runtimeState.packets).catch(function() {});
            }
            idbManager.replacePalette(runtimeState.glowPalette).catch(function() {});
            renderGlowPalette();
            if (aodElements.cmdDrawer && !aodElements.cmdDrawer.hidden) {
                renderConsoleHistory(runtimeState.consoleHistory);
            }
        }).catch(function() {});

        applyOfflineUIState(navigator.onLine);
        if (!document.hidden) {
            runSmartMatchingPulse();
            startNetworkPolling();
        }

        if (initialState.warnings.length > 0) {
            showToast('REPAIRED CORRUPTED LOCAL DATA');
        } else if (!storageManager.isAvailable() && !idbManager.isAvailable()) {
            showToast('PRIVATE MODE: LOCAL STORAGE DISABLED');
        }
    };

    Object.assign(window, {
        copyTime: copyTime,
        openGlowModal: openGlowModal,
        closeGlowModal: closeGlowModal,
        reloadApp: reloadApp,
        sendCommandPacket: sendCommandPacket,
        toggleFontFamily: toggleFontFamily,
        toggleClockFormat: toggleClockFormat,
        toggleTelemetryPolling: toggleTelemetryPolling,
        requestPersistentStorage: requestPersistentStorage,
        toggleTerminalDrawer: toggleTerminalDrawer,
        openAddDeviceModal: openAddDeviceModal,
        closeAddDeviceModal: closeAddDeviceModal,
        runTerminalCommand: runTerminalCommand,
        handleTerminalSubmit: handleTerminalSubmit,
        downloadStandaloneWebsite: downloadStandaloneWebsite,
        buildStandaloneWebsiteHtml: buildStandaloneWebsiteHtml,
        installAsApp: installAsApp,
        initializeAodClock: initializeAodClock,
        runSmartMatchingPulse: runSmartMatchingPulse,
        buildSnapshotPacket: buildSnapshotPacket,
        setPacketArchived: setPacketArchived,
        handleSaturationSlide: handleSaturationSlide,
        applySelectedGlowColor: applySelectedGlowColor,
        addCurrentGlowColor: addCurrentGlowColor,
        applyColorToGlowButton: applyColorToGlowButton,
        resetGlowButtonColor: resetGlowButtonColor,
        toggleNightMode: toggleNightMode,
        toggleWakeLock: toggleWakeLock,
        cycleReducedMotion: cycleReducedMotion,
        importPacketsFromJson: importPacketsFromJson,
        exportFullBackup: exportFullBackup,
        openRestorePreviewFromText: openRestorePreviewFromText,
        confirmApplyBackup: confirmApplyBackup,
        collectLocalDiagnostics: collectLocalDiagnostics,
        exportDiagnosticsJson: exportDiagnosticsJson,
        setTelemetryEndpoint: setTelemetryEndpoint,
        setTransportHandler: setTransportHandler,
        cleanupAodRuntime: cleanupAodRuntime
    });

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bootAod);
    } else {
        bootAod();
    }
}());
