# REPORT 6: AI Harness, Tool Calling Engine & Model Providers (`desktop/src/`)
**Project:** Antigravity AI-Native Desktop Browser  
**Subsystems:** AI Harness Engine (`desktop/src/ai_harness_engine.js`) & Unified AI Provider Service (`desktop/src/services/aiProviderService.js`)  
**Files Audited:** `desktop/src/ai_harness_engine.js`, `desktop/src/services/aiProviderService.js`

---

## 1. Subsystem Architecture

The AI integration layer manages tool calling, model communication, and autonomous execution. It adheres strictly to the Ponytail senior developer philosophy: zero third-party AI SDK bloat (e.g., no langchain, no openai npm package), using native browser `fetch` with Server-Sent Events (SSE) streaming.

```
+-----------------------------------------------------------------------------------+
|                           AI HARNESS & ROUTING MATRIX                             |
+-----------------------------------------------------------------------------------+

                          User Goal / Spoken Command
                                      │
                                      ▼
                      [ ai_harness_engine.js: Autonomous Loop ]
                                      │
                                      ▼
                      [ aiProviderService.js: Multi-Model Router ]
                                      │
         ┌────────────────────────────┼────────────────────────────┐
         ▼                            ▼                            ▼
  [ Local AI OS & Models ]     [ Local LLM Servers ]      [ Cloud Frontier Models ]
  • Devil.co Ornith-1.0-9B     • LM Studio (Port 1234)    • OpenAI (GPT-4o, o3-mini)
    AI OS (Port 4893)          • Ollama (Port 11434)      • Anthropic (Claude 3.7)
                                                          • OpenRouter / OpenCode
         │                            │                            │
         └────────────────────────────┼────────────────────────────┘
                                      │
                                      ▼
                          [ Native Fetch SSE Stream ]
                          • Live Token Streaming
                          • Reasoning Stream (<think> chunks)
                                      │
                                      ▼
                          [ 3-Tier Tool Call Parser ]
                          • Tier 1: Native JSON tool_calls
                          • Tier 2: Fenced ```tool_call blocks
                          • Tier 3: Regex Intent Recovery
                                      │
                                      ▼
                          [ 17 BROWSER_TOOLS Dispatch ]
+-----------------------------------------------------------------------------------+
```

---

## 2. The 7 Supported AI Providers ([desktop/src/services/aiProviderService.js](file:///c:/Users/Anurag/Desktop/automated%20browser/desktop/src/services/aiProviderService.js))

Antigravity supports 7 distinct AI provider configurations configured via [aiProviderService.js](file:///c:/Users/Anurag/Desktop/automated%20browser/desktop/src/services/aiProviderService.js#L18-L97):

1. **Devil.co Ornith-1.0-9B AI OS (`ornith`):**
   - Base URL: `http://127.0.0.1:4893/v1`
   - Primary Models: `ornith-1.0-9b-custom`, `ornith-1.0-9b`
   - Architecture: In-process local AI operating system built for specialized system control and deterministic tool execution.
2. **OpenAI Compatible (`openai`):**
   - Base URL: `https://api.openai.com/v1`
   - Models: `gpt-4o`, `gpt-4o-mini`, `o3-mini`, `chatgpt-4o-latest`
   - Features: Native JSON schema tool calling and reasoning stream extraction.
3. **LM Studio (`lmstudio`):**
   - Base URL: `http://127.0.0.1:1234/v1`
   - Models: `ornith-1.0-9b`, `qwen2.5-coder-7b-instruct`, `llama-3.2-3b-instruct`
   - Features: Local offline execution, automatic tool system prompt fallback.
4. **Ollama (`ollama`):**
   - Base URL: `http://127.0.0.1:11434/v1`
   - Models: `gpt-oss:20b`, `qwen3.5:35b`, `llama3.2-vision`, `llava:latest`
5. **OpenRouter (`openrouter`):**
   - Base URL: `https://openrouter.ai/api/v1`
   - Models: `anthropic/claude-3.5-sonnet`, `openai/gpt-4o`, `google/gemini-2.0-flash-001`, `deepseek/deepseek-chat`
6. **OpenCode & OpenCode Zen (`opencode`, `opencodezen`):**
   - Base URL: `https://api.opencode.ai/v1`, `https://api.opencodezen.com/v1`
   - Models: `opencode-coder-v1`, `opencode-zen-fast`
7. **Anthropic Native (`anthropic`):**
   - Base URL: `https://api.anthropic.com/v1`
   - Models: `claude-3-7-sonnet-latest`, `claude-3-5-sonnet-20241022`, `claude-3-5-haiku-20241022`
   - Features: Native Anthropic tool call schema format (`payload.tools = anthropicTools`).

---

## 3. The 17 Browser Tools (`BROWSER_TOOLS`)

Formally declared in [aiProviderService.js](file:///c:/Users/Anurag/Desktop/automated%20browser/desktop/src/services/aiProviderService.js#L345-L603):

| Tool Identifier | Required Arguments | Optional Arguments | Action Description |
| :--- | :--- | :--- | :--- |
| `open_tab` | None | `url`, `title` | Spawns a new tab and loads optional URL. |
| `close_tab` | None | `index`, `id`, `all` | Closes targeted tab by 1-based index or ID. |
| `switch_tab` | None | `index`, `id` | Focuses tab by 1-based index or ID. |
| `navigate` | `url` | None | Navigates the active tab to a URL or search query. |
| `click_element` | `target` | None | Clicks element by text, selector, or badge `#N`. |
| `type_text` | `text` | `target`, `submit`, `clear` | Fills form fields or search inputs with clear & submit controls. |
| `press_key` | `key` | `modifiers` | Dispatches hardware keyboard events (`Space`, `Enter`, `Escape`). |
| `hover_element` | `target` | None | Hovers over elements to reveal dropdowns or tooltips. |
| `delegate_subtask`| `subagent_id`, `role`, `goal` | `tab_id` | Delegates subtasks to specialized subagents (Max 3 concurrent). |
| `scroll_page` | None | `direction`, `amount` | Smooth proportional or pixel scroll (`down`, `up`, `top`, `bottom`). |
| `download_item` | None | `url`, `target` | Triggers file download from URL or element target. |
| `read_page` | None | None | Extracts AXTree, Set-of-Marks labels, and search inputs. |
| `search_page` | `query` | None | Enters query into page search input and submits. |
| `verify_download`| None | None | Checks download progress and completed files on disk. |
| `remind_user` | `message` | None | Plays an audio chime and displays a priority notification banner. |
| `grep_page` | `query` | `selector` | Lexical search of page text with ±10 lines context window. |
| `verify_media_playback` | None | None | Inspects HTML5 `<video>`/`<audio>` elements to verify playback status. |
| `finish_task` | `message` | `success` | Marks the multi-step goal as complete with a summary. |

---

## 4. The 3-Tier Tool Parsing & Recovery Pipeline

To handle varying response formats from diverse model backends (frontier models, local quantized GGUFs, and reasoning models), [desktop/src/ai_harness_engine.js](file:///c:/Users/Anurag/Desktop/automated%20browser/desktop/src/ai_harness_engine.js#L2794-L2824) implements a 3-tier parsing pipeline:

1. **Tier 1: Native Function Calling Schema:** Parses native `tool_calls` payloads returned by OpenAI, Anthropic, and OpenRouter.
2. **Tier 2: Fenced Codeblock Extraction (`extractStepsFromText`):** If native tool calls are omitted, parses Markdown code fences (````tool_call { "steps": [...] } ```` or ````json { ... } ````).
3. **Tier 3: Anti-Hallucination Regex Intent Recovery:** If a model outputs natural language without JSON markers (e.g. *"I am navigating to https://github.com and clicking on the search input"*), the engine applies semantic regex extractors to recover the intended tool call:
   ```javascript
   if (/navigat(?:ing|e) to (https?:\/\/[^\s<>"')]+)/i.test(replyContent)) {
       stepsToExecute.push({ name: 'navigate', args: { url: match[1] } });
   } else if (/search(?:ing)? for ["']?([^"'\n\r]+)["']?/i.test(replyContent)) {
       stepsToExecute.push({ name: 'search_page', args: { query: match[1] } });
   }
   ```
This multi-tier approach ensures reliable tool execution regardless of the active model's JSON compliance.
