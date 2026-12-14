(function () {
    function installHotstarAdBlock() {
        const targetWindow = window;
        if (!targetWindow || targetWindow.__brave_universal_preload_active) return;
        targetWindow.__brave_universal_preload_active = true;

        // Error recording for diagnostics and A/B/C testing (capped at 100 entries to prevent memory leak)
        targetWindow.__capturedErrors = targetWindow.__capturedErrors || [];
        function recordError(item) {
            try {
                if (targetWindow.__capturedErrors.length >= 100) targetWindow.__capturedErrors.shift();
                targetWindow.__capturedErrors.push(item);
            } catch (e) { }
        }
        try {
            const _origConsoleError = targetWindow.console.error;
            targetWindow.console.error = function (...args) {
                try {
                    recordError({
                        time: Date.now(),
                        type: 'console.error',
                        msg: args.map(a => typeof a === 'object' ? (a && a.message ? a.message : JSON.stringify(a)) : String(a)).join(' ').slice(0, 300)
                    });
                } catch (e) { }
                return _origConsoleError.apply(this, args);
            };
            targetWindow.addEventListener('error', e => {
                try {
                    recordError({
                        time: Date.now(),
                        type: 'uncaught',
                        msg: String(e.message || e.error || e).slice(0, 300)
                    });
                } catch (err) { }
            });
            targetWindow.addEventListener('unhandledrejection', e => {
                try {
                    recordError({
                        time: Date.now(),
                        type: 'unhandledrejection',
                        msg: String(e.reason && e.reason.message || e.reason || e).slice(0, 300)
                    });
                } catch (err) { }
            });
        } catch (e) { }

        // A/B/C Test Harness Mode Reader
        const currentTestMode = (function () {
            try {
                const u = targetWindow.location && targetWindow.location.href;
                if (u && u.includes('ag_test_mode=')) {
                    const m = u.match(/ag_test_mode=([ABC])/);
                    if (m) return m[1];
                }
                return targetWindow.localStorage.getItem('ag_test_mode') || null;
            } catch (e) { return null; }
        })();

        // DEBUG kill-switch (A/B testing only):
        //   localStorage.ag_alloff='1' or testMode === 'A' -> disable this preload entirely
        const AG_ALL_OFF = (function () {
            if (currentTestMode === 'A') return true;
            try { return targetWindow.localStorage.getItem('ag_alloff') === '1'; } catch (e) { return false; }
        })();
        if (AG_ALL_OFF) {
            targetWindow.__brave_universal_adblock_active = true;
            targetWindow.__ag_alloff = true;
            return;
        }

        let adPlayback;
        function updateAdPlayback(video, adPlaying) {
            if (adPlayback && (adPlayback.video !== video || !adPlaying)) {
                const { video: previous, muted, rate, visibility } = adPlayback;
                previous.muted = muted;
                if (previous.playbackRate === 8) previous.playbackRate = rate;
                if (visibility.value) {
                    previous.style.setProperty('visibility', visibility.value, visibility.priority);
                } else {
                    previous.style.removeProperty('visibility');
                }
                adPlayback = undefined;
            }
            if (!video || !adPlaying || adPlayback) return;
            adPlayback = {
                video,
                muted: video.muted,
                rate: video.playbackRate,
                visibility: {
                    value: video.style.getPropertyValue('visibility'),
                    priority: video.style.getPropertyPriority('visibility')
                }
            };
            video.muted = true;
            video.style.setProperty('visibility', 'hidden', 'important');
            try { video.playbackRate = 8; } catch (_) { }
        }

        if (currentTestMode === 'B' || currentTestMode === 'C') return;
        const document = targetWindow.document;
        const visible = element => element.getClientRects().length > 0 &&
            targetWindow.getComputedStyle(element).visibility === 'visible';
        const handleAd = () => {
            const video = document.querySelector('video');
            const skip = Array.from(document.querySelectorAll(
                'button[aria-label="skip ad" i], button[data-testid="skip-ad-button"], button[data-testid="skip-ad"]'
            )).find(button => !button.disabled && visible(button));
            const badge = Array.from(document.querySelectorAll(
                '[data-ad-playing="true"], [data-testid="ad-badge"], [class*="AdBadge"], [class*="ad-badge"]'
            )).some(visible);
            updateAdPlayback(video, Boolean(skip || badge));
            if (skip) skip.click();
        };
        document.addEventListener('play', handleAd, true);
        document.addEventListener('playing', handleAd, true);
        setInterval(handleAd, 200);
    }

    if (typeof window === 'undefined' || window.location.protocol !== 'https:') return;
    if (!/(?:^|\.)(?:hotstar|jiohotstar|jiocinema)\.com$/.test(window.location.hostname)) return;
    const { contextBridge } = require('electron');
    contextBridge.executeInMainWorld({ func: installHotstarAdBlock });
})();
