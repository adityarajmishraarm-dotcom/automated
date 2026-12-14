# REPORT 4: Brave `adblock-rust` Engine & Network Interception Deep Dive
**Project:** Antigravity AI-Native Desktop Browser  
**Subsystem:** Brave Shields Network Filtering Engine & Universal Content Blocker  
**Files Audited:** `desktop/adblock_engine.js`, `src/core/adblock_engine.cpp`, `desktop/guest_preload.js`

---

## 1. Subsystem Architecture

The Antigravity ad-blocking engine is modeled directly on Brave's open-source `adblock-rust` architecture. It combines native, zero-copy network request interception with client-side cosmetic element hiding, filtering advertisements and behavioral trackers before any socket data is downloaded.

```
+-----------------------------------------------------------------------------------+
|                        BRAVE SHIELDS FILTERING PIPELINE                           |
+-----------------------------------------------------------------------------------+

                          Incoming Network Request (URL, Referrer)
                                             │
                                             ▼
                       [ Electron WebRequest Interception ]
                     session.webRequest.onBeforeRequest()
                                             │
                       ┌─────────────────────┴─────────────────────┐
                       ▼                                           ▼
          [ Native Rust Engine: Engine ]            [ JavaScript Fast Fallback Set ]
          adblock-rs Compiled Binary (.node)       Sets & Pre-Compiled Regex Patterns
          • EasyList Core Rules                     • Blocked Domains (Set.has())
          • uBlock Origin Filters                   • Ad-Wall Path Signatures
          • Exception Rules (@@)                    • CPS Affiliate Tokens
                       │                                           │
                       └─────────────────────┬─────────────────────┘
                                             │
                       ┌─────────────────────┴─────────────────────┐
                       ▼                                           ▼
             Match Found: Cancel Request                  No Match: Allow Request
                 { cancel: true }                            { cancel: false }
                       │                                           │
                       ▼                                           ▼
               Update Telemetry:                           DOM Ready Event
             • totalBlocked++                                      │
             • savedBytes += estSize                               ▼
             • savedTimeMs += 120ms                   [ Cosmetic Filter Injection ]
                                                       • Inject Compiled CSS Rules
                                                       • Hide Annoyance Overlays
+-----------------------------------------------------------------------------------+
```

---

## 2. Technical Implementation ([desktop/adblock_engine.js](file:///c:/Users/Anurag/Desktop/automated%20browser/desktop/adblock_engine.js))

### 2.1 Native Rust Engine Integration (`tryLoadNativeRust`)
[desktop/adblock_engine.js](file:///c:/Users/Anurag/Desktop/automated%20browser/desktop/adblock_engine.js#L56-L98) probes the runtime environment for compiled native Rust binaries (`adblock-rust/index.js`, `adblock-rs/index.node`). When found:
1. Instantiates `adblockRust.FilterSet(false)`.
2. Compiles EasyList network rules (`||googleads.g.doubleclick.net^`, `||pubads.g.doubleclick.net^`).
3. Compiles cosmetic element-hiding selectors (`##ytd-ad-slot-renderer`, `##.ad-banner`).
4. Binds `new adblockRust.Engine(filterSet)` into memory for sub-microsecond matching.
If the native binary is absent, it seamlessly defaults to an in-process JS lookup table using `Set` lookups and pre-compiled regular expressions.

### 2.2 Dual-Layer Network Rules
The engine blocks broad categories of trackers and ads:
- **Global Ad Networks:** DoubleClick, Google Syndication, Criteo, Amazon Ad System, OpenX, Taboola, Outbrain, Quantserve, ScorecardResearch.
- **Media Streaming Ads:** Spotify commercial breaks (`spclient.wg.spotify.com/ads/*`), Jio Ads (`ads.jio.com`), Hotstar Ads (`hotstarads.com`).
- **Affiliate CPS & Clickjacking Redirects:** Identifies traffic funneling into affiliate tracking tokens (`aff_fcid=`, `tt=CPS_NORMAL`, `ali.pub`, `aff_trace_key=`).
- **ShadyLink Ad-Wall Paths:** Detects dynamic domain-generation algorithm (DGA) URLs matching distinctive path structures (`/sklnk/`, `/sklink/`, `bavar=0&puid=`).

### 2.3 Destination Allowlisting for Streaming & Download Hubs
Piracy and media streaming sites often use popups for legitimate downloads alongside ad-wall rotators. Rather than maintaining brittle, rapidly expiring blacklists, [adblock_engine.js](file:///c:/Users/Anurag/Desktop/automated%20browser/desktop/adblock_engine.js#L50-L51) applies an intelligent allowlist (`popupDestAllowlistRe`):
- Trusted destinations: Mega, Mediafire, Google Drive, Dropbox, PixelDrain, 1Fichier, YouTube, GitHub, Telegram.
- Popups opened from ad-injecting origins targeting any other domain are denied at the browser layer.

---

## 3. The YouTube Zero-Stall Architecture

### 3.1 The 5-Second Penalty Mechanism
Modern YouTube player implementations detect aggressive ad blockers when essential attestation requests (`/youtubei/v1/att/`) or playback telemetry endpoints are abruptly severed at the network boundary. When these requests fail, the client-side player enters an unrecoverable 5-second backoff loop or stalls indefinitely.

### 3.2 The Antigravity Solution
1. **Selective Network Routing:** Core player attestation calls are permitted to pass unimpeded.
2. **Pre-Player Response Sanitization in [guest_preload.js](file:///c:/Users/Anurag/Desktop/automated%20browser/desktop/guest_preload.js):** Intercepts player configuration responses before the HTML5 video engine receives them, recursively stripping advertising payloads (`adPlacements`, `playerAds`, `adSlots`).
3. **Playback Enforcement:** Upon initial load, the guest preload verifies `video.currentTime === 0` and ensures `paused === false`, guaranteeing immediate playback without pre-roll delay.

---

## 4. Cosmetic Element Hiding
In addition to network filtering, the engine aggregates cosmetic CSS rules into a unified stylesheet injected into every webview frame:
```css
/* Universal ad & overlay removal */
.ad-banner, .advertisement, [id^="google_ads_"],
ytd-ad-slot-renderer, ytd-in-feed-ad-layout-renderer,
ytd-banner-promo-renderer, .ytp-ad-overlay-container,
div[class*="sponsored-post"], iframe[src*="doubleclick"] {
    display: none !important;
    visibility: hidden !important;
    height: 0 !important;
    pointer-events: none !important;
}
```
This ensures zero visual layout shift (CLS), presenting clean page content to the user and AI visual grounding systems.
