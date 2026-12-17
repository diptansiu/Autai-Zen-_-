/**
 * AUTAI-_- ZEN: MASTER SCRIPT ENGINE (OFFLINE-FIRST + DYNAMIC IPAD RESIZE)
 */

const STORAGE_KEYS = {
    NIGHT_MODE: 'autai_zen_night_mode',
    GLOW_COLOR: 'autai_zen_glow_color',
    GLOW_PALETTE: 'autai_zen_glow_palette',
    FONT: 'autai_zen_font',
    OUTBOX: 'autai_zen_offline_packets',
    CONSOLE_HISTORY: 'autai_zen_console_history'
};

const DEFAULT_GLOW_PALETTE = ['#FF9F0A', '#34C759', '#00F0FF', '#BF5AF2', '#FF375F'];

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
    fontBtn: document.getElementById('fontBtn'),
    addDeviceBtn: document.getElementById('addDeviceBtn'),
    cmdDrawer: document.getElementById('cmdDrawer'),
    consoleOutput: document.getElementById('consoleOutput'),
    consoleInput: document.getElementById('consoleInput'),
    addDeviceModal: document.getElementById('addDeviceModal'),
    offlineCacheStatus: document.getElementById('offlineCacheStatus'),
    appModeBadge: document.getElementById('appModeBadge'),
    appInstallHint: document.getElementById('appInstallHint'),
    installAppBtn: document.getElementById('installAppBtn'),
    saveWebsiteBtn: document.getElementById('saveWebsiteBtn'),
    glowModal: document.getElementById('glowModal'),
    glowToggleBtn: document.getElementById('glowToggleBtn'),
    spectrumStage: document.getElementById('spectrumStage'),
    glowSpectrumCanvas: document.getElementById('glowSpectrumCanvas'),
    spectrumCursor: document.getElementById('spectrumCursor'),
    glowSatSlider: document.getElementById('glowSatSlider'),
    glowSatReadout: document.getElementById('glowSatReadout'),
    glowPreviewSwatch: document.getElementById('glowPreviewSwatch'),
    glowHexReadout: document.getElementById('glowHexReadout'),
    glowPaletteList: document.getElementById('glowPaletteList'),
    toastNotice: document.getElementById('toastNotice')
};

let deferredInstallPrompt = null;
let toastTimer = null;
let lastDotColor = '';
let currentGlowHex = '#FF9F0A';
let spectrumState = { hue: 36, sat: 100, light: 52 };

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
if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.protocol === 'http:')) {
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
            const dotColor = isNightMode ? currentGlowHex : (isPM ? '#FF9F0A' : '#34C759');
            if (dotColor !== lastDotColor) {
                lastDotColor = dotColor;
                aodElements.statusDot.style.backgroundColor = dotColor;
                aodElements.statusDot.style.boxShadow = '0px 0px 8px ' + dotColor;
            }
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
 * Interactive Glow Spectrum Color Engine (100% Offline)
 */
const normalizeHexColor = function(hex) {
    const clean = String(hex || '').trim().toUpperCase();
    return /^#[0-9A-F]{6}$/.test(clean) ? clean : null;
};

const hexToRgb = function(hex) {
    const clean = normalizeHexColor(hex) || '#FF9F0A';
    return {
        r: parseInt(clean.slice(1, 3), 16),
        g: parseInt(clean.slice(3, 5), 16),
        b: parseInt(clean.slice(5, 7), 16)
    };
};

const rgbToHsl = function(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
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
    s /= 100; l /= 100;
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs((h / 60) % 2 - 1));
    const m = l - c / 2;
    let r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; }
    else if (h < 120) { r = x; g = c; }
    else if (h < 180) { g = c; b = x; }
    else if (h < 240) { g = x; b = c; }
    else if (h < 300) { r = x; b = c; }
    else { r = c; b = x; }
    const toHex = function(n) {
        return Math.round((n + m) * 255).toString(16).padStart(2, '0').toUpperCase();
    };
    return '#' + toHex(r) + toHex(g) + toHex(b);
};

const refreshGlowToggleButton = function() {
    const isOn = aodElements.body.classList.contains('night-mode');
    if (aodElements.glowBtn) {
        aodElements.glowBtn.classList.toggle('active', isOn);
    }
    if (aodElements.glowToggleBtn) {
        aodElements.glowToggleBtn.innerText = isOn ? 'GLOW: ON' : 'GLOW: OFF';
        aodElements.glowToggleBtn.classList.toggle('is-on', isOn);
    }
};

const updateSpectrumCursorFromState = function() {
    if (!aodElements.spectrumCursor) return;
    const xPct = Math.max(0, Math.min(100, (spectrumState.hue / 360) * 100));
    // Luminance spans 82% (top) down to 32% (bottom)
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

    // Horizontal rainbow spectrum
    const hueGrad = ctx.createLinearGradient(0, 0, w, 0);
    for (let stop = 0; stop <= 6; stop++) {
        const deg = stop * 60;
        hueGrad.addColorStop(stop / 6, 'hsl(' + deg + ', ' + sat + '%, 52%)');
    }
    ctx.fillStyle = hueGrad;
    ctx.fillRect(0, 0, w, h);

    // Vertical luminance overlay (bright luminous top -> vivid center -> deep bottom)
    const lumGrad = ctx.createLinearGradient(0, 0, 0, h);
    lumGrad.addColorStop(0, 'rgba(255, 255, 255, 0.62)');
    lumGrad.addColorStop(0.58, 'rgba(255, 255, 255, 0)');
    lumGrad.addColorStop(1, 'rgba(0, 0, 0, 0.48)');
    ctx.fillStyle = lumGrad;
    ctx.fillRect(0, 0, w, h);
};

const applyGlowColor = function(hex, activateGlow, syncSpectrum) {
    const valid = normalizeHexColor(hex);
    if (!valid) return false;
    currentGlowHex = valid;

    const rgb = hexToRgb(valid);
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

    writeStorage(STORAGE_KEYS.GLOW_COLOR, valid);
    lastDotColor = '';

    if (aodElements.glowHexReadout) aodElements.glowHexReadout.innerText = valid;
    if (aodElements.glowPreviewSwatch) {
        aodElements.glowPreviewSwatch.style.backgroundColor = valid;
        aodElements.glowPreviewSwatch.style.boxShadow = '0 0 12px ' + valid;
    }

    if (syncSpectrum) {
        const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
        spectrumState.hue = hsl.h;
        spectrumState.sat = Math.max(25, Math.min(100, hsl.s || 100));
        spectrumState.light = Math.max(32, Math.min(82, hsl.l));
        if (aodElements.glowSatSlider) aodElements.glowSatSlider.value = String(spectrumState.sat);
        if (aodElements.glowSatReadout) aodElements.glowSatReadout.innerText = spectrumState.sat + '%';
        renderGlowSpectrumCanvas();
        updateSpectrumCursorFromState();
    }

    if (activateGlow) {
        toggleNightMode(true, true);
    }

    renderGlowPalette();
    return true;
};

const getGlowPalette = function() {
    const saved = readStorage(STORAGE_KEYS.GLOW_PALETTE, null);
    if (Array.isArray(saved) && saved.length > 0) {
        return saved;
    }
    return DEFAULT_GLOW_PALETTE.slice();
};

const renderGlowPalette = function() {
    const listEl = aodElements.glowPaletteList;
    if (!listEl) return;
    listEl.innerHTML = '';

    const palette = getGlowPalette();
    palette.forEach(function(hex) {
        const chip = document.createElement('div');
        chip.className = 'glow-swatch-chip' + (hex === currentGlowHex ? ' is-selected' : '');
        chip.style.setProperty('--chip-color', hex);
        chip.setAttribute('role', 'button');
        chip.setAttribute('tabindex', '0');
        chip.onclick = function() {
            applyGlowColor(hex, true, true);
            setTerminalStatus('GLOW_AURA // ' + hex);
            showToast('GLOW: ' + hex);
        };
        chip.onkeydown = function(ev) {
            if (ev.key === 'Enter' || ev.key === ' ') {
                ev.preventDefault();
                chip.onclick();
            }
        };

        const dot = document.createElement('span');
        dot.className = 'glow-chip-dot';
        chip.appendChild(dot);

        const label = document.createElement('span');
        label.innerText = hex;
        chip.appendChild(label);

        if (palette.length > 1) {
            const removeBtn = document.createElement('button');
            removeBtn.type = 'button';
            removeBtn.className = 'glow-chip-remove';
            removeBtn.innerText = '×';
            removeBtn.title = 'Remove ' + hex;
            removeBtn.onclick = function(ev) {
                ev.stopPropagation();
                removeGlowColor(hex);
            };
            chip.appendChild(removeBtn);
        }

        listEl.appendChild(chip);
    });
};

const addCurrentGlowColor = function() {
    const hex = normalizeHexColor(currentGlowHex);
    if (!hex) return;
    const palette = getGlowPalette();
    if (!palette.includes(hex)) {
        palette.push(hex);
        writeStorage(STORAGE_KEYS.GLOW_PALETTE, palette);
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
    writeStorage(STORAGE_KEYS.GLOW_PALETTE, palette);
    if (currentGlowHex === hex) {
        applyGlowColor(palette[0], aodElements.body.classList.contains('night-mode'), true);
    } else {
        renderGlowPalette();
    }
    showToast('REMOVED ' + hex);
};

const handleSaturationSlide = function(val) {
    spectrumState.sat = Math.max(25, Math.min(100, Number(val) || 100));
    if (aodElements.glowSatReadout) {
        aodElements.glowSatReadout.innerText = spectrumState.sat + '%';
    }
    renderGlowSpectrumCanvas();
    const pickedHex = hslToHex(spectrumState.hue, spectrumState.sat, spectrumState.light);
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

    const pickedHex = hslToHex(spectrumState.hue, spectrumState.sat, spectrumState.light);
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
    aodElements.glowModal.hidden = false;
    renderGlowSpectrumCanvas();
    updateSpectrumCursorFromState();
    renderGlowPalette();
    refreshGlowToggleButton();
};

const closeGlowModal = function() {
    if (aodElements.glowModal) {
        aodElements.glowModal.hidden = true;
    }
};

const toggleNightMode = function(forceState, silent) {
    const nextState = typeof forceState === 'boolean'
        ? forceState
        : !aodElements.body.classList.contains('night-mode');

    aodElements.body.classList.toggle('night-mode', nextState);
    lastDotColor = '';
    refreshGlowToggleButton();
    writeStorage(STORAGE_KEYS.NIGHT_MODE, nextState);

    if (!silent) {
        const msg = nextState ? ('GLOW_MODE // ' + currentGlowHex) : 'GLOW_MODE // ZEN_ACTIVE';
        setTerminalStatus(msg);
        showToast(nextState ? ('GLOW: ' + currentGlowHex) : 'GLOW: OFF');
        appendConsoleLine('SYSTEM: ' + msg);
    }
};

const applyFontPreference = function(fontKey, silent) {
    const useAlexana = fontKey === 'alexana';
    aodElements.body.classList.toggle('font-alexana', useAlexana);
    if (aodElements.fontBtn) {
        aodElements.fontBtn.classList.toggle('font-active', useAlexana);
        aodElements.fontBtn.innerText = useAlexana ? 'ALEX' : 'FONT';
    }
    writeStorage(STORAGE_KEYS.FONT, useAlexana ? 'alexana' : 'nevera');

    if (useAlexana && document.fonts && document.fonts.load) {
        document.fonts.load('16px Alexana').catch(function() {
            // Local cached fallback handled by @font-face / SW
        });
    }

    if (!silent) {
        const msg = useAlexana ? 'FONT_ENGINE // ALEXANA' : 'FONT_ENGINE // NEVERA';
        setTerminalStatus(msg);
        showToast(useAlexana ? 'FONT: ALEXANA' : 'FONT: NEVERA');
        appendConsoleLine('SYSTEM: ' + msg);
    }
};

const toggleFontFamily = function(targetFont) {
    const currentIsAlexana = aodElements.body.classList.contains('font-alexana');
    const nextFont = targetFont ? targetFont.toLowerCase() : (currentIsAlexana ? 'nevera' : 'alexana');
    applyFontPreference(nextFont === 'alexana' ? 'alexana' : 'nevera', false);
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
    const hasSwController = 'serviceWorker' in navigator && Boolean(navigator.serviceWorker.controller);
    if (!navigator.onLine && !hasSwController) {
        updateResponsiveLayout();
        applyOfflineUIState(false);
        triggerPacketPulse();
        setTerminalStatus('SOFT_RELOAD // OFFLINE_CACHE_WARMING');
        showToast('SOFT RELOAD COMPLETE');
        return;
    }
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
            appendConsoleLine('COMMANDS: help, status, time, date, glow [on|off|spectrum|#hex], font [nevera|alexana], copy, send, note <text>, logs, export, save, ping, clear, reload');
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
                ' | MODE: ' + (aodElements.body.classList.contains('night-mode') ? currentGlowHex : 'ZEN') +
                ' | FONT: ' + (aodElements.body.classList.contains('font-alexana') ? 'ALEXANA' : 'NEVERA') +
                ' | SAVED PACKETS: ' + packets.length
            );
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
            } else if (normalizeHexColor(sub)) {
                const hex = normalizeHexColor(sub);
                applyGlowColor(hex, true, true);
                appendConsoleLine('GLOW COLOR SET -> ' + hex);
                showToast('GLOW: ' + hex);
            } else {
                appendConsoleLine('USAGE: glow [on|off|spectrum|#RRGGBB]');
            }
            break;
        }
        case 'font':
            if (arg && (arg.toLowerCase() === 'nevera' || arg.toLowerCase() === 'alexana')) {
                toggleFontFamily(arg.toLowerCase());
            } else {
                toggleFontFamily();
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
        case 'save':
            downloadStandaloneWebsite();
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
 * Unified Add to Device: PWA App Install + Single-File Standalone Website Export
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

const refreshAddDeviceModalUI = function() {
    const isFileProtocol = window.location.protocol === 'file:';
    const hasSwController = 'serviceWorker' in navigator && Boolean(navigator.serviceWorker.controller);

    if (aodElements.offlineCacheStatus) {
        if (isFileProtocol) {
            aodElements.offlineCacheStatus.innerText = 'MODE: STANDALONE LOCAL HTML FILE (100% OFFLINE)';
        } else if (hasSwController) {
            aodElements.offlineCacheStatus.innerText = 'OFFLINE CACHE: LOCKED & READY';
        } else {
            aodElements.offlineCacheStatus.innerText = 'OFFLINE CACHE: SYNCING FOR LOCAL USE';
        }
    }

    if (!aodElements.installAppBtn || !aodElements.appInstallHint || !aodElements.appModeBadge) return;

    if (isStandaloneMode()) {
        aodElements.appModeBadge.innerText = 'INSTALLED';
        aodElements.appInstallHint.innerText = 'Zen AOD is already installed and running as a standalone app on this device.';
        aodElements.installAppBtn.innerText = 'RUNNING AS APP';
        aodElements.installAppBtn.disabled = true;
        return;
    }

    aodElements.installAppBtn.disabled = false;

    if (isFileProtocol) {
        aodElements.appModeBadge.innerText = 'LOCAL FILE';
        aodElements.appInstallHint.innerText = 'You are running the local HTML website file. Open the hosted URL in Safari/Chrome to also add it as a Home Screen app.';
        aodElements.installAppBtn.innerText = 'HOW TO INSTALL AS APP';
    } else if (deferredInstallPrompt) {
        aodElements.appModeBadge.innerText = 'ONE-TAP';
        aodElements.appInstallHint.innerText = 'Install Zen AOD directly onto your device as a standalone offline app.';
        aodElements.installAppBtn.innerText = 'INSTALL APP NOW';
    } else if (isAppleTouchDevice()) {
        aodElements.appModeBadge.innerText = 'IPADOS / IOS';
        aodElements.appInstallHint.innerText = 'In Safari: tap the Share button in the toolbar, then tap "Add to Home Screen" to install it as a standalone offline app.';
        aodElements.installAppBtn.innerText = 'SHOW IPAD INSTALL STEPS';
    } else if (isDesktopSafari()) {
        aodElements.appModeBadge.innerText = 'SAFARI';
        aodElements.appInstallHint.innerText = 'In Safari menu bar: click File -> Add to Dock to install it as a standalone desktop app.';
        aodElements.installAppBtn.innerText = 'SHOW SAFARI STEPS';
    } else {
        aodElements.appModeBadge.innerText = 'BROWSER PWA';
        aodElements.appInstallHint.innerText = 'Click the Install App icon in your browser address bar (or browser menu -> Install ZenAOD) to install as a standalone app.';
        aodElements.installAppBtn.innerText = 'SHOW INSTALL STEPS';
    }
};

const openAddDeviceModal = function() {
    refreshAddDeviceModalUI();
    if (aodElements.addDeviceModal) {
        aodElements.addDeviceModal.hidden = false;
    }
};

const closeAddDeviceModal = function() {
    if (aodElements.addDeviceModal) {
        aodElements.addDeviceModal.hidden = true;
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

    const [htmlRes, cssRes, jsRes, fontRes, alexanaRes, svgRes, pngRes] = await Promise.all([
        fetch('/index.html'),
        fetch('/style.css'),
        fetch('/script.js'),
        fetch('/Nevera-Regular.otf'),
        fetch('/Alexana.woff'),
        fetch('/icon.svg'),
        fetch('/apple-touch-icon.png')
    ]);

    let htmlText = await htmlRes.text();
    let cssText = await cssRes.text();
    const jsText = await jsRes.text();
    const fontBase64 = arrayBufferToBase64(await fontRes.arrayBuffer());
    const alexanaBase64 = arrayBufferToBase64(await alexanaRes.arrayBuffer());
    const svgBase64 = arrayBufferToBase64(await svgRes.arrayBuffer());
    const pngBase64 = arrayBufferToBase64(await pngRes.arrayBuffer());

    cssText = cssText.replace(/url\(['"]?\/?Nevera-Regular\.otf['"]?\)/g, function() {
        return "url('data:font/otf;base64," + fontBase64 + "')";
    });
    cssText = cssText.replace(/src:\s*url\('https:\/\/fonts\.cdnfonts\.com[^']+'\)\s*format\('woff'\),\s*url\('\/Alexana\.woff'\)\s*format\('woff'\);/g, function() {
        return "src: url('data:font/woff;base64," + alexanaBase64 + "') format('woff');";
    });

    const safeJs = jsText.replace(new RegExp('<' + '/script', 'gi'), '<' + '\\/script');

    htmlText = htmlText.replace(/<link\s+rel="manifest"[^>]*>\s*/i, '');
    htmlText = htmlText.replace(/<link\s+rel="icon"[^>]*>/i, function() {
        return '<link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,' + svgBase64 + '">';
    });
    htmlText = htmlText.replace(/<link\s+rel="apple-touch-icon"[^>]*>/i, function() {
        return '<link rel="apple-touch-icon" href="data:image/png;base64,' + pngBase64 + '">';
    });
    htmlText = htmlText.replace(/<link\s+rel="stylesheet"\s+href="\/style\.css"[^>]*>/i, function() {
        return '<style>\n' + cssText + '\n</style>';
    });
    htmlText = htmlText.replace(/<script\s+src="\/script\.js"[^>]*><\/script>/i, function() {
        return '<script>\n' + safeJs + '\n</script>';
    });

    return htmlText;
};

const downloadStandaloneWebsite = async function() {
    const btn = aodElements.saveWebsiteBtn;
    const prevLabel = btn ? btn.innerText : '';
    if (btn) {
        btn.disabled = true;
        btn.innerText = 'PACKAGING STANDALONE SITE...';
    }

    try {
        const standaloneHtml = await buildStandaloneWebsiteHtml();
        const blob = new Blob([standaloneHtml], { type: 'text/html;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'autai-zen-standalone.html';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.setTimeout(function() {
            URL.revokeObjectURL(url);
        }, 1500);

        setTerminalStatus('STANDALONE_HTML_SAVED // OFFLINE_FILE_READY');
        appendConsoleLine('SAVED STANDALONE WEBSITE -> autai-zen-standalone.html');
        showToast('SAVED: autai-zen-standalone.html');
    } catch (err) {
        setTerminalStatus('STANDALONE_EXPORT_FAILED');
        showToast('EXPORT FAILED — TRY RELOADING ONCE ONLINE');
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerText = prevLabel || 'DOWNLOAD STANDALONE WEBSITE';
        }
    }
};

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

/**
 * Boot Sequence
 */
window.addEventListener('load', function() {
    // Restore saved glow color, mode & font
    const savedGlowColor = readStorage(STORAGE_KEYS.GLOW_COLOR, '#FF9F0A');
    applyGlowColor(savedGlowColor, false, true);

    const savedNightMode = readStorage(STORAGE_KEYS.NIGHT_MODE, false);
    if (savedNightMode) {
        aodElements.body.classList.add('night-mode');
    }
    refreshGlowToggleButton();
    setupGlowSpectrumInteractions();

    const savedFont = readStorage(STORAGE_KEYS.FONT, 'nevera');
    applyFontPreference(savedFont, true);

    setupResizeObserver();
    initializeAodClock();
    refreshAddDeviceModalUI();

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

    window.addEventListener('keydown', function(event) {
        if (event.key === 'Escape') {
            toggleTerminalDrawer(false);
            closeAddDeviceModal();
            closeGlowModal();
        }
    });

    runSmartMatchingPulse();
    window.setInterval(runSmartMatchingPulse, 4000);
});
