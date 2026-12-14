# REPORT 3: Desktop Shell, IPC Communication & Subsystems (`desktop/`)
**Project:** Antigravity AI-Native Desktop Browser  
**Subsystem:** Electron Desktop Shell, IPC Bridge & Guest Preload  
**Files Audited:** `desktop/main.js`, `desktop/guest_preload.js`, `desktop/hud.html`, `desktop/hud-renderer.js`, `desktop/styles.css`

---

## 1. Directory Structure of `desktop/`

```
desktop/
├── main.js                               # Electron main process (lifecycle, IPC, window management)
├── guest_preload.js                      # Universal webview injection script (Brave Shields, SoM, DOM)
├── adblock_engine.js                     # Brave Shields adblock-rust network interception engine
├── whisper_engine.js                     # Local offline ONNX Whisper speech-to-text engine
├── hud.html                              # Detached AI HUD secondary cockpit window
├── hud-renderer.js                       # Telemetry renderer for detached HUD window
├── index.html                            # Root HTML template mounting the React app
├── styles.css                            # Modern dark glassmorphic styling system
├── package.json                          # Dependencies & build scripts (npm start, electron)
├── demo_checkout.html                    # Offline test harness for autofill verification
├── models_cache/                         # Local cached ONNX models (whisper-base, whisper-tiny)
└── src/                                  # React 18 browser UI and AI Harness
```

---

## 2. Electron Main Process Deep Dive ([desktop/main.js](file:///c:/Users/Anurag/Desktop/automated%20browser/desktop/main.js))

### 2.1 Single Instance Lock & Chromium Performance Switches
To prevent cache contention and profile corruption on Windows, [desktop/main.js](file:///c:/Users/Anurag/Desktop/automated%20browser/desktop/main.js#L7-L39) enforces a strict single-instance lock and configures Chromium hardware acceleration flags:
- `disable-gpu-shader-disk-cache`: Prevents file-locking conflicts across instances.
- `enable-gpu-rasterization` & `enable-zero-copy`: Direct video memory transfer without CPU roundtrips.
- `enable-accelerated-2d-canvas` & `enable-accelerated-video-decode`: Ensures hardware-accelerated canvas animations and 60 FPS video decode.
- `autoplay-policy=no-user-gesture-required`: Enables seamless media playback verification without requiring manual user interaction.

### 2.2 Loopback AI REST Server (`127.0.0.1:4892`)
[desktop/main.js](file:///c:/Users/Anurag/Desktop/automated%20browser/desktop/main.js#L715-L1264) establishes a dedicated loopback HTTP server on port 4892. This decoupled control plane enables automated test suites, CLI tools, and background subagents to command the browser natively.

| Route | Method | Payload / Arguments | Downstream Action |
| :--- | :---: | :--- | :--- |
| `/api/status` | `GET` | None | Returns browser uptime, process ID, and Brave Shields blocking statistics. |
| `/api/focus` | `POST` | None | Restores, maximizes, focuses, and brings the browser window to top. |
| `/api/window/state` | `GET` | None | Returns window maximization, minimization, and bounding rect. |
| `/api/window/maximize` | `POST` | None | Toggles window maximization. |
| `/api/tabs` | `GET` | None | Dispatches `get-tabs` via IPC to query all active tabs, titles, and URLs. |
| `/api/tabs/new` | `POST` | `{ url: string }` | Opens a new tab with optional destination URL. |
| `/api/tabs/switch` | `POST` | `{ id: string, index: number }` | Switches focus to the target tab. |
| `/api/tabs/close` | `POST` | `{ id: string, index: number }` | Closes the specified tab and frees resources. |
| `/api/navigate` | `POST` | `{ url: string }` | Navigates the active tab to a URL or query. |
| `/api/command` | `POST` | `{ prompt: string }` | Dispatches a natural language task to the AI Harness. |
| `/api/click` | `POST` | `{ target: string }` | Clicks mark badge `#N` or text selector. |
| `/api/type` | `POST` | `{ text, target, submit, clear }` | Types text into form fields. |
| `/api/press_key` | `POST` | `{ key, modifiers }` | Dispatches hardware keyboard events (`Space`, `Enter`). |
| `/api/hover` | `POST` | `{ target: string }` | Simulates mouse hovering over an element. |
| `/api/scroll` | `POST` | `{ direction, amount, isPercent }` | Executes smooth proportional scrolling. |
| `/api/page/content` | `GET` | None | Extracts current page text, links, and structure. |
| `/api/page/context` | `GET` | None | Extracts active search inputs, Phase, and Set-of-Marks. |
| `/api/snapshot` | `POST` | `{ target: 'webview' \| 'window' }` | Captures high-res PNG frame to disk for VLM processing. |
| `/api/whisper/transcribe`| `POST` | `{ audioData, sampleRate, executeCommand }` | Runs local offline speech-to-text. |
| `/api/downloads` | `GET` | None | Returns current and completed download items. |
| `/api/downloads/cancel` | `POST` | `{ id: string }` | Cancels an ongoing download stream. |

### 2.3 High-Resolution VLM Snapshotting (`captureVlmSnapshot`)
[main.js](file:///c:/Users/Anurag/Desktop/automated%20browser/desktop/main.js#L764-L836) implements a visual snapshot pipeline:
1. Directs the renderer to capture the guest `<webview>` contents via `webContents.capturePage()`.
2. Encodes the raw bitmap to a PNG buffer and writes it atomically to the `snapshots/` directory.
3. Automatically computes image metadata (dimensions, timestamp, active URL, and title) and generates base64 representations for VLM multimodal consumption.

---

## 3. Universal Guest Preload Engine ([desktop/guest_preload.js](file:///c:/Users/Anurag/Desktop/automated%20browser/desktop/guest_preload.js))

The 106KB guest preload script is injected into every guest `<webview>` instance before any page script executes. It operates under two strict engineering guarantees:
1. **Zero Prototype Tampering:** Does not modify core web primitives (`fetch`, `JSON.parse`, `Promise`, `XMLHttpRequest`), avoiding detection by anti-bot monitors.
2. **Instant Playback at 0:00:** Neutralizes video advertisements before the player initializes, preventing playback stalls.

### 3.1 Non-Invasive Anti-Adblock Shims
Many websites employ ad-blocking detection scripts that poll for missing global advertising properties. [guest_preload.js](file:///c:/Users/Anurag/Desktop/automated%20browser/desktop/guest_preload.js#L87-L102) transparently stubs these objects:
```javascript
targetWindow.canRunAds = true;
targetWindow.google_ad_status = 1;
targetWindow.google_ad_client = undefined;
targetWindow.adsbygoogle = targetWindow.adsbygoogle || [];
targetWindow.adsbygoogle.loaded = true;
targetWindow.isAdBlockActive = false;
targetWindow.ga = targetWindow.ga || function () { };
targetWindow.gtag = targetWindow.gtag || function () { };
```

### 3.2 Anti-Clickjacking & Popup Deny-List
Piracy, media streaming, and file-hosting portals frequently wrap entire pages in transparent click-listeners that hijack user clicks to trigger popups. [guest_preload.js](file:///c:/Users/Anurag/Desktop/automated%20browser/desktop/guest_preload.js#L103-L148) intercepts `targetWindow.open` and monitors click events:
- Checks if the caller origin is an ad-injecting host.
- Matches destination URLs against known ad-wall signatures (e.g. `aff_fcid=`, `tt=CPS_NORMAL`, `/sklnk/`, `d3h4vtr7axmx3p`).
- Validates legitimate popup destinations against a curated allowlist (e.g. Mega, Google Drive, YouTube, GitHub, Mediafire), denying ad redirect networks.

---

## 4. Detached AI HUD Cockpit ([desktop/hud.html](file:///c:/Users/Anurag/Desktop/automated%20browser/desktop/hud.html) & [desktop/hud-renderer.js](file:///c:/Users/Anurag/Desktop/automated%20browser/desktop/hud-renderer.js))

For power users and multi-monitor setups, Antigravity provides a detached secondary AI cockpit window:
- Synchronized via Electron IPC with the main window's AI harness.
- Displays a real-time event stream: token counts, model latency, live reasoning traces, Set-of-Marks preview feeds, and sub-agent cards.
- Keeps primary web navigation completely uncluttered on the main display while preserving full observability on the secondary display.
