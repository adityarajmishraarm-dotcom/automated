# REPORT 7: Autonomous Closed-Loop Agent Data Flow (`Observe` $\rightarrow$ `Act` $\rightarrow$ `Verify` $\rightarrow$ `Diff`)
**Project:** Antigravity AI-Native Desktop Browser  
**Evaluation Rubric Priority:** 25 Marks (Technical Data Flow Proof)  
**Files Audited:** `desktop/src/ai_harness_engine.js`, `desktop/main.js`, `desktop/guest_preload.js`, `desktop/src/services/aiProviderService.js`

---

## 1. Technical Data Flow Overview

To satisfy the 25-mark technical rubric requirement, this report traces the end-to-end data flow: from the initial user request, through the model's perception and reasoning cycles, to the physical browser action, and finally to verified hardware and DOM validation.

```
========================================================================================================================
                          END-TO-END AUTONOMOUS CLOSED-LOOP DATA FLOW
========================================================================================================================

  1. PERCEPTION / OBSERVATION (Observe)
     ├── Query Active Tabs: GET http://127.0.0.1:4892/api/tabs
     ├── Ingest Active Webview DOM: extractAdaptivePageContext(wv)
     │   ├── Detect Phase: (SEARCH_RESULTS, MEDIA_PLAYER, CHECKOUT_FORM, GENERAL_PAGE)
     │   ├── Extract Search Inputs: [{ name, placeholder, selector }]
     │   ├── Ingest Set-of-Marks: Array of [{ mark: "#1", text, tag, rect }]
     │   └── Extract Download Triggers: [{ text, href, tag }]
     └── Query Background Downloads: GET http://127.0.0.1:4892/api/downloads/verify
                   │
                   ▼
  2. REASONING & PLANNING (Reason)
     ├── Construct Dynamic Turn Prompt (with Alternating History Guarantee)
     ├── Enforce "Single Dynamic Action Rule" (Prevent blind batching)
     ├── Dispatch to Active AI Provider (e.g. Ornith-1.0-9B / GPT-4o / Claude 3.7)
     │   ├── Stream Reasoning Tokens (<think> / onStreamReasoning)
     │   └── Stream Content Chunks (onStreamChunk)
     └── Parse Generated Action via 3-Tier Parser (Native -> Codeblock -> Regex Intent)
                   │
                   ▼
  3. TOOL DISPATCH & EXECUTION (Act)
     ├── Dispatch Tool Call (e.g. click_element, search_page, type_text, press_key)
     ├── Forward via Loopback REST Gateway (127.0.0.1:4892) & Electron IPC
     ├── Execute in Target Webview Frame (guest_preload.js)
     │   ├── Scroll Target into Visible Viewport
     │   ├── Simulate Biomechanical Mouse Trajectory (Kinematics Bezier)
     │   └── Trigger Native Synthetic MouseEvents (pointerdown, mousedown, click)
     └── Subagent Delegation (if delegated): Spawn worker in globalSubAgentManager
                   │
                   ▼
  4. STATE DIFFING & DOM SETTLING (Diff)
     ├── Await Frame Readiness: waitForWebviewReady(wv, timeoutMs=3500)
     ├── Capture Post-Action AXTree & DOM Snapshot
     └── Compute Structural Delta: Before vs After State Change
                   │
                   ▼
  5. GOAL GATE VERIFICATION (Verify)
     ├── Check Goal Type: Media Task? Download Task? Form Task?
     ├── Media Gate (executeWebviewVerifyMedia):
     │   └── Verify: <video>.paused === false && <video>.currentTime > 0
     ├── Download Gate (verify_download):
     │   └── Verify: file.state === 'completed' && fs.existsSync(file.path)
     └── Completion Check:
         ├── If Goal Succeeded ──► finish_task() ──► Deliver Verified Result to User
         └── If Goal Incomplete ──► Feed Last Tool Observation ──► Repeat Turn (Turn <= 20)
========================================================================================================================
```

---

## 2. Step-by-Step Data Flow Analysis

### Phase 1: Ingestion & Perception (`Observe`)
At the start of turn $N$, [ai_harness_engine.js](file:///c:/Users/Anurag/Desktop/automated%20browser/desktop/src/ai_harness_engine.js#L2681-L2757) queries the browser's live state:
1. **Live Tab Registry:** Queries `http://127.0.0.1:4892/api/tabs` to establish the exact number of open tabs, the active tab ID, and tab URLs.
2. **Adaptive Page Context Extraction (`extractAdaptivePageContext`):** Executes in the active `<webview>`, returning:
   - `phase`: Automatically classifies whether the page is a search result page, checkout flow, video player, or article.
   - `searchInputs`: Detects inputs matching query patterns.
   - `actionableElements`: Generates Set-of-Marks bindings (`#1`, `#2`, `#3`) covering the top 35 visible interactive nodes.
   - `downloadTriggers`: Identifies download buttons and countdown timers.
3. **Downloads State:** Checks `/api/downloads/verify` for active network streams.

### Phase 2: Autonomous Planning & Reasoning (`Reason`)
[ai_harness_engine.js](file:///c:/Users/Anurag/Desktop/automated%20browser/desktop/src/ai_harness_engine.js#L2726-L2771) constructs the prompt for turn $N$:
- **Single Dynamic Action Rule:** The system prompt explicitly enforces:
  > *"On each turn, carefully analyze the live page observation and plan exactly ONE dynamic action. Never batch blind multi-step sequences."*
  This prevents hallucinated click chains when a page layout changes mid-task.
- **Alternating History Guarantee:** Formats the message history strictly as alternating `user` and `assistant` turns, preventing API validation errors.
- **Streaming Response:** The AI model processes the prompt and streams tokens back to the client.

### Phase 3: Tool Dispatch & Execution (`Act`)
The 3-tier parser extracts the planned step and dispatches it to the appropriate execution handler:
- **`click_element({ target: "#2" })`**: The engine resolves `#2` to the exact DOM element tagged with mark 2, brings it into the viewport using `scrollIntoView()`, and triggers native pointer events.
- **`search_page({ query: "jazz stream" })`**: Resolves the primary search input on the page, clears existing content, types the query string, and dispatches an `Enter` key event.
- **`delegate_subtask({ subagent_id, role, goal })`**: Registers a dedicated sub-agent in `globalSubAgentManager`, binding it to an isolated tab to perform secondary tasks (e.g., handling a background download) without interrupting the primary agent.

### Phase 4: State Diffing & DOM Settling (`Diff`)
Following action dispatch, the agent waits for DOM changes using `waitForWebviewReady()`:
```javascript
export async function waitForWebviewReady(webview, timeoutMs = 3500) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
        try {
            const isReady = await webview.executeJavaScript(`
                (function() {
                    const ready = document.readyState === 'complete' || document.readyState === 'interactive';
                    const hasBody = !!(document.body && (document.body.children.length > 0 || (document.body.innerText || '').length > 10));
                    return ready && hasBody;
                })()
            `);
            if (isReady) return true;
        } catch (_) {}
        await new Promise(r => setTimeout(r, 200));
    }
    return false;
}
```
This ensures subsequent observations reflect the updated page layout rather than stale intermediate states.

### Phase 5: Goal Verification Gate (`Verify`)
Before accepting a completion claim (`finish_task`), the harness validates physical outcomes:
```javascript
// From desktop/src/ai_harness_engine.js lines 2832-2850
const isMediaGoal = /\b(?:play|listen|song|music|track|video|watch|stream)\b/i.test(raw);
if (isMediaGoal && turn < maxTurns && isFinished) {
    const mediaCheck = await executeWebviewVerifyMedia(wv);
    if (!mediaCheck || !mediaCheck.isPlaying) {
        logTelemetry('warn', `Goal Gate: Premature completion rejected. Media is not actively playing.`);
        // Force agent to continue: Reject finish_task and require target click
        lastToolObservationDetails = `⚠️ [Goal Gate Verification Failed] Your user goal is to play media ("${raw}"), but no HTML5 audio/video is actively playing...`;
        continue;
    }
}
```
Only when the media element is actively playing (`isPlaying === true` and `currentTime > 0`) does the harness conclude the run and notify the user.
