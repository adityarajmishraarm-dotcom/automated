import React, { useState, useEffect, useRef } from 'react';
import { executeAiBrowserCommand, stripToolCallsFromText } from '../ai_harness_engine.js';
import { getActiveProviderConfig } from '../services/aiProviderService.js';

export default function AiHudSidebar({
    isOpen,
    isDetached = false,
    onDetachHud,
    onDockHud,
    onFocusDetachedHud,
    onCloseHud,
    somEnabled,
    onToggleSom,
    somMode = 'summarized',
    onToggleSomMode,
    axTreeMarkdown,
    onRescanAx,
    grepQuery,
    onSetGrepQuery,
    onExecuteGrep,
    grepMatches = [],
    onTriggerAutofill,
    autofillStatus,
    onLoadDemo,
    isHitlActive,
    onToggleHitl,
    telemetryLogs = [],
    onClearTelemetry,
    shieldsStats = {},
    onChangeShieldsMode,
    onAddCustomRule,
    currentTab,
    onSelectTab,
    activeTab = { id: 1, title: 'New Tab', url: '' },
    tabs = [],
    onOpenTab,
    onCloseTab,
    onExecuteClick,
    onExecuteScroll,
    onNavigate,
    onExtractPageText,
    onToggleBookmark,
    onOpenReaderMode,
    onOpenQrCode,
    onOpenTabSearch,
    onOpenHistory,
    onOpenAiProviderModal,
    onCaptureSnapshot,
    onRemindUser,
    latestSnapshot
}) {
    // 3 Primary Segmented Tabs
    const [activeModuleTab, setActiveModuleTab] = useState('chat'); // 'chat' | 'shields' | 'tools'
    const [activeToolTab, setActiveToolTab] = useState('ax'); // 'ax' | 'grep' | 'autofill' | 'telemetry'

    // SoM & AX Tree
    const [markFilter, setMarkFilter] = useState('');
    const [copiedAx, setCopiedAx] = useState(false);

    // Shields & Custom Rules
    const [customRuleInput, setCustomRuleInput] = useState('');

    // AI Chat & Voice NLP State
    const [chatMessages, setChatMessages] = useState([
        {
            id: 'docked-welcome',
            role: 'assistant',
            text: "👋 Hi! I am your AI Copilot with real-time tab awareness and browser automation.\n\nChat with me, click quick action chips, or speak with 🎙️ Voice NLP!",
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        }
    ]);
    const [chatInput, setChatInput] = useState('');
    const [isVoiceListening, setIsVoiceListening] = useState(false);
    const [voiceSpeechFeedback, setVoiceSpeechFeedback] = useState(false);
    const [isAiThinking, setIsAiThinking] = useState(false);
    const [whisperLang, setWhisperLang] = useState('auto'); // 'auto', 'en', 'hi', 'ko'
    const [isWhisperRecording, setIsWhisperRecording] = useState(false);
    const [isWhisperTranscribing, setIsWhisperTranscribing] = useState(false);
    const [recordingTimer, setRecordingTimer] = useState(0);
    const [isGenerating, setIsGenerating] = useState(false);
    const [activeAiConfig, setActiveAiConfig] = useState(() => getActiveProviderConfig());

    // Second Brain Module State
    const [brainSearchQuery, setBrainSearchQuery] = useState('');
    const [brainSearchResults, setBrainSearchResults] = useState(null);
    const [brainRawSession, setBrainRawSession] = useState(null);
    const [brainStatus, setBrainStatus] = useState(null);
    const [isSearchingBrain, setIsSearchingBrain] = useState(false);
    const [isReflectingBrain, setIsReflectingBrain] = useState(false);
    const [selectedSkill, setSelectedSkill] = useState(null);

    const loadBrainStatus = async () => {
        try {
            const res = await fetch('http://127.0.0.1:4892/api/memory/status').then(r => r.json());
            if (res.success) setBrainStatus(res);
        } catch (_) {}
    };

    useEffect(() => {
        if (activeModuleTab === 'brain') {
            loadBrainStatus();
        }
    }, [activeModuleTab]);

    const handleBrainSearch = async (e) => {
        if (e) e.preventDefault();
        if (!brainSearchQuery.trim()) return;
        setIsSearchingBrain(true);
        try {
            const res = await fetch('http://127.0.0.1:4892/api/memory/search', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ query: brainSearchQuery, limit: 5 })
            }).then(r => r.json());
            setBrainSearchResults(res);
        } catch (err) {
            console.error('[Brain Search Error]', err);
        } finally {
            setIsSearchingBrain(false);
        }
    };

    const handleLoadRawSession = async (sessionId) => {
        try {
            const res = await fetch('http://127.0.0.1:4892/api/memory/raw', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ session_id: sessionId })
            }).then(r => r.json());
            if (res.found) {
                setBrainRawSession(res);
            }
        } catch (err) {
            console.error('[Raw Session Error]', err);
        }
    };

    const handleTriggerReflection = async () => {
        setIsReflectingBrain(true);
        try {
            await fetch('http://127.0.0.1:4892/api/memory/reflect', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ force: true })
            });
            await loadBrainStatus();
        } catch (err) {
            console.error('[Trigger Reflection Error]', err);
        } finally {
            setIsReflectingBrain(false);
        }
    };

    const handleReadSkill = async (skillName) => {
        try {
            const res = await fetch('http://127.0.0.1:4892/api/skills/read', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: skillName })
            }).then(r => r.json());
            if (res.found) setSelectedSkill(res);
        } catch (_) {}
    };

    useEffect(() => {
        const handleProviderChanged = (e) => {
            if (e?.detail?.config) {
                setActiveAiConfig(e.detail.config);
            } else {
                setActiveAiConfig(getActiveProviderConfig());
            }
        };
        window.addEventListener('antigravity-active-provider-changed', handleProviderChanged);
        return () => window.removeEventListener('antigravity-active-provider-changed', handleProviderChanged);
    }, []);

    const recognitionRef = useRef(null);
    const messagesEndRef = useRef(null);
    const messagesContainerRef = useRef(null);
    const userScrolledUpRef = useRef(false);
    const [isScrolledUp, setIsScrolledUp] = useState(false);
    const timerIntervalRef = useRef(null);
    const audioCtxRef = useRef(null);
    const mediaStreamRef = useRef(null);
    const audioProcessorRef = useRef(null);
    const recordingActiveRef = useRef(false);
    const sampleRateRef = useRef(16000);
    const audioChunksRef = useRef([]);
    const abortControllerRef = useRef(null);

    const handleMessagesWheel = (e) => {
        if (e.deltaY < 0) {
            // User actively scrolled UP
            userScrolledUpRef.current = true;
            setIsScrolledUp(true);
        }
    };

    const handleMessagesScroll = (e) => {
        const el = e.currentTarget;
        if (!el) return;
        const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
        if (distanceFromBottom <= 25) {
            userScrolledUpRef.current = false;
            setIsScrolledUp(false);
        } else if (distanceFromBottom > 45) {
            userScrolledUpRef.current = true;
            setIsScrolledUp(true);
        }
    };

    const scrollToBottom = () => {
        userScrolledUpRef.current = false;
        setIsScrolledUp(false);
        if (messagesContainerRef.current) {
            messagesContainerRef.current.scrollTo({
                top: messagesContainerRef.current.scrollHeight,
                behavior: 'smooth'
            });
        }
    };

    const toggleThoughtCollapse = (msgId) => {
        setChatMessages(prev => prev.map(m =>
            m.id === msgId ? { ...m, thoughtCollapsed: !m.thoughtCollapsed } : m
        ));
    };

    const toggleToolCollapse = (msgId, toolId) => {
        setChatMessages(prev => prev.map(m => {
            if (m.id !== msgId) return m;
            const updated = (m.toolEvents || []).map(t =>
                t.id === toolId ? { ...t, collapsed: !t.collapsed } : t
            );
            return { ...m, toolEvents: updated };
        }));
    };

    const handleStopGeneration = () => {
        if (abortControllerRef.current) {
            abortControllerRef.current.abort();
        }
        setIsGenerating(false);
        setIsAiThinking(false);
        setChatMessages(prev => prev.map(m => m.isStreaming ? { ...m, isStreaming: false, isThinking: false } : m));
    };

    // Smart auto-scroll: Keep at bottom only if user hasn't scrolled up to read earlier history
    useEffect(() => {
        if (userScrolledUpRef.current) return;
        if (messagesContainerRef.current) {
            messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
        }
    }, [chatMessages, isAiThinking]);

    // Preload Whisper model on startup in the background
    useEffect(() => {
        try {
            const { ipcRenderer } = require('electron');
            if (ipcRenderer && ipcRenderer.invoke) {
                ipcRenderer.invoke('whisper-preload').catch(() => {});
            }
        } catch (e) {}
    }, []);

    const nlpHandlerRef = useRef(null);

    // Listen for dispatched Copilot queries (from REST gateway or external agent)
    useEffect(() => {
        const handleCustomQuery = (e) => {
            if (e.detail?.query && nlpHandlerRef.current) {
                nlpHandlerRef.current(e.detail.query);
            }
        };
        window.addEventListener('antigravity-copilot-query', handleCustomQuery);
        return () => window.removeEventListener('antigravity-copilot-query', handleCustomQuery);
    }, []);

    // Whisper Audio Recording & Transcription (with C++ OfflineAudioContext 16kHz resampling + multi-sentence VAD)
    const stopWhisperRecordingAndTranscribe = async () => {
        if (!recordingActiveRef.current) return;
        recordingActiveRef.current = false;
        setIsWhisperRecording(false);
        setIsWhisperTranscribing(true);
        if (timerIntervalRef.current) {
            clearInterval(timerIntervalRef.current);
            timerIntervalRef.current = null;
        }

        try {
            if (mediaStreamRef.current) {
                mediaStreamRef.current.getTracks().forEach(t => t.stop());
                mediaStreamRef.current = null;
            }
            if (audioProcessorRef.current) {
                try { audioProcessorRef.current.disconnect(); } catch (e) {}
                audioProcessorRef.current = null;
            }
            const capturedSampleRate = sampleRateRef.current || (audioCtxRef.current && audioCtxRef.current.sampleRate) || 16000;
            if (audioCtxRef.current) {
                try { await audioCtxRef.current.close(); } catch (e) {}
                audioCtxRef.current = null;
            }

            const chunks = audioChunksRef.current || [];
            let totalLen = 0;
            for (const ch of chunks) totalLen += ch.length;

            if (totalLen > Math.floor(capturedSampleRate * 0.12)) {
                const merged = new Float32Array(totalLen);
                let offset = 0;
                for (const ch of chunks) {
                    merged.set(ch, offset);
                    offset += ch.length;
                }

                // Use Chromium's native C++ OfflineAudioContext sinc resampler to convert directly to 16,000 Hz
                let pcm16k = merged;
                let finalSampleRate = capturedSampleRate;
                try {
                    const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
                    if (OfflineCtx && capturedSampleRate !== 16000) {
                        const targetLen = Math.max(1, Math.ceil((totalLen * 16000) / capturedSampleRate));
                        const offlineCtx = new OfflineCtx(1, targetLen, 16000);
                        const audioBuffer = offlineCtx.createBuffer(1, totalLen, capturedSampleRate);
                        audioBuffer.copyToChannel(merged, 0);
                        const bufferSource = offlineCtx.createBufferSource();
                        bufferSource.buffer = audioBuffer;
                        bufferSource.connect(offlineCtx.destination);
                        bufferSource.start(0);
                        const renderedBuffer = await offlineCtx.startRendering();
                        pcm16k = renderedBuffer.getChannelData(0);
                        finalSampleRate = 16000;
                    }
                } catch (resampleErr) {
                    console.warn('[Whisper Docked] Native OfflineAudioContext resample fallback:', resampleErr);
                }

                const { ipcRenderer } = require('electron');
                const res = await ipcRenderer.invoke('whisper-transcribe', {
                    audioData: Array.from(pcm16k),
                    language: whisperLang === 'auto' ? null : whisperLang,
                    sampleRate: finalSampleRate
                });
                if (res && res.success && res.text) {
                    const transcribedText = res.text.trim();
                    setChatInput(transcribedText);
                    handleProcessNlpCommand(transcribedText);
                } else if (res && res.error) {
                    addAiReply(`⚠️ Whisper Notice: ${res.error}`);
                }
            } else {
                addAiReply(`🎙️ Whisper heard too little audio. Speak clearly into the microphone and it will transcribe automatically.`);
            }
        } catch (err) {
            console.error('[Whisper Docked] Transcribe error:', err);
            addAiReply(`⚠️ Whisper transcription error: ${err.message || err}`);
        } finally {
            setIsWhisperTranscribing(false);
            setRecordingTimer(0);
        }
    };

    const toggleWhisperRecording = async () => {
        if (isWhisperRecording || recordingActiveRef.current) {
            await stopWhisperRecordingAndTranscribe();
            return;
        }

        try {
            let stream;
            try {
                // Disable WebRTC call-compression DSP (noiseSuppression/autoGainControl) so consonant plosives (/k/, /s/, /t/) are preserved cleanly for Whisper
                stream = await navigator.mediaDevices.getUserMedia({
                    audio: {
                        channelCount: 1,
                        echoCancellation: false,
                        noiseSuppression: false,
                        autoGainControl: false
                    }
                });
            } catch (constraintErr) {
                stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            }
            mediaStreamRef.current = stream;
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            const ctx = new AudioCtx();
            if (ctx.state === 'suspended') {
                await ctx.resume();
            }
            audioCtxRef.current = ctx;
            sampleRateRef.current = ctx.sampleRate || 16000;

            const source = ctx.createMediaStreamSource(stream);
            const processor = ctx.createScriptProcessor(4096, 1, 1);
            const silentGain = ctx.createGain();
            silentGain.gain.value = 0;

            audioProcessorRef.current = processor;
            audioChunksRef.current = [];
            recordingActiveRef.current = true;

            let speechDetected = false;
            let silenceSamplesAfterSpeech = 0;
            let totalSamplesRecorded = 0;
            const sr = sampleRateRef.current;

            processor.onaudioprocess = (e) => {
                if (!recordingActiveRef.current) return;
                const data = e.inputBuffer.getChannelData(0);
                const copy = new Float32Array(data);
                audioChunksRef.current.push(copy);
                totalSamplesRecorded += copy.length;

                // Compute frame RMS for Voice Activity Detection (ignore first 150ms button click transient)
                if (totalSamplesRecorded > sr * 0.15) {
                    let sumSq = 0;
                    for (let i = 0; i < copy.length; i++) sumSq += copy[i] * copy[i];
                    const rms = Math.sqrt(sumSq / copy.length);

                    if (rms > 0.012) {
                        speechDetected = true;
                        silenceSamplesAfterSpeech = 0;
                    } else if (speechDetected) {
                        silenceSamplesAfterSpeech += copy.length;
                        // Auto-stop after 2.6 seconds of post-speech silence (allows natural pauses between sentences)
                        if (silenceSamplesAfterSpeech >= sr * 2.6) {
                            stopWhisperRecordingAndTranscribe();
                            return;
                        }
                    }
                }

                // Safety auto-stop at 30 seconds max recording length
                if (totalSamplesRecorded >= sr * 30) {
                    stopWhisperRecordingAndTranscribe();
                }
            };

            source.connect(processor);
            processor.connect(silentGain);
            silentGain.connect(ctx.destination);

            setIsWhisperRecording(true);
            setRecordingTimer(0);
            timerIntervalRef.current = setInterval(() => {
                setRecordingTimer(prev => prev + 1);
            }, 1000);
        } catch (err) {
            recordingActiveRef.current = false;
            console.warn('[Whisper Docked] Microphone access error:', err);
            addAiReply(`⚠️ **Microphone Access**: ${err.message || 'Permission denied or device not found'}.\n\n💡 Ensure microphone access is allowed in Windows Settings. You can also click any of the multilingual quick action chips above (e.g. 🇮🇳 सारांश or 🇰🇷 요약) to test local NLP.`);
        }
    };

    // Fallback Web Speech Recognition
    const toggleVoiceRecognitionFallback = () => {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) {
            alert('Speech Recognition is not supported. You can type commands in English, Hindi, or Korean in the chat bar.');
            return;
        }

        if (isVoiceListening) {
            if (recognitionRef.current) {
                try { recognitionRef.current.stop(); } catch (e) {}
            }
            setIsVoiceListening(false);
            return;
        }

        try {
            const recognition = new SpeechRecognition();
            recognitionRef.current = recognition;
            recognition.continuous = false;
            recognition.interimResults = true;
            recognition.lang = whisperLang === 'hi' ? 'hi-IN' : whisperLang === 'ko' ? 'ko-KR' : 'en-US';

            recognition.onstart = () => setIsVoiceListening(true);
            recognition.onresult = (event) => {
                let transcript = '';
                for (let i = event.resultIndex; i < event.results.length; i++) {
                    transcript += event.results[i][0].transcript;
                }
                setChatInput(transcript);
            };
            recognition.onerror = () => setIsVoiceListening(false);
            recognition.onend = () => {
                setIsVoiceListening(false);
                if (chatInput.trim()) {
                    handleProcessNlpCommand(chatInput);
                }
            };
            recognition.start();
        } catch (e) {
            setIsVoiceListening(false);
        }
    };

    // Speech Synthesis Feedback in matching language
    const speakReply = (text, langCode = 'en') => {
        if (!voiceSpeechFeedback || !window.speechSynthesis) return;
        try {
            window.speechSynthesis.cancel();
            const cleanText = text.replace(/[#*`_~[\]()]/g, ' ').substring(0, 180);
            const utterance = new SpeechSynthesisUtterance(cleanText);
            utterance.rate = 1.05;
            if (langCode === 'hi') utterance.lang = 'hi-IN';
            else if (langCode === 'ko') utterance.lang = 'ko-KR';
            else utterance.lang = 'en-US';
            window.speechSynthesis.speak(utterance);
        } catch (e) {}
    };

    const addAiReply = (text) => {
        setIsAiThinking(false);
        const aiMsg = {
            id: 'ai-' + Date.now(),
            role: 'assistant',
            text,
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        };
        setChatMessages(prev => [...prev, aiMsg]);
    };

    // Multilingual Natural Language & Chat Command Processor
    const handleProcessNlpCommand = async (query) => {
        if (!query || !query.trim()) return;
        const q = query.trim();
        const qLower = q.toLowerCase();

        // 1. Add User Message
        const userMsg = {
            id: 'msg-' + Date.now(),
            role: 'user',
            text: q,
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        };
        setChatMessages(prev => [...prev, userMsg]);
        setChatInput('');
        setIsAiThinking(true);

        // Detect language
        const isHindi = /[\u0900-\u097F]/.test(q) || /\b(karo|jao|niche|upar|bharo|chalao|roko|kholo|batao|kripya)\b/i.test(q);
        const isKorean = /[\uAC00-\uD7AF]/.test(q) || /\b(스크롤|요약|재생|정지|열어|닫아|완성)\b/i.test(q);

        // Localized language shortcuts (Hindi / Korean)
        if (isHindi || isKorean) {
            if (q.includes('नीचे') || qLower.includes('niche') || q.includes('아래로') || q.includes('스크롤 다운')) {
                if (onExecuteScroll) onExecuteScroll('down', 500, false);
                const reply = isHindi ? '📜 पेज नीचे 500px स्क्रॉल किया गया।' : '📜 페이지를 아래로 500px 스크롤했습니다.';
                addAiReply(reply);
                speakReply(isHindi ? 'पेज नीचे स्क्रॉल किया गया' : '페이지를 아래로 스크롤했습니다', isHindi ? 'hi' : 'ko');
                setIsAiThinking(false);
                return;
            }
            if (q.includes('ऊपर') || qLower.includes('upar') || q.includes('위로') || q.includes('스크롤 업')) {
                if (onExecuteScroll) onExecuteScroll('up', 500, false);
                const reply = isHindi ? '📜 पेज ऊपर 500px स्क्रॉल किया गया।' : '📜 페이지를 위로 500px 스크롤했습니다.';
                addAiReply(reply);
                speakReply(isHindi ? 'पेज ऊपर स्क्रॉल किया गया' : '페이지를 위로 스크롤했습니다', isHindi ? 'hi' : 'ko');
                setIsAiThinking(false);
                return;
            }
            if (q.includes('सारांश') || q.includes('요약')) {
                const summary = isHindi
                    ? `📑 **पेज सारांश: ${activeTab.title || 'सक्रिय पृष्ठ'}**\n• URL: \`${activeTab.url || 'नया टैब'}\`\n• शील्ड्स: ${shieldsStats.totalBlocked || 0} ब्लॉक`
                    : `📑 **페이지 요약: ${activeTab.title || '현재 페이지'}**\n• URL: \`${activeTab.url || '새 탭'}\`\n• 차단된 광고: ${shieldsStats.totalBlocked || 0}개`;
                addAiReply(summary);
                speakReply(isHindi ? 'पेज का सारांश तैयार है' : '페이지 요약이 완료되었습니다', isHindi ? 'hi' : 'ko');
                setIsAiThinking(false);
                return;
            }
        }

        // Execute unified AI Harness Command Engine with Response Streaming & Live Tool Usage
        userScrolledUpRef.current = false;
        setIsScrolledUp(false);
        const assistantMsgId = 'ai-' + Date.now();
        const startTime = Date.now();
        const abortController = new AbortController();
        abortControllerRef.current = abortController;
        setIsGenerating(true);
        setIsAiThinking(true);

        const placeholderMsg = {
            id: assistantMsgId,
            role: 'assistant',
            text: '',
            reasoning: '',
            isStreaming: true,
            isThinking: false,
            thoughtDuration: 0,
            thoughtCollapsed: false,
            toolEvents: [],
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        };
        setChatMessages(prev => [...prev, placeholderMsg]);

        const onStreamReasoning = (chunk) => {
            setIsAiThinking(false);
            const elapsedSec = ((Date.now() - startTime) / 1000).toFixed(1);
            setChatMessages(prev => prev.map(m => {
                if (m.id !== assistantMsgId) return m;
                return {
                    ...m,
                    reasoning: (m.reasoning || '') + chunk,
                    isThinking: true,
                    thoughtDuration: elapsedSec
                };
            }));
        };

        const onStreamChunk = (chunk) => {
            setIsAiThinking(false);
            const elapsedSec = ((Date.now() - startTime) / 1000).toFixed(1);
            setChatMessages(prev => prev.map(m => {
                if (m.id !== assistantMsgId) return m;
                const shouldCollapse = (m.reasoning && m.isThinking) ? true : m.thoughtCollapsed;
                return {
                    ...m,
                    text: (m.text || '') + chunk,
                    isThinking: false,
                    thoughtCollapsed: shouldCollapse,
                    thoughtDuration: m.thoughtDuration || elapsedSec
                };
            }));
        };

        const onToolEvent = (evt) => {
            setIsAiThinking(false);
            setChatMessages(prev => prev.map(m => {
                if (m.id !== assistantMsgId) return m;
                const currentTools = [...(m.toolEvents || [])];
                const existingIdx = currentTools.findIndex(t => t.id === evt.id);
                if (existingIdx >= 0) {
                    const isFinished = evt.status === 'completed' || evt.status === 'failed';
                    currentTools[existingIdx] = { 
                        ...currentTools[existingIdx], 
                        ...evt,
                        collapsed: isFinished ? true : currentTools[existingIdx].collapsed
                    };
                } else {
                    const isFinished = evt.status === 'completed' || evt.status === 'failed';
                    currentTools.push({ ...evt, collapsed: isFinished });
                }
                return {
                    ...m,
                    toolEvents: currentTools
                };
            }));
        };

        try {
            const reply = await executeAiBrowserCommand(q, {
                tabs,
                activeTabId: activeTab.id,
                activeTab,
                activeConfig: activeAiConfig,
                onOpenTab,
                onCloseTab,
                onSelectTab,
                onNavigate,
                getActiveWebview: () => {
                    const el = document.getElementById(`wv-${activeTab.id}`);
                    if (!el || el.__closing || el.__closed) return null;
                    try {
                        if (typeof el.getWebContentsId === 'function' && !el.getWebContentsId()) return null;
                        return el;
                    } catch (e) { return null; }
                },
                onToggleBookmark,
                onOpenReaderMode,
                onOpenQrCode,
                onOpenTabSearch,
                onOpenHistory,
                onExecuteClick,
                onExecuteScroll,
                onRemindUser,
                onStreamChunk,
                onStreamReasoning,
                onToolEvent,
                signal: abortController.signal
            });

            const totalDuration = ((Date.now() - startTime) / 1000).toFixed(1);
            setChatMessages(prev => prev.map(m => {
                if (m.id !== assistantMsgId) return m;
                const finalText = (reply && reply.trim()) ? stripToolCallsFromText(reply) : stripToolCallsFromText(m.text || '');
                return {
                    ...m,
                    text: finalText,
                    isStreaming: false,
                    isThinking: false,
                    thoughtCollapsed: m.reasoning ? true : m.thoughtCollapsed,
                    thoughtDuration: m.thoughtDuration || totalDuration
                };
            }));

            const spokenText = String(reply || '').replace(/<[^>]*>/g, '').substring(0, 120);
            speakReply(spokenText, 'en');
        } catch (err) {
            setChatMessages(prev => prev.map(m =>
                m.id === assistantMsgId ? { ...m, text: `⚠️ AI Harness execution error: ${err.message}`, isStreaming: false, isThinking: false } : m
            ));
        } finally {
            setIsGenerating(false);
            setIsAiThinking(false);
        }
    };
    nlpHandlerRef.current = handleProcessNlpCommand;

    // Tools AX Tree Helpers
    const getFilteredAxText = () => {
        if (!axTreeMarkdown) return 'Connecting to in-process Chromium core...';
        if (!markFilter.trim()) return axTreeMarkdown;
        const q = markFilter.toLowerCase().trim();
        const lines = axTreeMarkdown.split('\n');
        const matched = lines.filter(l => l.toLowerCase().includes(q));
        return matched.length > 0 ? matched.join('\n') : `No marks matching "${markFilter}" found.`;
    };

    const handleCopyAx = () => {
        const text = getFilteredAxText();
        if (text) {
            navigator.clipboard.writeText(text).then(() => {
                setCopiedAx(true);
                setTimeout(() => setCopiedAx(false), 2000);
            }).catch(() => {});
        }
    };

    if (!isOpen || isDetached) return null;

    return (
        <aside className="ai-hud-sidebar mac-docked-cockpit" id="aiHudSidebar">
            {/* Docked Header (Authentic Mac Style WITHOUT Window Traffic Lights / Min / Max) */}
            <header className="mac-docked-header">
                <div className="mac-cockpit-brand" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <img src="assets/logo.png" alt="Nexora" style={{ width: '16px', height: '16px', objectFit: 'contain' }} />
                    <span className="mac-brand-name">Nexora Copilot</span>
                </div>

                <div className="mac-header-actions">
                    <label className="som-toggle-label" title="Render Set-of-Marks numerical bounding boxes over elements">
                        <input
                            type="checkbox"
                            checked={somEnabled}
                            onChange={(e) => onToggleSom && onToggleSom(e.target.checked)}
                        />
                        <span className="som-toggle-badge">SoM</span>
                    </label>
                    <button
                        className="mac-pill-btn"
                        title={`Active AI Model: ${activeAiConfig?.name || 'AI'} (${activeAiConfig?.model || 'default'}). Click to change.`}
                        onClick={onOpenAiProviderModal}
                        style={{
                            color: '#00e5ff',
                            borderColor: 'rgba(0, 229, 255, 0.4)',
                            background: 'rgba(0, 229, 255, 0.1)',
                            maxWidth: '140px',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px'
                        }}
                    >
                        ⚡ {activeAiConfig?.name ? `${activeAiConfig.name}: ${activeAiConfig.model || ''}` : 'AI Model'}
                    </button>
                    <button
                        className="mac-pill-btn"
                        title="AI Providers & API Keys (OpenAI, LM Studio, Ollama, OpenRouter, OpenCode, Anthropic)"
                        onClick={onOpenAiProviderModal}
                        style={{ color: '#94a3b8', borderColor: 'rgba(255, 255, 255, 0.15)' }}
                    >
                        ⚙️ Keys
                    </button>
                    <button
                        className="mac-pill-btn"
                        title="Detach AI Layer into standalone external window"
                        onClick={onDetachHud}
                    >
                        ⧉ Detach ↗
                    </button>
                    {onCloseHud && (
                        <button
                            className="mac-pill-btn close-x"
                            title="Hide AI Sidebar"
                            onClick={onCloseHud}
                        >
                            ✕
                        </button>
                    )}
                </div>
            </header>

            {/* Minimal Segmented View Switcher */}
            <nav className="mac-cockpit-nav">
                <button
                    className={`mac-nav-tab ${activeModuleTab === 'chat' ? 'active' : ''}`}
                    onClick={() => setActiveModuleTab('chat')}
                >
                    💬 AI Chat & Voice
                </button>
                <button
                    className={`mac-nav-tab ${activeModuleTab === 'brain' ? 'active' : ''}`}
                    onClick={() => setActiveModuleTab('brain')}
                >
                    🧠 Second Brain
                </button>
                <button
                    className={`mac-nav-tab ${activeModuleTab === 'shields' ? 'active' : ''}`}
                    onClick={() => setActiveModuleTab('shields')}
                >
                    🦁 Shields ({shieldsStats.totalBlocked || 0})
                </button>
                <button
                    className={`mac-nav-tab ${activeModuleTab === 'tools' ? 'active' : ''}`}
                    onClick={() => setActiveModuleTab('tools')}
                >
                    🛠️ Core Tools
                </button>
            </nav>

            {/* MAIN CONTENT AREA */}
            <main className="mac-cockpit-body">
                {/* 1. AI CHAT & VOICE NLP VIEW */}
                {activeModuleTab === 'chat' && (
                    <div className="mac-chat-view">
                        {/* Target Context Banner */}
                        <div className="mac-context-bar">
                            <span style={{ fontSize: '13px' }}>🌐</span>
                            <span className="mac-context-title">
                                {activeTab.title || 'New Tab'}
                            </span>
                            <span className="mac-context-badge">
                                🛡️ {shieldsStats.totalBlocked || 0} Blocked
                            </span>
                            <button
                                className={`mac-speech-toggle ${voiceSpeechFeedback ? 'active' : ''}`}
                                title={voiceSpeechFeedback ? "Voice speech feedback ON (Click to mute)" : "Voice speech feedback OFF (Click to speak responses)"}
                                onClick={() => setVoiceSpeechFeedback(!voiceSpeechFeedback)}
                            >
                                {voiceSpeechFeedback ? '🔊 Speaking' : '🔇 Muted'}
                            </button>
                        </div>

                        {/* Chat Messages Stream */}
                        <div
                            className="mac-messages-stream"
                            ref={messagesContainerRef}
                            onScroll={handleMessagesScroll}
                            onWheel={handleMessagesWheel}
                        >
                            {chatMessages.map(msg => (
                                <div key={msg.id} className={`mac-msg-row ${msg.role}`}>
                                    <div className="mac-msg-bubble">
                                        <div className="mac-msg-header">
                                            <span className="mac-msg-author">
                                                {msg.role === 'user' ? 'You' : '✦ Copilot'}
                                            </span>
                                            <span className="mac-msg-time">{msg.time}</span>
                                        </div>

                                        {/* ChatGPT / Claude / Gemini Style Thought Box with Retract Button */}
                                        {msg.role === 'assistant' && msg.reasoning && (
                                            <div className={`chatgpt-thought-container ${msg.isThinking ? 'active-thinking' : ''}`}>
                                                <div className="thought-header" onClick={() => toggleThoughtCollapse(msg.id)}>
                                                    <div className="thought-title-group">
                                                        {msg.isThinking ? (
                                                            <>
                                                                <span className="thought-shimmer-pulse" />
                                                                <span>Thinking... {msg.thoughtDuration ? `(${msg.thoughtDuration}s)` : ''}</span>
                                                            </>
                                                        ) : (
                                                            <>
                                                                <span>💭</span>
                                                                <span>Thought for {msg.thoughtDuration || '2.4'}s</span>
                                                            </>
                                                        )}
                                                    </div>
                                                    <button
                                                        type="button"
                                                        className="thought-retract-btn"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            toggleThoughtCollapse(msg.id);
                                                        }}
                                                        title={msg.thoughtCollapsed ? "Expand reasoning process" : "Collapse / Retract reasoning process"}
                                                    >
                                                        {msg.thoughtCollapsed ? '▶ Expand Thought' : '▼ Collapse Thought'}
                                                    </button>
                                                </div>
                                                {!msg.thoughtCollapsed && (
                                                    <div className="thought-stream-body">
                                                        {msg.reasoning}
                                                        {msg.isThinking && <span className="streaming-caret" />}
                                                    </div>
                                                )}
                                            </div>
                                        )}

                                        {/* Antigravity Interactive Live Tool Usage Cards */}
                                        {msg.role === 'assistant' && msg.toolEvents && msg.toolEvents.length > 0 && (
                                            <div className="antigravity-tools-group">
                                                {msg.toolEvents.map(tool => (
                                                    <div key={tool.id} className={`antigravity-tool-card ${tool.status}`}>
                                                        <div className="tool-card-header" onClick={() => toggleToolCollapse(msg.id, tool.id)}>
                                                            <div className="tool-card-title">
                                                                <span>
                                                                    {tool.tool.includes('download') ? '📥' :
                                                                     tool.tool.includes('tab') ? '🗂️' :
                                                                     tool.tool.includes('search') ? '🔍' :
                                                                     tool.tool.includes('remind') ? '🔔' :
                                                                     tool.tool.includes('click') ? '🖱️' : '⚡'}
                                                                </span>
                                                                <span>Tool:</span>
                                                                <code className="tool-name-code">{tool.tool}</code>
                                                            </div>
                                                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                                                {tool.status === 'running' && (
                                                                    <span className="tool-status-badge running">
                                                                        <span className="tool-card-spinner" /> Running...
                                                                    </span>
                                                                )}
                                                                {tool.status === 'completed' && (
                                                                    <span className="tool-status-badge completed">
                                                                        ✓ Verified {tool.durationMs ? `(${tool.durationMs}ms)` : ''}
                                                                    </span>
                                                                )}
                                                                {tool.status === 'failed' && (
                                                                    <span className="tool-status-badge failed">
                                                                        ✗ Failed
                                                                    </span>
                                                                )}
                                                                <span style={{ fontSize: 10, color: '#94a3b8' }}>
                                                                    {tool.collapsed ? '▶' : '▼'}
                                                                </span>
                                                            </div>
                                                        </div>
                                                        {!tool.collapsed && (
                                                            <div className="tool-card-body">
                                                                {tool.args && Object.keys(tool.args).length > 0 && (
                                                                    <div>
                                                                        <div className="tool-params-label">Parameters</div>
                                                                        <pre className="tool-params-pre">{JSON.stringify(tool.args, null, 2)}</pre>
                                                                    </div>
                                                                )}
                                                                {(tool.observation || tool.result) && (
                                                                    <div className="tool-obs-box">
                                                                        <strong>Live Observation:</strong> {tool.observation || tool.result}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        )}
                                                    </div>
                                                ))}
                                            </div>
                                        )}

                                        {/* Response Message Text with Streaming Caret */}
                                        {(() => {
                                            const displayText = stripToolCallsFromText(msg.text);
                                            if (displayText) {
                                                return (
                                                    <div
                                                        className="mac-msg-text"
                                                        style={{ whiteSpace: 'pre-wrap' }}
                                                        dangerouslySetInnerHTML={{ __html: displayText }}
                                                    />
                                                );
                                            }
                                            if (msg.isStreaming && !msg.isThinking && !msg.reasoning && (!msg.toolEvents || msg.toolEvents.length === 0)) {
                                                return (
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0', color: '#94a3b8' }}>
                                                        <span className="dot-live" style={{ width: 6, height: 6, display: 'inline-block' }} />
                                                        <span style={{ fontSize: '12px' }}>Connecting to AI model...</span>
                                                    </div>
                                                );
                                            }
                                            return null;
                                        })()}
                                        {msg.isStreaming && !msg.isThinking && stripToolCallsFromText(msg.text) && (
                                            <span className="streaming-caret" />
                                        )}
                                    </div>
                                </div>
                            ))}
                            {isAiThinking && !chatMessages.some(m => m.isStreaming) && (
                                <div className="mac-msg-row assistant">
                                    <div className="mac-msg-bubble thinking">
                                        <span className="dot-live" style={{ width: 6, height: 6, display: 'inline-block' }} />
                                        <span style={{ fontSize: '12px', color: '#94a3b8' }}>Copilot is thinking...</span>
                                    </div>
                                </div>
                            )}
                            {isScrolledUp && (
                                <button
                                    type="button"
                                    className="scroll-to-bottom-pill"
                                    onClick={scrollToBottom}
                                    title="Jump down to latest messages"
                                >
                                    ↓ Latest
                                </button>
                            )}
                            <div ref={messagesEndRef} />
                        </div>

                        {/* Active VLM Snapshot Banner */}
                        {latestSnapshot && latestSnapshot.path && (
                            <div style={{
                                margin: '6px 0',
                                padding: '6px 10px',
                                borderRadius: '6px',
                                background: 'rgba(0, 229, 255, 0.08)',
                                border: '1px solid rgba(0, 229, 255, 0.25)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                fontSize: '11px',
                                color: '#e2e8f0'
                            }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', overflow: 'hidden' }}>
                                    <span>📸</span>
                                    <span style={{ fontFamily: 'monospace', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={latestSnapshot.path}>
                                        {latestSnapshot.filename || latestSnapshot.path}
                                    </span>
                                </div>
                                <button
                                    onClick={() => {
                                        if (navigator.clipboard) navigator.clipboard.writeText(latestSnapshot.path);
                                    }}
                                    style={{
                                        background: 'rgba(255, 255, 255, 0.1)',
                                        border: 'none',
                                        color: '#00e5ff',
                                        borderRadius: '4px',
                                        padding: '2px 6px',
                                        fontSize: '10px',
                                        cursor: 'pointer'
                                    }}
                                    title="Copy full local path"
                                >
                                    Copy Path
                                </button>
                            </div>
                        )}

                        {/* Whisper Multilingual Language Bar & Recording State */}
                        <div className="mac-whisper-bar">
                            <div className="mac-lang-chips">
                                <span className="mac-whisper-badge">🧠 Whisper Local ASR</span>
                                <button
                                    className={`mac-lang-chip ${whisperLang === 'auto' ? 'active' : ''}`}
                                    title="Auto-detect English, Hindi, or Korean speech"
                                    onClick={() => setWhisperLang('auto')}
                                >
                                    🌐 Auto
                                </button>
                                <button
                                    className={`mac-lang-chip ${whisperLang === 'en' ? 'active' : ''}`}
                                    title="Transcribe English speech"
                                    onClick={() => setWhisperLang('en')}
                                >
                                    🇺🇸 English
                                </button>
                                <button
                                    className={`mac-lang-chip ${whisperLang === 'hi' ? 'active' : ''}`}
                                    title="Transcribe Hindi speech (हिन्दी)"
                                    onClick={() => setWhisperLang('hi')}
                                >
                                    🇮🇳 हिन्दी
                                </button>
                                <button
                                    className={`mac-lang-chip ${whisperLang === 'ko' ? 'active' : ''}`}
                                    title="Transcribe Korean speech (한국어)"
                                    onClick={() => setWhisperLang('ko')}
                                >
                                    🇰🇷 한국어
                                </button>
                            </div>
                            {isWhisperRecording && (
                                <div className="mac-recording-indicator">
                                    <span className="pulse-red-dot" />
                                    <span>Recording 16kHz PCM ({recordingTimer}s)...</span>
                                </div>
                            )}
                            {isWhisperTranscribing && (
                                <div className="mac-transcribing-indicator">
                                    <span className="pulse-cyan-dot" />
                                    <span>Whisper transcribing speech...</span>
                                </div>
                            )}
                        </div>

                        {/* Voice & NLP Input Bar */}
                        <div className="mac-chat-input-bar">
                            <div className="mac-mic-group">
                                <button
                                    className={`mac-mic-btn ${isWhisperRecording || isVoiceListening ? 'listening' : ''}`}
                                    title={isWhisperRecording ? "Recording 16kHz PCM... (Click to stop and transcribe via Whisper)" : `Record voice with local Whisper (${whisperLang.toUpperCase()})`}
                                    onClick={toggleWhisperRecording}
                                >
                                    {isWhisperRecording ? '🔴' : isWhisperTranscribing ? '⏳' : '🎙️'}
                                </button>
                                <button
                                    className="mac-mic-lang-badge"
                                    title="Click to cycle Whisper language: Auto ➔ English ➔ Hindi ➔ Korean"
                                    onClick={() => {
                                        const langs = ['auto', 'en', 'hi', 'ko'];
                                        const next = langs[(langs.indexOf(whisperLang) + 1) % langs.length];
                                        setWhisperLang(next);
                                    }}
                                >
                                    {whisperLang === 'auto' ? '🌐 Auto' : whisperLang === 'en' ? '🇺🇸 EN' : whisperLang === 'hi' ? '🇮🇳 HI' : '🇰🇷 KO'}
                                </button>
                            </div>
                            <input
                                type="text"
                                className="mac-input-field"
                                placeholder={isWhisperRecording ? `🔴 Recording voice (${recordingTimer}s)... Click mic to transcribe` : isWhisperTranscribing ? "🧠 Whisper local transcription in progress..." : `Ask AI or speak in ${whisperLang === 'hi' ? 'Hindi' : whisperLang === 'ko' ? 'Korean' : 'English'}...`}
                                value={chatInput}
                                onChange={(e) => setChatInput(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') handleProcessNlpCommand(chatInput);
                                }}
                            />
                            {isGenerating ? (
                                <button
                                    type="button"
                                    className="mac-stop-btn"
                                    title="Stop generating (Esc / Click)"
                                    onClick={handleStopGeneration}
                                >
                                    ⏹ Stop
                                </button>
                            ) : (
                                <button
                                    className="mac-send-btn"
                                    title="Send command (Enter)"
                                    onClick={() => handleProcessNlpCommand(chatInput)}
                                >
                                    ➤
                                </button>
                            )}
                        </div>
                    </div>
                )}

                {/* 2. SHIELDS VIEW */}
                {activeModuleTab === 'shields' && (
                    <div className="mac-shields-view">
                        <div className="mac-shields-hero">
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                <span style={{ fontSize: '24px' }}>🦁</span>
                                <div>
                                    <h3 style={{ fontSize: '14px', color: '#fff', margin: 0 }}>Brave Shields Protection</h3>
                                    <span style={{ fontSize: '11px', color: '#94a3b8' }}>EasyList + uBlock Origin • Rust Engine</span>
                                </div>
                            </div>
                            <span style={{ fontSize: '11px', color: '#10b981', fontWeight: 600 }}>● Active</span>
                        </div>

                        {/* 4 Metric Tiles */}
                        <div className="mac-metrics-grid">
                            <div className="mac-metric-card">
                                <span className="metric-val">{shieldsStats.totalBlocked || 0}</span>
                                <span className="metric-lbl">BLOCKED</span>
                            </div>
                            <div className="mac-metric-card">
                                <span className="metric-val">{shieldsStats.trackersBlocked || 0}</span>
                                <span className="metric-lbl">TRACKERS</span>
                            </div>
                            <div className="mac-metric-card">
                                <span className="metric-val">{shieldsStats.savedBytes ? Math.round(shieldsStats.savedBytes / 1024) + ' KB' : '0 KB'}</span>
                                <span className="metric-lbl">SAVED</span>
                            </div>
                            <div className="mac-metric-card">
                                <span className="metric-val">{shieldsStats.savedTimeMs ? (shieldsStats.savedTimeMs / 1000).toFixed(2) + 's' : '0.00s'}</span>
                                <span className="metric-lbl">TIME</span>
                            </div>
                        </div>

                        {/* Custom Rule Input */}
                        <div className="mac-rule-bar">
                            <input
                                type="text"
                                className="mac-rule-input"
                                placeholder="Add ABP rule (e.g. ||ads.example.com^)..."
                                value={customRuleInput}
                                onChange={(e) => setCustomRuleInput(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' && customRuleInput.trim()) {
                                        if (onAddCustomRule) onAddCustomRule(customRuleInput.trim());
                                        setCustomRuleInput('');
                                    }
                                }}
                            />
                            <button
                                className="mac-pill-btn"
                                onClick={() => {
                                    if (customRuleInput.trim()) {
                                        if (onAddCustomRule) onAddCustomRule(customRuleInput.trim());
                                        setCustomRuleInput('');
                                    }
                                }}
                            >
                                + Add
                            </button>
                        </div>

                        {/* Recent Interceptions Stream (No limit, no scrollbar, flexes to bottom) */}
                        <div className="mac-events-container">
                            <span style={{ fontSize: '11px', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase' }}>
                                Recent Zero-Byte Interceptions
                            </span>
                            <div className="mac-events-list">
                                {(!shieldsStats.recentEvents || shieldsStats.recentEvents.length === 0) ? (
                                    <div style={{ padding: '16px', textAlign: 'center', color: '#64748b', fontSize: '12px' }}>
                                        No tracking requests detected yet.
                                    </div>
                                ) : (
                                    shieldsStats.recentEvents.map((ev, i) => (
                                        <div key={i} className="mac-event-item">
                                            <span className="event-tag">BLOCKED</span>
                                            <span className="event-url" title={ev.url}>{ev.url}</span>
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>
                    </div>
                )}

                {/* 3. CORE TOOLS VIEW */}
                {activeModuleTab === 'tools' && (
                    <div className="mac-tools-view">
                        <div className="mac-sub-nav">
                            <button
                                className={`sub-btn ${activeToolTab === 'ax' ? 'active' : ''}`}
                                onClick={() => setActiveToolTab('ax')}
                            >
                                🌲 AX Tree
                            </button>
                            <button
                                className={`sub-btn ${activeToolTab === 'grep' ? 'active' : ''}`}
                                onClick={() => setActiveToolTab('grep')}
                            >
                                🔍 Grep
                            </button>
                            <button
                                className={`sub-btn ${activeToolTab === 'autofill' ? 'active' : ''}`}
                                onClick={() => setActiveToolTab('autofill')}
                            >
                                📝 Autofill
                            </button>
                            <button
                                className={`sub-btn ${activeToolTab === 'telemetry' ? 'active' : ''}`}
                                onClick={() => setActiveToolTab('telemetry')}
                            >
                                🔄 Telemetry
                            </button>
                        </div>

                        {/* AX Tree Sub-Tab */}
                        {activeToolTab === 'ax' && (
                            <div className="mac-tool-panel">
                                <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                                    <input
                                        type="text"
                                        className="mac-rule-input"
                                        placeholder="Filter marks (#1, button, submit)..."
                                        value={markFilter}
                                        onChange={(e) => setMarkFilter(e.target.value)}
                                    />
                                    <button className="mac-pill-btn" onClick={handleCopyAx}>
                                        {copiedAx ? '✓ Copied' : '📋 Copy'}
                                    </button>
                                    <button className="mac-pill-btn" onClick={onRescanAx}>
                                        🔄 Rescan
                                    </button>
                                </div>
                                <pre className="mac-code-box">
                                    {getFilteredAxText()}
                                </pre>
                            </div>
                        )}

                        {/* Grep Sub-Tab */}
                        {activeToolTab === 'grep' && (
                            <div className="mac-tool-panel">
                                <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                                    <input
                                        type="text"
                                        className="mac-rule-input"
                                        placeholder="Search elements by regex or text..."
                                        value={grepQuery}
                                        onChange={(e) => onSetGrepQuery && onSetGrepQuery(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter' && grepQuery && grepQuery.trim()) {
                                                if (onExecuteGrep) onExecuteGrep();
                                            }
                                        }}
                                    />
                                    <button
                                        className="mac-pill-btn"
                                        onClick={() => {
                                            if (grepQuery && grepQuery.trim() && onExecuteGrep) onExecuteGrep();
                                        }}
                                    >
                                        Execute
                                    </button>
                                </div>
                                <div className="mac-code-box">
                                    {grepMatches.length === 0 ? (
                                        <div style={{ color: '#64748b', textAlign: 'center', padding: '16px' }}>
                                            No grep matches found. Type a query above.
                                        </div>
                                    ) : (
                                        grepMatches.map((m, i) => (
                                            <div key={i} style={{ padding: '4px 0', borderBottom: '1px solid rgba(255,255,255,0.05)', fontFamily: 'var(--font-mono)' }}>
                                                {typeof m === 'object' ? JSON.stringify(m) : String(m)}
                                            </div>
                                        ))
                                    )}
                                </div>
                            </div>
                        )}

                        {/* Autofill Sub-Tab */}
                        {activeToolTab === 'autofill' && (
                            <div className="mac-tool-panel">
                                <div style={{ padding: '12px', background: 'rgba(255,255,255,0.03)', borderRadius: 8, marginBottom: 12 }}>
                                    <h4 style={{ color: '#fff', fontSize: '13px', marginBottom: 4 }}>Autofill Engine (`components/autofill`)</h4>
                                    <p style={{ color: '#94a3b8', fontSize: '11px', margin: 0 }}>
                                        Populate checkout and login fields using in-process C++ AutofillProfile heuristics.
                                    </p>
                                </div>
                                <div style={{ display: 'flex', gap: 8 }}>
                                    <button className="mac-pill-btn" onClick={onTriggerAutofill}>
                                        ⚡ Execute Autofill Now
                                    </button>
                                    <button className="mac-pill-btn" onClick={() => onLoadDemo && onLoadDemo('checkout')}>
                                        Load Demo
                                    </button>
                                </div>
                                <div style={{ marginTop: 12, padding: '10px', background: 'rgba(0,0,0,0.3)', borderRadius: 6, fontSize: '11px', color: '#10b981', fontFamily: 'var(--font-mono)' }}>
                                    {autofillStatus || 'Ready for autofill execution.'}
                                </div>
                            </div>
                        )}

                        {/* Telemetry Sub-Tab (No slice limit, hidden scrollbar, expands to bottom) */}
                        {activeToolTab === 'telemetry' && (
                            <div className="mac-tool-panel">
                                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                                    <span style={{ fontSize: '11px', color: '#94a3b8' }}>Live In-Process Event Bus</span>
                                    <button className="mac-pill-btn" onClick={onClearTelemetry}>
                                        Clear Logs
                                    </button>
                                </div>
                                <div className="mac-code-box">
                                    {telemetryLogs.length === 0 ? (
                                        <div style={{ color: '#64748b', textAlign: 'center', padding: '16px' }}>
                                            No events logged yet.
                                        </div>
                                    ) : (
                                        [...telemetryLogs].reverse().map((log, i) => (
                                            <div key={i} style={{ padding: '3px 0', fontSize: '11px', fontFamily: 'var(--font-mono)' }}>
                                                <span style={{ color: '#64748b' }}>[{log.time}] </span>
                                                <span style={{ color: log.type === 'act' ? '#00e5ff' : log.type === 'verify' ? '#10b981' : '#e2e8f0' }}>
                                                    {log.msg}
                                                </span>
                                            </div>
                                        ))
                                    )}
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {/* 4. SECOND BRAIN MODULE VIEW */}
                {activeModuleTab === 'brain' && (
                    <div className="mac-tool-panel" style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
                        {/* Status & Reflection Toolbar */}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(255,255,255,0.03)', padding: '10px 12px', borderRadius: 8 }}>
                            <div>
                                <div style={{ fontSize: '13px', fontWeight: 600, color: '#f8fafc' }}>
                                    🧠 AI Second Brain
                                </div>
                                <div style={{ fontSize: '11px', color: '#94a3b8' }}>
                                    {brainStatus?.skillsCount || 0} Skills • 90-Day Raw Retention • 8 AM Reflection
                                </div>
                            </div>
                            <div style={{ display: 'flex', gap: 6 }}>
                                <button
                                    className="mac-pill-btn"
                                    onClick={handleTriggerReflection}
                                    disabled={isReflectingBrain}
                                    style={{ background: isReflectingBrain ? 'rgba(0,229,255,0.1)' : undefined }}
                                >
                                    {isReflectingBrain ? '⏳ Reflecting...' : '⚡ Reflect Now'}
                                </button>
                                <button className="mac-pill-btn" onClick={loadBrainStatus}>
                                    🔄
                                </button>
                            </div>
                        </div>

                        {/* Interrupted Task Alert Banner */}
                        {brainStatus?.interruptedTask && (
                            <div style={{ background: 'rgba(245, 158, 11, 0.1)', border: '1px solid rgba(245, 158, 11, 0.3)', borderRadius: 8, padding: '10px 12px' }}>
                                <div style={{ fontSize: '12px', fontWeight: 600, color: '#fbbf24', marginBottom: 4 }}>
                                    ⚠️ Checkpoint Detected (Restart Recovery)
                                </div>
                                <div style={{ fontSize: '11px', color: '#fde68a', marginBottom: 8 }}>
                                    Task: "{brainStatus.interruptedTask.task}" ({brainStatus.interruptedTask.checkpoint})
                                </div>
                                <button
                                    className="mac-pill-btn"
                                    style={{ borderColor: '#f59e0b', color: '#fbbf24' }}
                                    onClick={() => {
                                        setChatInput(brainStatus.interruptedTask.task);
                                        setActiveModuleTab('chat');
                                    }}
                                >
                                    ▶️ Resume Task
                                </button>
                            </div>
                        )}

                        {/* Fast SQLite Summary Search Form */}
                        <form onSubmit={handleBrainSearch} style={{ display: 'flex', gap: 6 }}>
                            <input
                                type="text"
                                className="mac-chat-input"
                                style={{ flex: 1, padding: '8px 12px', fontSize: '12px', borderRadius: 6, background: 'rgba(0,0,0,0.3)', color: '#fff', border: '1px solid rgba(255,255,255,0.1)' }}
                                placeholder="Search summaries, passwords, or topics..."
                                value={brainSearchQuery}
                                onChange={(e) => setBrainSearchQuery(e.target.value)}
                            />
                            <button className="mac-pill-btn" type="submit" disabled={isSearchingBrain}>
                                {isSearchingBrain ? 'Searching...' : '🔍 Search'}
                            </button>
                        </form>

                        {/* Search Results Display */}
                        {brainSearchResults && (
                            <div style={{ background: 'rgba(0,0,0,0.25)', borderRadius: 8, padding: '10px', maxHeight: '200px', overflowY: 'auto' }}>
                                <div style={{ fontSize: '11px', color: '#94a3b8', marginBottom: 6, fontWeight: 600 }}>
                                    Search Results for "{brainSearchResults.query}"
                                </div>
                                {brainSearchResults.facts?.length === 0 && brainSearchResults.summaries?.length === 0 && (
                                    <div style={{ fontSize: '11px', color: '#64748b' }}>No memory records matched.</div>
                                )}
                                {brainSearchResults.facts?.map((f, i) => (
                                    <div key={i} style={{ fontSize: '11px', padding: '4px 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                                        <span style={{ color: '#00e5ff' }}>{f.category} </span>
                                        <span style={{ color: '#e2e8f0' }}>{f.snippet}</span>
                                    </div>
                                ))}
                                {brainSearchResults.summaries?.map((s, i) => (
                                    <div key={i} style={{ fontSize: '11px', padding: '6px 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', color: '#a78bfa' }}>
                                            <span>Session {s.session_id} ({s.date})</span>
                                            <button
                                                className="mac-pill-btn"
                                                style={{ fontSize: '9px', padding: '1px 6px' }}
                                                onClick={() => handleLoadRawSession(s.session_id)}
                                            >
                                                📄 Raw Chat
                                            </button>
                                        </div>
                                        <div style={{ color: '#94a3b8', marginTop: 2 }}>{s.summary}</div>
                                    </div>
                                ))}
                            </div>
                        )}

                        {/* Full 90-Day Raw Chat Modal Viewer */}
                        {brainRawSession && (
                            <div style={{ background: 'rgba(15, 23, 42, 0.95)', border: '1px solid rgba(0, 229, 255, 0.3)', borderRadius: 8, padding: '12px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                                    <span style={{ fontSize: '12px', fontWeight: 600, color: '#00e5ff' }}>
                                        📄 Uncompressed Raw Transcript: {brainRawSession.sessionId}
                                    </span>
                                    <button className="mac-pill-btn close-x" onClick={() => setBrainRawSession(null)}>✕</button>
                                </div>
                                <pre style={{ maxHeight: '180px', overflowY: 'auto', fontSize: '10px', color: '#cbd5e1', whiteSpace: 'pre-wrap', background: 'rgba(0,0,0,0.4)', padding: '8px', borderRadius: 6, margin: 0 }}>
                                    {brainRawSession.content}
                                </pre>
                            </div>
                        )}

                        {/* Curated User Preferences (USER.md) */}
                        <div style={{ background: 'rgba(255,255,255,0.02)', borderRadius: 8, padding: '10px 12px', border: '1px solid rgba(255,255,255,0.05)' }}>
                            <div style={{ fontSize: '12px', fontWeight: 600, color: '#38bdf8', marginBottom: 4 }}>
                                📌 User Profile & Preferences (USER.md)
                            </div>
                            <pre style={{ margin: 0, fontSize: '11px', color: '#94a3b8', whiteSpace: 'pre-wrap', maxHeight: '100px', overflowY: 'auto' }}>
                                {brainStatus?.anchors?.user || 'No preferences recorded.'}
                            </pre>
                        </div>

                        {/* Curated Technical Memory (MEMORY.md) */}
                        <div style={{ background: 'rgba(255,255,255,0.02)', borderRadius: 8, padding: '10px 12px', border: '1px solid rgba(255,255,255,0.05)' }}>
                            <div style={{ fontSize: '12px', fontWeight: 600, color: '#4ade80', marginBottom: 4 }}>
                                🧠 Curated Memory & Platform Quirks (MEMORY.md)
                            </div>
                            <pre style={{ margin: 0, fontSize: '11px', color: '#94a3b8', whiteSpace: 'pre-wrap', maxHeight: '100px', overflowY: 'auto' }}>
                                {brainStatus?.anchors?.memory || 'No curated memory entries.'}
                            </pre>
                        </div>

                        {/* Procedural Skills List */}
                        <div style={{ background: 'rgba(255,255,255,0.02)', borderRadius: 8, padding: '10px 12px', border: '1px solid rgba(255,255,255,0.05)' }}>
                            <div style={{ fontSize: '12px', fontWeight: 600, color: '#f43f5e', marginBottom: 6 }}>
                                ⚡ Procedural Skills ({brainStatus?.skills?.length || 0})
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: '140px', overflowY: 'auto' }}>
                                {brainStatus?.skills?.map((sk, i) => (
                                    <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11px', padding: '4px 0', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                                        <div>
                                            <span style={{ color: '#f1f5f9', fontWeight: 500 }}>{sk.name} </span>
                                            <span style={{ color: '#64748b', fontSize: '10px' }}>({sk.source})</span>
                                            <div style={{ color: '#94a3b8', fontSize: '10px' }}>{sk.description}</div>
                                        </div>
                                        <button
                                            className="mac-pill-btn"
                                            style={{ fontSize: '9px', padding: '2px 6px', flexShrink: 0 }}
                                            onClick={() => handleReadSkill(sk.name)}
                                        >
                                            View
                                        </button>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Selected Skill Viewer Modal */}
                        {selectedSkill && (
                            <div style={{ background: 'rgba(15, 23, 42, 0.95)', border: '1px solid rgba(244, 63, 94, 0.3)', borderRadius: 8, padding: '12px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                                    <span style={{ fontSize: '12px', fontWeight: 600, color: '#f43f5e' }}>
                                        ⚡ Procedural Skill: {selectedSkill.name}
                                    </span>
                                    <button className="mac-pill-btn close-x" onClick={() => setSelectedSkill(null)}>✕</button>
                                </div>
                                <pre style={{ maxHeight: '180px', overflowY: 'auto', fontSize: '10px', color: '#cbd5e1', whiteSpace: 'pre-wrap', background: 'rgba(0,0,0,0.4)', padding: '8px', borderRadius: 6, margin: 0 }}>
                                    {selectedSkill.instructions}
                                </pre>
                            </div>
                        )}
                    </div>
                )}
            </main>
        </aside>
    );
}
