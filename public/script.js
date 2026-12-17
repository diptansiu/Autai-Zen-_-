/**
 * AUTAI-_- ZEN: MASTER SCRIPT ENGINE (OFFLINE-FIRST + DYNAMIC IPAD RESIZE)
 */

const STORAGE_KEYS = {
    NIGHT_MODE: 'autai_zen_night_mode',
    OUTBOX: 'autai_zen_offline_packets',
    CONSOLE_HISTORY: 'autai_zen_console_history'
};

const aodElements = {
    body: document.body,
    zenLayout: document.getElementById('zenLayout'),
    clockGroup: document.getElementById('clockGroup'),
    mainClock: document.getElementById('time'),
    secPulse: document.getElementById('ms-pulse'),
    terminalLog: document.getElementById('log'),
    pingValue: document.getElementById('lat'),
    pingUnit: document.getElementById('latUnit'),
    packetLoss: document.getElementById('loss'),
    packetLine: document.getElementById('packet-pulse'),
    dayHeader: document.getElementById('day'),
    fullDate: document.getElementById('fullDate'),
    amPmLabel: document.getElementById('amPmLabel'),
    statusDot: document.getElementById('statusDot'),
    systemStateText: document.getElementById('systemStateText'),
    offlineBadge: document.getElementById('offlineBadge'),
    glowBtn: document.getElementById('glowBtn'),
    installBtn: document.getElementById('installBtn'),
    cmdDrawer: document.getElementById('cmdDrawer'),
    consoleOutput: document.getElementById('consoleOutput'),
    consoleInput: document.getElementById('consoleInput'),
    iosInstallModal: document.getElementById('iosInstallModal'),
    toastNotice: document.getElementById('toastNotice')
};

let deferredInstallPrompt = null;
let toastTimer = null;
let lastPingMs = null;

/**
 * Local Storage Safe Helpers (Works 100% offline)
 */
const readStorage = function(key, fallback) {
    try {
        const raw = window.localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
        return fallback;
    }
};

const writeStorage = function(key, value) {
    try {
        window.localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
        // Ignore quota/private-mode storage errors gracefully
    }
};

/**
 * Toast & Terminal Feedback Helpers
 */
const showToast = function(message) {
    if (!aodElements.toastNotice) return;
    aodElements.toastNotice.innerText = message;
    aodElements.toastNotice.hidden = false;
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function() {
        aodElements.toastNotice.hidden = true;
    }, 2200);
};

const setTerminalStatus = function(message) {
    if (aodElements.terminalLog) {
        aodElements.terminalLog.innerText = message;
    }
};

const triggerPacketPulse = function() {
    if (!aodElements.packetLine) return;
    aodElements.packetLine.classList.remove('packet-active');
    void aodElements.packetLine.offsetWidth;
    aodElements.packetLine.classList.add('packet-active');
};

/**
 * Register Service Worker for Full Offline Persistence & Reloads
 */
if ('serviceWorker' in navigator) {
    window.addEventListener('load', function() {
        navigator.serviceWorker.register('/sw.js', { scope: '/' })
            .then(function(registration) {
                console.log('AOD_SYSTEM: OFFLINE_PROTOCOL_READY', registration.scope);
                if (registration.waiting) {
                    registration.waiting.postMessage({ type: 'SKIP_WAITING' });
                }
            })
            .catch(function(error) {
                console.log('AOD_SYSTEM: OFFLINE_PROTOCOL_FAILED', error);
            });
    });
}

/**
 * Dynamic iPad Tab / Split View / Stage Manager Layout Controller
 * Smoothly shifts elements and scales typography when the user resizes tabs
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

    if (aodElements.body.getAttribute('data-layout') !== mode) {
        aodElements.body.setAttribute('data-layout', mode);
    }

    // Calculate fluid clock and day header sizes from actual available space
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

    // "00:00" + seconds roughly spans ~3.7x font-size in width
    const clockByWidth = availableClockWidth / 3.9;
    const clockByHeight = availableClockHeight * 0.62;
    const clockPx = Math.round(Math.max(44, Math.min(300, clockByWidth, clockByHeight)));
    const secPx = Math.round(Math.max(18, Math.min(78, clockPx * 0.27)));

    const dayByWidth = (width - 40) / 11;
    const dayByHeight = height * 0.085;
    const dayPx = Math.round(Math.max(18, Math.min(72, dayByWidth, dayByHeight)));
    const daySpacing = Math.round(Math.max(3, Math.min(16, dayPx * 0.2)));

    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--clock-size', clockPx + 'px');
    rootStyle.setProperty('--sec-size', secPx + 'px');
    rootStyle.setProperty('--day-size', dayPx + 'px');
    rootStyle.setProperty('--day-spacing', daySpacing + 'px');
};

const setupResizeObserver = function() {
    updateResponsiveLayout();

    if (typeof ResizeObserver !== 'undefined' && aodElements.zenLayout) {
        const observer = new ResizeObserver(function() {
            window.requestAnimationFrame(updateResponsiveLayout);
        });
        observer.observe(document.documentElement);
        observer.observe(aodElements.zenLayout);
    }

    window.addEventListener('resize', updateResponsiveLayout);
    window.addEventListener('orientationchange', function() {
        window.setTimeout(updateResponsiveLayout, 60);
    });
    if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', updateResponsiveLayout);
    }
};

/**
 * Core AOD Clock Loop (100% local, zero network dependency)
 */
const initializeAodClock = function() {
    let lastMinuteRendered = '';
    const renderFrame = function() {
        const now = new Date();
        const hourRaw = now.getHours();
        const isPM = hourRaw >= 12;

        let hour12 = hourRaw % 12;
        if (hour12 === 0) hour12 = 12;

        const hours = String(hour12).padStart(2, '0');
        const minutes = String(now.getMinutes()).padStart(2, '0');
        const seconds = String(now.getSeconds()).padStart(2, '0');

        if (aodElements.mainClock) {
            const hm = hours + ':' + minutes;
            if (aodElements.mainClock.innerText !== hm) {
                aodElements.mainClock.innerText = hm;
            }
        }

        if (aodElements.secPulse && aodElements.secPulse.innerText !== seconds) {
            aodElements.secPulse.innerText = seconds;
        }

        if (aodElements.amPmLabel) {
            const period = isPM ? 'PM' : 'AM';
            if (aodElements.amPmLabel.innerText !== period) {
                aodElements.amPmLabel.innerText = period;
            }
        }

        // Update date/day dynamically if midnight passes while running offline
        const dateKey = now.getFullYear() + '-' + now.getMonth() + '-' + now.getDate();
        if (dateKey !== lastMinuteRendered) {
            lastMinuteRendered = dateKey;
            if (aodElements.dayHeader) {
                aodElements.dayHeader.innerText = now.toLocaleDateString('en-US', { weekday: 'long' }).toUpperCase();
            }
            if (aodElements.fullDate) {
                aodElements.fullDate.innerText =
                    String(now.getDate()).padStart(2, '0') + '/' +
                    String(now.getMonth() + 1).padStart(2, '0') + '/' +
                    now.getFullYear();
            }
        }

        if (aodElements.statusDot) {
            const isNightMode = aodElements.body.classList.contains('night-mode');
            const dotColor = (isPM || isNightMode) ? '#FF9F0A' : '#34C759';
            aodElements.statusDot.style.backgroundColor = dotColor;
            aodElements.statusDot.style.boxShadow = '0px 0px 8px ' + dotColor;
        }

        window.requestAnimationFrame(renderFrame);
    };
    renderFrame();
};

/**
 * Connectivity & Offline-Aware Network Pulse
 */
const applyOfflineUIState = function(isOnline) {
    if (aodElements.offlineBadge) {
        aodElements.offlineBadge.hidden = isOnline;
    }
    if (aodElements.systemStateText) {
        aodElements.systemStateText.innerText = isOnline ? 'SYSTEM ACTIVE' : 'OFFLINE READY';
    }
    if (!isOnline) {
        lastPingMs = null;
        if (aodElements.pingValue) aodElements.pingValue.innerText = 'LOC';
        if (aodElements.pingUnit) aodElements.pingUnit.innerText = 'OFFLINE';
        if (aodElements.packetLoss) aodElements.packetLoss.innerText = '0%';
        setTerminalStatus('AOD_SYNC_LOCAL // OFFLINE_READY');
    }
};

const runSmartMatchingPulse = async function() {
    if (!navigator.onLine) {
        applyOfflineUIState(false);
        return;
    }

    const pulseStart = performance.now();
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = controller ? window.setTimeout(function() { controller.abort(); }, 2500) : null;

    try {
        await fetch('https://1.1.1.1/cdn-cgi/trace', {
            mode: 'no-cors',
            cache: 'no-store',
            signal: controller ? controller.signal : undefined
        });

        if (timeoutId) window.clearTimeout(timeoutId);

        const latency = Math.round(performance.now() - pulseStart);
        lastPingMs = latency;
        applyOfflineUIState(true);

        if (aodElements.pingValue) aodElements.pingValue.innerText = latency.toString();
        if (aodElements.pingUnit) aodElements.pingUnit.innerText = 'MS';
        setTerminalStatus('LINK_STABLE // ' + latency.toString() + 'MS');
        triggerPacketPulse();
    } catch (networkError) {
        if (timeoutId) window.clearTimeout(timeoutId);
        applyOfflineUIState(false);
    }
};

/**
 * Offline-Capable System Commands
 */
const toggleNightMode = function(forceState) {
    const nextState = typeof forceState === 'boolean'
        ? forceState
        : !aodElements.body.classList.contains('night-mode');

    aodElements.body.classList.toggle('night-mode', nextState);
    if (aodElements.glowBtn) {
        aodElements.glowBtn.classList.toggle('active', nextState);
    }
    writeStorage(STORAGE_KEYS.NIGHT_MODE, nextState);

    const msg = nextState ? 'GLOW_MODE // AMBER_NIGHT' : 'GLOW_MODE // ZEN_ACTIVE';
    setTerminalStatus(msg);
    showToast(nextState ? 'GLOW: AMBER' : 'GLOW: ZEN');
    appendConsoleLine('SYSTEM: ' + msg);
};

const copyTextWithFallback = async function(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch (err) {
            // Fall through to execCommand fallback
        }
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
    const timeStr = (aodElements.mainClock ? aodElements.mainClock.innerText : '00:00') + ':' +
                    (aodElements.secPulse ? aodElements.secPulse.innerText : '00') + ' ' +
                    (aodElements.amPmLabel ? aodElements.amPmLabel.innerText : '');
    const dateStr = aodElements.fullDate ? aodElements.fullDate.innerText : '';
    const fullCopy = timeStr.trim() + (dateStr ? ' — ' + dateStr : '');

    const copied = await copyTextWithFallback(fullCopy);
    const status = copied ? 'CLIPBOARD_SYNCED // ' + timeStr.trim() : 'TIME_SNAPSHOT // ' + timeStr.trim();
    setTerminalStatus(status);
    showToast(copied ? 'COPIED ' + timeStr.trim() : timeStr.trim());
    appendConsoleLine('CMD COPY -> ' + fullCopy);
};

const reloadApp = function() {
    setTerminalStatus('AOD_RELOAD // LOCAL_CACHE');
    showToast('RELOADING FROM CACHE...');
    window.setTimeout(function() {
        window.location.reload();
    }, 120);
};

const buildSnapshotPacket = function(customNote) {
    const packets = readStorage(STORAGE_KEYS.OUTBOX, []);
    const packet = {
        id: 'PKT-' + String(packets.length + 1).padStart(3, '0'),
        timestamp: new Date().toISOString(),
        time: (aodElements.mainClock ? aodElements.mainClock.innerText : '00:00') + ':' +
              (aodElements.secPulse ? aodElements.secPulse.innerText : '00') + ' ' +
              (aodElements.amPmLabel ? aodElements.amPmLabel.innerText : ''),
        date: aodElements.fullDate ? aodElements.fullDate.innerText : '',
        mode: aodElements.body.classList.contains('night-mode') ? 'AMBER' : 'ZEN',
        network: navigator.onLine ? 'ONLINE' : 'OFFLINE',
        note: customNote || 'ZEN_SNAPSHOT'
    };
    packets.push(packet);
    if (packets.length > 100) packets.shift();
    writeStorage(STORAGE_KEYS.OUTBOX, packets);
    return { packet: packet, total: packets.length };
};

const sendCommandPacket = async function(customNote) {
    const saved = buildSnapshotPacket(customNote);
    triggerPacketPulse();

    const summary = saved.packet.id + ' // ' + saved.packet.time + ' [' + saved.packet.network + ']';
    setTerminalStatus('PACKET_SAVED // ' + summary);
    appendConsoleLine('SEND -> ' + summary + (customNote ? ' — ' + customNote : ''));

    // Also offer iPadOS Share Sheet if online/supported, without failing offline
    if (navigator.share && !customNote) {
        try {
            await navigator.share({
                title: 'Autai-_- Zen Snapshot',
                text: 'ZEN AOD ' + saved.packet.time + ' (' + saved.packet.date + ') [' + saved.packet.id + ']'
            });
            showToast('PACKET SHARED & SAVED (' + saved.total + ')');
            return;
        } catch (shareErr) {
            // User dismissed share sheet or offline share unavailable — local save still succeeded
        }
    }

    showToast('SAVED OFFLINE: ' + saved.packet.id);
};

/**
 * Offline Nevera Command Console (Runs 100% locally without internet)
 */
const appendConsoleLine = function(text, isCmd) {
    const history = readStorage(STORAGE_KEYS.CONSOLE_HISTORY, []);
    history.push({ text: text, isCmd: Boolean(isCmd) });
    if (history.length > 80) history.shift();
    writeStorage(STORAGE_KEYS.CONSOLE_HISTORY, history);
    renderConsoleHistory(history);
};

const renderConsoleHistory = function(history) {
    if (!aodElements.consoleOutput) return;
    aodElements.consoleOutput.innerHTML = '';
    const items = history || readStorage(STORAGE_KEYS.CONSOLE_HISTORY, []);

    if (items.length === 0) {
        const welcome = document.createElement('div');
        welcome.className = 'console-line';
        welcome.innerText = 'NEVERA OFFLINE SHELL READY. TYPE "help" FOR COMMANDS.';
        aodElements.consoleOutput.appendChild(welcome);
        return;
    }

    items.forEach(function(entry) {
        const line = document.createElement('div');
        line.className = 'console-line' + (entry.isCmd ? ' is-cmd' : '');
        line.innerText = entry.text;
        aodElements.consoleOutput.appendChild(line);
    });
    aodElements.consoleOutput.scrollTop = aodElements.consoleOutput.scrollHeight;
};

const toggleTerminalDrawer = function(forceOpen) {
    if (!aodElements.cmdDrawer) return;
    const shouldOpen = typeof forceOpen === 'boolean' ? forceOpen : aodElements.cmdDrawer.hidden;
    aodElements.cmdDrawer.hidden = !shouldOpen;
    if (shouldOpen) {
        renderConsoleHistory();
        if (aodElements.consoleInput) {
            window.setTimeout(function() {
                aodElements.consoleInput.focus();
            }, 60);
        }
    }
};

const exportOfflinePackets = function() {
    const packets = readStorage(STORAGE_KEYS.OUTBOX, []);
    const payload = JSON.stringify({
        app: 'Autai-_- Zen AOD',
        exportedAt: new Date().toISOString(),
        offlineMode: !navigator.onLine,
        packets: packets
    }, null, 2);

    try {
        const blob = new Blob([payload], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'autai-zen-offline-logs.json';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        appendConsoleLine('EXPORTED ' + packets.length + ' LOCAL PACKETS TO JSON.');
        showToast('EXPORTED ' + packets.length + ' LOGS');
    } catch (e) {
        copyTextWithFallback(payload);
        appendConsoleLine('COPIED ' + packets.length + ' PACKETS TO CLIPBOARD.');
    }
};

const runTerminalCommand = function(rawInput) {
    const trimmed = String(rawInput || '').trim();
    if (!trimmed) return;

    appendConsoleLine('> ' + trimmed, true);

    const parts = trimmed.split(/\s+/);
    const cmd = parts[0].toLowerCase();
    const arg = parts.slice(1).join(' ');

    switch (cmd) {
        case 'help':
            appendConsoleLine('COMMANDS: help, status, time, date, glow, copy, send, note <text>, logs, export, ping, clear, reload');
            break;
        case 'time':
            appendConsoleLine('LOCAL TIME: ' + aodElements.mainClock.innerText + ':' + aodElements.secPulse.innerText + ' ' + aodElements.amPmLabel.innerText);
            break;
        case 'date':
            appendConsoleLine('LOCAL DATE: ' + aodElements.dayHeader.innerText + ' // ' + aodElements.fullDate.innerText);
            break;
        case 'status': {
            const packets = readStorage(STORAGE_KEYS.OUTBOX, []);
            appendConsoleLine(
                'NETWORK: ' + (navigator.onLine ? 'ONLINE' : 'OFFLINE') +
                ' | CACHE: ' + ('serviceWorker' in navigator ? 'ACTIVE' : 'UNSUPPORTED') +
                ' | MODE: ' + (aodElements.body.classList.contains('night-mode') ? 'AMBER' : 'ZEN') +
                ' | SAVED PACKETS: ' + packets.length
            );
            break;
        }
        case 'glow':
            toggleNightMode();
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
        case 'logs': {
            const packets = readStorage(STORAGE_KEYS.OUTBOX, []);
            if (packets.length === 0) {
                appendConsoleLine('NO LOCAL PACKETS SAVED YET.');
            } else {
                packets.slice(-8).forEach(function(p) {
                    appendConsoleLine(p.id + ' [' + p.time + ' ' + p.network + '] ' + p.note);
                });
            }
            break;
        }
        case 'export':
            exportOfflinePackets();
            break;
        case 'ping':
            runSmartMatchingPulse();
            appendConsoleLine(navigator.onLine ? 'PINGING EDGE...' : 'OFFLINE: LOCAL SYSTEM LATENCY 0MS');
            break;
        case 'clear':
            writeStorage(STORAGE_KEYS.CONSOLE_HISTORY, []);
            renderConsoleHistory([]);
            break;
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
 * In-App PWA Install Support (Chromium + iPadOS/iOS Safari Guided Sheet)
 */
const isStandaloneMode = function() {
    return window.matchMedia('(display-mode: standalone)').matches ||
           window.navigator.standalone === true;
};

const isAppleTouchDevice = function() {
    const ua = window.navigator.userAgent.toLowerCase();
    return /iphone|ipad|ipod/.test(ua) ||
           (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
};

const refreshInstallButtonVisibility = function() {
    if (!aodElements.installBtn) return;
    if (isStandaloneMode()) {
        aodElements.installBtn.hidden = true;
        return;
    }
    aodElements.installBtn.hidden = !(deferredInstallPrompt || isAppleTouchDevice());
};

const triggerPWAInstall = async function() {
    if (deferredInstallPrompt) {
        await deferredInstallPrompt.prompt();
        const choice = await deferredInstallPrompt.userChoice;
        if (choice && choice.outcome === 'accepted') {
            deferredInstallPrompt = null;
            refreshInstallButtonVisibility();
            showToast('INSTALLED FOR OFFLINE USE');
        }
        return;
    }
    if (aodElements.iosInstallModal) {
        aodElements.iosInstallModal.hidden = false;
    }
};

const closeIosInstallModal = function() {
    if (aodElements.iosInstallModal) {
        aodElements.iosInstallModal.hidden = true;
    }
};

window.addEventListener('beforeinstallprompt', function(event) {
    event.preventDefault();
    deferredInstallPrompt = event;
    refreshInstallButtonVisibility();
});

window.addEventListener('appinstalled', function() {
    deferredInstallPrompt = null;
    refreshInstallButtonVisibility();
    showToast('APP INSTALLED OFFLINE');
});

/**
 * Boot Sequence
 */
window.addEventListener('load', function() {
    // Restore saved glow mode
    const savedNightMode = readStorage(STORAGE_KEYS.NIGHT_MODE, false);
    if (savedNightMode) {
        aodElements.body.classList.add('night-mode');
        if (aodElements.glowBtn) aodElements.glowBtn.classList.add('active');
    }

    setupResizeObserver();
    initializeAodClock();
    refreshInstallButtonVisibility();

    // Live online/offline monitoring
    applyOfflineUIState(navigator.onLine);
    window.addEventListener('online', function() {
        applyOfflineUIState(true);
        runSmartMatchingPulse();
        showToast('LINK RESTORED');
    });
    window.addEventListener('offline', function() {
        applyOfflineUIState(false);
        showToast('OFFLINE MODE ACTIVE');
    });

    runSmartMatchingPulse();
    window.setInterval(runSmartMatchingPulse, 4000);
});
