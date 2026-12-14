const youtubeHost = /(?:^|\.)youtube(?:-nocookie)?\.com$/;
// YouTube player parameters for its inline playback context without preroll slots.
// https://github.com/brave/brave-browser/issues/56550
const inlinePlaybackParams = 'eAFgAQ';
// YouTube ad endpoints from EasyList, with ad-network assets scoped by request type.
// https://easylist.to/easylist/easylist.txt
const filterRules = [
    '||youtube.com/pagead/',
    '||youtube.com/youtubei/v1/player/ad_break',
    '||googleads.g.doubleclick.net/pagead/ads',
    '||google.com/pagead/lvz^',
    '||google.co.in/pagead/lvz^',
    '||doubleclick.net^$script,image,ping,subdocument,media',
    '||googlesyndication.com^$script,image,ping,subdocument,media',
    '||googleadservices.com^$script,image,ping,subdocument,media',
    '||youtube.com^$generichide',
    'youtube.com##ytd-rich-item-renderer:has(> #content > ytd-ad-slot-renderer)',
    'youtube.com##.ytp-suggested-action > .ytp-suggested-action-badge',
    'youtube.com##yt-overlay-product-sticker',
    'm.youtube.com##ytm-rich-item-renderer > ad-slot-renderer'
].join('\n');
let nativeEngine;
const cosmeticCSS = `
    ytd-ad-slot-renderer,
    ytd-banner-promo-renderer,
    ytd-statement-banner-renderer,
    ytd-in-feed-ad-layout-renderer,
    ytd-promoted-video-renderer,
    ytd-promoted-sparkles-web-renderer,
    ytd-action-companion-ad-renderer,
    ytd-display-ad-renderer,
    ytd-rich-item-renderer:has(ytd-ad-slot-renderer),
    ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-ads"],
    #masthead-ad,
    #player-ads,
    ad-slot-renderer { display: none !important; }
`;

function isYouTubeUrl(value) {
    const url = URL.parse(value || '');
    return url?.protocol === 'https:' && youtubeHost.test(url.hostname);
}

function getCosmeticCSS(url) {
    const matches = nativeEngine?.urlCosmeticResources(url).hide_selectors ?? [];
    return matches.length ? `${cosmeticCSS}\n${matches.join(', ')} { display: none !important; }` : cosmeticCSS;
}

function getWatchRedirect(value) {
    const url = URL.parse(value);
    if (url?.origin !== 'https://www.youtube.com' || url.pathname !== '/watch') return null;
    const params = url.searchParams;
    // Keep the playback context YouTube selects for playlists and radio mixes.
    if (!params.get('v') || ['pp', 'list', 'index', 'start_radio'].some(key => params.has(key))) return null;
    params.set('pp', inlinePlaybackParams);
    return url.href;
}

// A null result leaves non-YouTube traffic with the browser's usual Shields.
function requestAction(details) {
    const { url, resourceType, initiatorOrigin, referrer } = details;
    const destination = URL.parse(url);
    if (!destination) return null;
    const fromYouTube = [initiatorOrigin, referrer].find(isYouTubeUrl);

    if (!isYouTubeUrl(url) && !(resourceType !== 'mainFrame' && fromYouTube)) return null;

    // Playlists, player APIs and video streams can carry both programming and ads.
    // Only intercept ad-only assets with a known host or path.
    const requestType = resourceType === 'subFrame' ? 'subdocument' : resourceType;
    if (nativeEngine && resourceType !== 'mainFrame' &&
        nativeEngine.check(url, fromYouTube || destination.origin, requestType)) return 'block';
    return 'allow';
}

function installPlayerAdBlock(playbackParams) {
    if (window.__nexoraYouTubeAdBlock) return;
    window.__nexoraYouTubeAdBlock = true;
    const origin = new URL(window.location.href).origin;
    const adKeys = ['adPlacements', 'adSlots', 'playerAds'];
    const nativeParse = JSON.parse;
    const nativeStringify = JSON.stringify;
    const hasAdFields = /"(?:adPlacements|adSlots|playerAds)"\s*:/;
    const playbackFields = new Set(['streamingData', 'playbackTracking', 'videoDetails', 'playabilityStatus', 'playbackContext']);
    const page = new URL(window.location.href);
    const previewId = page.pathname === '/watch' && page.searchParams.get('pp') === playbackParams
        ? page.searchParams.get('v')
        : null;
    const needsFiltering = text => hasAdFields.test(text) || (previewId && text.includes('"muteOnStart"'));

    function isPlaybackResponse(value) {
        const url = URL.parse(value);
        return url?.origin === origin &&
            /^\/(?:youtubei\/v1\/(?:player|next|get_watch|resolve_url)|playlist|watch)$/.test(url.pathname);
    }

    // Recognize player records even when a feed or prefetch nests them in an unfamiliar envelope.
    // Ad arrays are optional. Stream manifests, playback policy and ad heartbeat data stay intact.
    function removeAdSlots(payload, source) {
        if (!payload || typeof payload !== 'object') return false;
        const pending = [{ value: payload, playerResponse: false }];
        const visited = new WeakSet();
        let removed = 0;
        let removedPreviewMute = false;
        while (pending.length) {
            const { value, playerResponse } = pending.pop();
            const prototype = Object.getPrototypeOf(value);
            if (!Array.isArray(value) && prototype && Object.getPrototypeOf(prototype) !== null) continue;
            const hasPlaybackDetails = typeof value.videoDetails?.videoId === 'string' ||
                (value.streamingData && typeof value.playabilityStatus?.status === 'string');
            if (playerResponse || hasPlaybackDetails) {
                if (previewId && value.videoDetails?.videoId === previewId) {
                    const audio = value.playerConfig?.audioConfig;
                    if (audio?.muteOnStart === true && Object.getOwnPropertyDescriptor(audio, 'muteOnStart')?.configurable) {
                        delete audio.muteOnStart;
                        removedPreviewMute = true;
                    }
                }
                for (const key of adKeys) {
                    const field = Object.getOwnPropertyDescriptor(value, key);
                    if (field?.configurable && Array.isArray(field.value) && field.value.length) {
                        removed += field.value.length;
                        delete value[key];
                    }
                }
            }
            if (visited.has(value)) continue;
            visited.add(value);
            for (const key of Object.keys(value)) {
                if (playbackFields.has(key)) continue;
                const child = Object.getOwnPropertyDescriptor(value, key)?.value;
                if (child && typeof child === 'object') {
                    pending.push({ value: child, playerResponse: key === 'playerResponse' });
                }
            }
        }
        if (removed) {
            window.__nexoraYouTubeAdSlotsBlocked = (window.__nexoraYouTubeAdSlotsBlocked || 0) + removed;
            const totals = window.__nexoraYouTubeAdSources ||= Object.create(null);
            totals[source] = (totals[source] || 0) + removed;
        }
        return removed > 0 || removedPreviewMute;
    }

    const initialKey = 'ytInitialPlayerResponse';
    const initial = Object.getOwnPropertyDescriptor(window, initialKey);
    if (!initial || (initial.configurable && initial.writable)) {
        let response = initial?.value;
        removeAdSlots(response, 'initial');
        Object.defineProperty(window, initialKey, {
            configurable: true,
            enumerable: initial?.enumerable ?? true,
            get: () => response,
            set(value) {
                removeAdSlots(value, 'initial');
                response = value;
            }
        });
    }

    // Some playback responses are deserialized after their request URL has been lost.
    // Verify the player response structure before touching any parsed data.
    JSON.parse = new Proxy(nativeParse, {
        apply(target, receiver, args) {
            const data = Reflect.apply(target, receiver, args);
            if (typeof args[0] === 'string' && needsFiltering(args[0])) removeAdSlots(data, 'parsed');
            return data;
        }
    });

    if (window.Worker) {
        window.Worker = new Proxy(window.Worker, {
            construct(target, args, newTarget) {
                const worker = Reflect.construct(target, args, newTarget);
                if (URL.parse(args[0], window.location.href)?.origin === origin) {
                    worker.addEventListener('message', event => removeAdSlots(event.data, 'worker'), true);
                }
                return worker;
            }
        });
    }

    function filterText(text, source) {
        if (typeof text !== 'string' || !needsFiltering(text)) return text;
        try {
            const prefixLength = text.startsWith(")]}'") ? text.indexOf('\n') + 1 : 0;
            const payload = nativeParse(text.slice(prefixLength));
            return removeAdSlots(payload, source) ? text.slice(0, prefixLength) + nativeStringify(payload) : text;
        } catch {
            return text;
        }
    }

    if (window.Response) {
        const response = window.Response.prototype;
        const nativeJson = response.json;
        const nativeText = response.text;
        const nativeArrayBuffer = response.arrayBuffer;
        const nativeClone = response.clone;
        const playbackResponses = new WeakSet();

        if (window.fetch) {
            const fetch = window.fetch;
            window.fetch = function (input, ...args) {
                const result = fetch.call(this, input, ...args);
                const target = URL.parse(input?.url ?? input, origin);
                if (!target || !isPlaybackResponse(target.href)) return result;
                return result.then(value => {
                    if (value.ok && (!value.url || isPlaybackResponse(value.url))) playbackResponses.add(value);
                    return value;
                });
            };
        }

        const shouldFilter = value => value.ok && (playbackResponses.has(value) || isPlaybackResponse(value.url));
        response.clone = function (...args) {
            const copy = nativeClone.apply(this, args);
            if (playbackResponses.has(this)) playbackResponses.add(copy);
            return copy;
        };
        response.json = function (...args) {
            const value = nativeJson.apply(this, args);
            if (!shouldFilter(this)) return value;
            return value.then(payload => {
                removeAdSlots(payload, 'fetch');
                return payload;
            });
        };
        response.text = function (...args) {
            const value = nativeText.apply(this, args);
            return shouldFilter(this) ? value.then(text => filterText(text, 'fetch')) : value;
        };
        response.arrayBuffer = function (...args) {
            const value = nativeArrayBuffer.apply(this, args);
            if (!shouldFilter(this)) return value;
            return value.then(buffer => {
                const text = new TextDecoder().decode(buffer);
                const filtered = filterText(text, 'fetch');
                return filtered === text ? buffer : new TextEncoder().encode(filtered).buffer;
            });
        };
    }

    if (window.XMLHttpRequest) {
        const xhr = window.XMLHttpRequest.prototype;
        const filteredBody = new WeakMap();
        for (const name of ['response', 'responseText']) {
            const descriptor = Object.getOwnPropertyDescriptor(xhr, name);
            if (!descriptor?.get || !descriptor.configurable) continue;
            Object.defineProperty(xhr, name, {
                ...descriptor,
                get() {
                    const value = descriptor.get.call(this);
                    if (this.readyState !== 4 || this.status < 200 || this.status >= 300 ||
                        !isPlaybackResponse(this.responseURL)) return value;
                    if (typeof value === 'string') {
                        const previous = filteredBody.get(this);
                        if (previous?.source === value) return previous.result;
                        const result = filterText(value, 'xhr');
                        filteredBody.set(this, { source: value, result });
                        return result;
                    }
                    if (this.responseType === 'json') removeAdSlots(value, 'xhr');
                    if (this.responseType === 'arraybuffer' && value instanceof ArrayBuffer) {
                        const previous = filteredBody.get(this);
                        if (previous?.source === value) return previous.result;
                        const text = new TextDecoder().decode(value);
                        const filtered = filterText(text, 'xhr');
                        const result = filtered === text ? value : new TextEncoder().encode(filtered).buffer;
                        filteredBody.set(this, { source: value, result });
                        return result;
                    }
                    return value;
                }
            });
        }
    }

}

if (typeof window === 'undefined') {
    try {
        const { FilterSet, Engine } = require('./adblock-rust');
        const filterSet = new FilterSet(false);
        filterSet.addFilters(filterRules);
        nativeEngine = new Engine(filterSet);
    } catch (error) {
        console.warn('[YouTube Shields] Native filters unavailable:', error.message);
    }
    module.exports = { getCosmeticCSS, getWatchRedirect, isYouTubeUrl, requestAction };
} else if (isYouTubeUrl(window.location.href)) {
    const { contextBridge, ipcRenderer, webFrame } = require('electron');
    const css = ipcRenderer.sendSync('youtube-shields-css');
    if (css) {
        webFrame.insertCSS(css, { cssOrigin: 'user' });
        contextBridge.executeInMainWorld({ func: installPlayerAdBlock, args: [inlinePlaybackParams] });
    }
}
