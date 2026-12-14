const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');
const { getCosmeticCSS, getWatchRedirect, requestAction } = require('../desktop/youtube_adblock');
const preloadSource = fs.readFileSync(require.resolve('../desktop/youtube_adblock'), 'utf8');

test('YouTube Shields blocks ad requests while allowing playback traffic', () => {
    const initiatorOrigin = 'https://www.youtube.com';
    const decide = (url, resourceType) => requestAction({ url, resourceType, initiatorOrigin });

    assert.equal(decide('https://www.youtube.com/youtubei/v1/player/ad_break?key=test', 'xhr'), 'block');
    assert.equal(decide('https://www.youtube.com/pagead/ads', 'xhr'), 'block');
    assert.equal(decide('https://ad.doubleclick.net/adframe', 'subFrame'), 'block');
    assert.equal(decide('https://ad.doubleclick.net/video.mp4', 'media'), 'block');
    assert.equal(decide('https://www.youtube.com/youtubei/v1/player?key=test', 'xhr'), 'allow');
    assert.equal(decide('https://www.youtube.com/api/stats/playback', 'xhr'), 'allow');
    assert.equal(decide('https://rr1.googlevideo.com/videoplayback?itag=18', 'media'), 'allow');
    assert.equal(decide('https://rr1.googlevideo.com/videoplayback?sabr=1', 'xhr'), 'allow');
    assert.equal(requestAction({
        url: 'https://www.hotstar.com/in/home',
        resourceType: 'mainFrame',
        initiatorOrigin
    }), null);
    assert.match(getCosmeticCSS(initiatorOrigin), /ytd-ad-slot-renderer/);
    assert.doesNotMatch(getCosmeticCSS(initiatorOrigin), /(?:\bvideo\s*\{|ad-showing|ytp-ad-player-overlay)/);
});

function bootPreload(windowOverrides = {}, contextOverrides = {}) {
    const context = {
        URL,
        window: {
            location: { href: 'https://www.youtube.com/watch?v=example' },
            addEventListener() {},
            ...windowOverrides
        },
        document: { querySelectorAll: () => [], addEventListener() {} },
        MutationObserver: class { observe() {} },
        require: () => ({
            contextBridge: { executeInMainWorld: ({ func, args = [] }) => func(...args) },
            webFrame: { insertCSS() {} },
            ipcRenderer: { sendSync: () => 'css' }
        }),
        ...contextOverrides
    };
    vm.createContext(context);
    vm.runInContext(preloadSource, context);
    context.window.parsePlaybackJSON = vm.runInContext('JSON.parse', context);
    return context.window;
}

test('an individual watch navigation keeps the same video and start time', () => {
    const before = 'https://www.youtube.com/watch?v=example&t=30s';
    const redirected = getWatchRedirect(before);
    const after = new URL(redirected);
    assert.ok(after.searchParams.get('pp'));
    after.searchParams.delete('pp');
    assert.equal(after.href, before);
    assert.equal(getWatchRedirect(redirected), null);
    assert.equal(getWatchRedirect(`${before}&pp=existing`), null);
    assert.equal(getWatchRedirect('https://www.youtube.com/live/example'), null);
    assert.equal(getWatchRedirect('https://www.hotstar.com/watch?v=example'), null);
});

test('playlists and mixes keep their original playback context', () => {
    const watch = 'https://www.youtube.com/watch?v=example';
    for (const query of ['list=playlist', 'list=RDexample&index=4', 'start_radio=1', 'index=1']) {
        assert.equal(getWatchRedirect(`${watch}&${query}&t=52s`), null);
    }
});

test('inline playback leaves the volume preference in charge for the requested video', () => {
    const watch = 'https://www.youtube.com/watch?v=example';
    const playerResponse = {
        videoDetails: { videoId: 'example' },
        playerConfig: { audioConfig: { muteOnStart: true, volume: 72 } }
    };
    const inlinePage = bootPreload({ location: { href: getWatchRedirect(watch) } });
    inlinePage.ytInitialPlayerResponse = structuredClone(playerResponse);
    assert.deepEqual(inlinePage.ytInitialPlayerResponse.playerConfig.audioConfig, { volume: 72 });
    const other = { ...playerResponse, videoDetails: { videoId: 'different' } };
    assert.equal(inlinePage.parsePlaybackJSON(JSON.stringify(other)).playerConfig.audioConfig.muteOnStart, true);
    const page = bootPreload({ location: { href: watch } });
    page.ytInitialPlayerResponse = structuredClone(playerResponse);
    assert.equal(page.ytInitialPlayerResponse.playerConfig.audioConfig.muteOnStart, true);
});

test('Mix prefetch and player reads remove ad slots while keeping transport, heartbeat and playlist data', async () => {
    const payload = {
        streamingData: { serverAbrStreamingUrl: 'signed-content-url' },
        playabilityStatus: { status: 'OK' },
        adPlacements: [{ adPlacementRenderer: {} }],
        playerAds: [{ playerLegacyDesktopWatchAdsRenderer: {} }],
        adSlots: [{ adSlotRenderer: {} }],
        adBreakHeartbeatParams: 'untouched-heartbeat'
    };
    const serialized = JSON.stringify(payload);
    class FakeResponse {
        constructor(path, text) {
            this.url = `https://www.youtube.com${path}`;
            this.value = text;
            this.ok = true;
        }
        async json() { return JSON.parse(this.value); }
        async text() { return this.value; }
    }
    class FakeXHR {
        readyState = 4;
        status = 200;
        responseType = 'text';
        responseURL = 'https://www.youtube.com/youtubei/v1/next';
        get responseText() { return this.value; }
        get response() { return this.value; }
    }
    const page = bootPreload({ Response: FakeResponse, XMLHttpRequest: FakeXHR });
    const { adPlacements, playerAds, adSlots, ...content } = payload;
    assert.deepEqual(await new FakeResponse('/youtubei/v1/player', serialized).json(), content);
    assert.equal(await new FakeResponse('/youtubei/v1/browse', serialized).text(), serialized);
    const prefetch = { endpoint: { watchEndpoint: { playlistId: 'RDtest', unserializedPrefetchData: { playerResponse: payload } } } };
    const expected = { endpoint: { watchEndpoint: { playlistId: 'RDtest', unserializedPrefetchData: { playerResponse: content } } } };
    assert.deepEqual(JSON.parse(await new FakeResponse('/youtubei/v1/resolve_url', JSON.stringify(prefetch)).text()), expected);
    const xhr = new FakeXHR();
    xhr.value = ")]}'\n" + JSON.stringify([{ playerResponse: payload }, { nextResponse: { playlistId: 'RDtest' } }]);
    const cleaned = xhr.response;
    assert.equal(cleaned, xhr.responseText);
    assert.deepEqual(JSON.parse(cleaned.slice(5)), [{ playerResponse: content }, { nextResponse: { playlistId: 'RDtest' } }]);
    assert.equal(page.__nexoraYouTubeAdSlotsBlocked, 9);
});

test('the same bootstrap filter handles normal videos, playlists, live streams, and long videos', () => {
    const routes = [
        ['/watch?v=short', { videoId: 'short', lengthSeconds: '68' }],
        ['/watch?v=album&list=PL-example', { videoId: 'album' }],
        ['/watch?v=mix&list=RD-example', { videoId: 'mix' }],
        ['/live/stream', { videoId: 'stream', isLiveContent: true }],
        ['/watch?v=lecture', { videoId: 'lecture', lengthSeconds: '8900' }]
    ];
    for (const [path, videoDetails] of routes) {
        const page = bootPreload({ location: { href: `https://www.youtube.com${path}` } });
        const playback = {
            videoDetails,
            adBreakHeartbeatParams: 'untouched-heartbeat',
            streamingData: { serverAbrStreamingUrl: 'signed-content-url', hlsManifestUrl: 'live-content-url' }
        };
        const response = {
            ...playback,
            adPlacements: [{ placement: 'existing' }],
            adSlots: [{ adSlotRenderer: {} }],
            playerAds: [{ playerLegacyDesktopWatchAdsRenderer: {} }]
        };
        page.ytInitialPlayerResponse = response;
        assert.strictEqual(page.ytInitialPlayerResponse, response);
        assert.deepEqual(response, playback);
        assert.equal(page.__nexoraYouTubeAdSources.initial, 3);
    }
});

test('a get_watch fetch keeps its filter scope when YouTube returns an anonymous response or clones it', async () => {
    const data = { playerResponse: { videoDetails: { videoId: 'content' }, adSlots: [{}] } };
    class Reply {
        url = '';
        ok = true;
        async arrayBuffer() { return new TextEncoder().encode(JSON.stringify(data)).buffer; }
        clone() { return new Reply(); }
    }
    const page = bootPreload({
        Response: Reply,
        fetch: async () => new Reply()
    }, { TextDecoder, TextEncoder });
    const original = await page.fetch('https://www.youtube.com/youtubei/v1/get_watch');
    const read = async reply => JSON.parse(new TextDecoder().decode(await reply.arrayBuffer()));
    assert.deepEqual(await read(original.clone()), { playerResponse: { videoDetails: { videoId: 'content' } } });
    assert.deepEqual(await read(await page.fetch('https://rr1.googlevideo.com/videoplayback?sabr=1')), data);
    assert.equal(page.__nexoraYouTubeAdSlotsBlocked, 1);
});

test('parsing reached through a new envelope preserves playback data and unrelated fields', () => {
    const page = bootPreload({}, {
        document: { querySelectorAll: () => assert.fail('Filtering must not inspect or hide the player') }
    });
    const data = {
        nested: [{ layer: { payload: { playerResponse: { adSlots: [{}], streamingData: { adSlots: ['signed metadata'] } } } } }],
        settings: { adSlots: ['unrelated'] }
    };
    const filtered = page.parsePlaybackJSON(JSON.stringify(data));
    assert.equal(filtered.nested[0].layer.payload.playerResponse.adSlots, undefined);
    assert.equal(filtered.nested[0].layer.payload.playerResponse.streamingData.adSlots[0], 'signed metadata');
    assert.equal(filtered.settings.adSlots[0], 'unrelated');
    assert.equal(page.__nexoraYouTubeAdSources.parsed, 1);
});

test('same-origin workers filter structured player responses before delivery and leave media bytes alone', () => {
    class Worker extends EventTarget {}
    const page = bootPreload({ Worker });
    const worker = new page.Worker('blob:https://www.youtube.com/mock');
    const data = { result: { videoDetails: { videoId: 'live' }, playerAds: [{}] }, chunk: new Uint8Array([4, 8, 15]) };
    worker.dispatchEvent(new MessageEvent('message', { data }));
    assert.equal(data.result.playerAds, undefined);
    assert.deepEqual([...data.chunk], [4, 8, 15]);
    assert.equal(page.__nexoraYouTubeAdSources.worker, 1);
    const crossOrigin = new page.Worker('https://other.example/worker.js');
    const unrelated = { result: { videoDetails: { videoId: 'live' }, playerAds: [{}] } };
    crossOrigin.dispatchEvent(new MessageEvent('message', { data: unrelated }));
    assert.equal(unrelated.result.playerAds.length, 1);
});
