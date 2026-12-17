/**
 * AUTAI-_- ZEN: MASTER SCRIPT ENGINE (12-HOUR EDITION)
 * FULL CODE FORMAT - NO SHORTHAND [cite: 2026-02-28]
 * NATIVE iPadOS 26 COMPATIBLE [cite: 2026-02-22]
 */

const aodElements = {
    mainClock: document.getElementById('time'),
    secPulse: document.getElementById('ms-pulse'),
    terminalLog: document.getElementById('log'),
    pingValue: document.getElementById('lat'),
    packetLine: document.getElementById('packet-pulse'),
    dayHeader: document.getElementById('day'),
    fullDate: document.getElementById('fullDate'),
    statusDot: document.getElementById('statusDot')
};

/**
 * Register Service Worker for Offline Persistence
 * Uses sw.js to cache assets for live offline use [cite: 2025-10-02]
 */
if ("serviceWorker" in navigator) {
    window.addEventListener("load", function() {
        navigator.serviceWorker.register("./sw.js")
            .then(function(registration) {
                console.log("AOD_SYSTEM: OFFLINE_PROTOCOL_READY");
            })
            .catch(function(error) {
                console.log("AOD_SYSTEM: OFFLINE_PROTOCOL_FAILED", error);
            });
    });
}

/**
 * Core AOD Clock Loop
 * Updated to 12-Hour format with dynamic AM/PM indicator [cite: 2026-02-28]
 */
const initializeAodClock = function() {
    const renderFrame = function() {
        const now = new Date();

        const hourRaw = now.getHours();
        const isPM = hourRaw >= 12;

        /* 12-Hour Logic conversion [cite: 2026-02-14] */
        let hour12 = hourRaw % 12;
        if (hour12 === 0) {
            hour12 = 12;
        }

        const hours = String(hour12).padStart(2, '0');
        const minutes = String(now.getMinutes()).padStart(2, '0');
        const seconds = String(now.getSeconds()).padStart(2, '0');

        /* Render Primary Clock */
        if (aodElements.mainClock) {
            aodElements.mainClock.innerText = hours + ":" + minutes;
        }

        /* Render Milliseconds / Seconds Pulse */
        if (aodElements.secPulse) {
            aodElements.secPulse.innerText = seconds;
        }

        /* Dynamic AM/PM Indicator Logic [cite: 2026-02-22] */
        if (aodElements.statusDot) {
            if (isPM === true) {
                // Orange for PM (Night Mode feel)
                aodElements.statusDot.style.backgroundColor = "#FF9F0A";
                aodElements.statusDot.style.boxShadow = "0px 0px 8px #FF9F0A";
            } else {
                // Green for AM (System Active feel)
                aodElements.statusDot.style.backgroundColor = "#34C759";
                aodElements.statusDot.style.boxShadow = "0px 0px 8px #34C759";
            }
        }

        /* Request next hardware-accelerated frame */
        window.requestAnimationFrame(renderFrame);
    };
    renderFrame();
};

/**
 * Smart Matching Network Pulse
 * Monitors connectivity and updates terminal status [cite: 2025-09-07]
 */
const runSmartMatchingPulse = async function() {
    const pulseStart = performance.now();
    try {
        /* Handshake with Cloudflare edge to determine latency */
        const handshake = await fetch('https://1.1.1.1/cdn-cgi/trace', { 
            mode: 'no-cors', 
            cache: 'no-store' 
        });

        const latency = Math.round(performance.now() - pulseStart);

        if (aodElements.pingValue) {
            aodElements.pingValue.innerText = latency.toString();
        }

        if (aodElements.terminalLog) {
            aodElements.terminalLog.innerText = "LINK_STABLE // " + latency.toString() + "MS";
        }

        /* Visual Packet Animation */
        if (aodElements.packetLine) {
            aodElements.packetLine.classList.remove('packet-active');
            void aodElements.packetLine.offsetWidth;
            aodElements.packetLine.classList.add('packet-active');
        }

    } catch (networkError) {
        /* Fallback logic for when the iPad is offline [cite: 2025-09-07] */
        if (aodElements.terminalLog) {
            aodElements.terminalLog.innerText = "AOD_SYNC_LOCAL // OFFLINE";
        }
        if (aodElements.pingValue) {
            aodElements.pingValue.innerText = "--";
        }
    }
};

/**
 * System UI Actions
 */
const toggleNightMode = function() {
    document.body.classList.toggle('night-mode');
};

const copyTime = function() {
    const timeString = aodElements.mainClock.innerText + ":" + aodElements.secPulse.innerText;
    navigator.clipboard.writeText(timeString);
};

/* Initialization on window load [cite: 2026-02-14] */
window.addEventListener('load', function() {
    initializeAodClock();

    /* Set current Date and Day */
    const currentDate = new Date();
    if (aodElements.dayHeader) {
        aodElements.dayHeader.innerText = currentDate.toLocaleDateString('en-US', { weekday: 'long' }).toUpperCase();
    }
    if (aodElements.fullDate) {
        aodElements.fullDate.innerText = String(currentDate.getDate()).padStart(2, '0') + "/" + 
                                         String(currentDate.getMonth() + 1).padStart(2, '0') + "/" + 
                                         currentDate.getFullYear();
    }

    /* Start network monitoring cycle */
    runSmartMatchingPulse();
    window.setInterval(runSmartMatchingPulse, 4000);
});
