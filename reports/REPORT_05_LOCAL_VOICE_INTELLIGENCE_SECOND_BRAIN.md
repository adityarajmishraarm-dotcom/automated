# REPORT 5: Local Voice Intelligence (`whisper_engine.js`) & Second Brain Integration
**Project:** Antigravity AI-Native Desktop Browser  
**Subsystems:** Local Offline Speech-to-Text (`desktop/whisper_engine.js`) & Second Brain Memory Store  
**Files Audited:** `desktop/whisper_engine.js`, `desktop/main.js`, `desktop/src/ai_harness_engine.js`

---

## 1. On-Device Voice Intelligence Architecture

Unlike browsers relying on cloud-based speech APIs (e.g., Google Web Speech, Whisper Cloud API) that expose microphone audio to third-party endpoints and introduce network latency, Antigravity embeds a 100% local, offline Automatic Speech Recognition (ASR) pipeline directly into the desktop runtime.

```
+-----------------------------------------------------------------------------------+
|                        LOCAL VOICE INTELLIGENCE PIPELINE                          |
+-----------------------------------------------------------------------------------+

     [ Hardware Microphone ]
     • 44.1 kHz / 48 kHz PCM Float32 Stream
                │
                ▼
     [ Renderer Audio Capture ]
     • navigator.mediaDevices.getUserMedia()
     • ScriptProcessorNode / AudioWorklet Buffering
                │
                ▼
     [ IPC / REST Buffer Transfer ] (POST /api/whisper/transcribe)
                │
                ▼
     [ Hann-Windowed Sinc Resampler: resampleTo16kHz ]
     • 6-Tap Hann Windowed Sinc Interpolation
     • Hardware Rate (48kHz) ──► Strict 16.0 kHz ASR Format
     • Preserves High-Frequency Consonants (/k/, /t/, /p/, /s/)
                │
                ▼
     [ ONNX Runtime Local Pipeline: getWhisperPipeline ]
     • Primary Model: onnx-community/whisper-base (fp32 encoder, q4 decoder)
     • Fallback Model: onnx-community/whisper-tiny
     • Storage: Cached locally in desktop/models_cache
     • Device: Native CPU Vectorized Execution
                │
                ▼
     [ Transcription Output & Language Detection ]
     • Supports English, Hindi, Korean, and Auto-Detect
     • Text Output: "Play lofi beats on YouTube"
                │
                ▼
     [ AI Harness Execution Loop: ai_harness_engine.js ]
     • Dispatched as Autonomous User Goal
+-----------------------------------------------------------------------------------+
```

---

## 2. Technical Implementation ([desktop/whisper_engine.js](file:///c:/Users/Anurag/Desktop/automated%20browser/desktop/whisper_engine.js))

### 2.1 Model Management & Local Cache
[desktop/whisper_engine.js](file:///c:/Users/Anurag/Desktop/automated%20browser/desktop/whisper_engine.js#L7-L62) configures `@huggingface/transformers` to maintain an offline model cache in `desktop/models_cache`:
- **Model Architecture:** Uses `onnx-community/whisper-base` configured with an unquantized `fp32` acoustic encoder and a `q4` quantized merged decoder. This configuration balances high phoneme recognition accuracy with low CPU footprint.
- **Resilient Fallback:** If `whisper-base` initialization encounters hardware resource constraints, it automatically falls back to `onnx-community/whisper-tiny`, ensuring voice command functionality remains available across varied hardware configurations.

### 2.2 High-Fidelity Hann-Windowed Sinc Resampler
Most audio capture hardware provides audio sampled at 44.1kHz or 48kHz, whereas Whisper requires a strict 16kHz sample rate. Naive linear interpolation smears high frequencies, confusing short syllables and plosives.

[whisper_engine.js](file:///c:/Users/Anurag/Desktop/automated%20browser/desktop/whisper_engine.js#L68-L100) implements a 6-tap Hann-windowed sinc interpolation filter:
$$\text{Output}(i) = \sum_{k=-3}^{3} \text{Input}(\lfloor i \cdot \text{ratio} \rfloor + k) \cdot \text{sinc}(x \cdot \text{cutoff}) \cdot \text{Hann}(x)$$
This guarantees clean formant preservation, preventing transcription errors when users speak domain-specific URLs or technical commands.

---

## 3. Second Brain Memory Integration

The Second Brain architecture unifies the user's active browsing context, previous tasks, and voice interactions into an integrated, locally persisted cognitive layer:

### 3.1 Cognitive Architecture & Context Continuity
Standard browser workflows suffer from severe context fragmentation:
- A user conducts research across several tabs, opens a separate chat window (ChatGPT / Claude) to summarize ideas, and manually copies links and notes back and forth.
- In Antigravity, the browser **is** the agent and memory runtime.

```mermaid
graph LR
    subgraph Inputs [User Interactions]
        Voice[Whisper Voice Transcripts]
        Visits[Visited Sites & Tab Trees]
        Actions[Agent Tool Execution Logs]
    end

    subgraph Memory_Layer [Second Brain Memory Store]
        Episodic[Episodic Memory: Active Task History]
        Semantic[Semantic Memory: Extracted Page Entities]
        Working[Working Memory: Tab & Download States]
    end

    subgraph Outputs [Continuous Agent Actions]
        Prompt[Context-Enriched Agent Prompts]
        HUD[Second Brain Memory Board on NTP]
        Search[Fuzzy Multi-Session History Retrieval]
    end

    Voice --> Episodic
    Visits --> Semantic
    Actions --> Working
    Episodic --> Prompt
    Semantic --> HUD
    Working --> Search
```

### 3.2 Features of the Second Brain System
1. **Live State Persistence:** Retains active tab states, scroll positions, download progress, and prior tool execution traces across application restarts.
2. **Context-Aware Prompts:** When an agent receives a prompt like *"Resume my flight booking from yesterday"*, the memory layer retrieves previously parsed flight details and open travel tabs, enabling the agent to continue without redundant search queries.
3. **New Tab Page (NTP) Integration:** The Second Brain Memory Board surfaces recent insights, research notes, and pinned context directly on the browser's start page.
