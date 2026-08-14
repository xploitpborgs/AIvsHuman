"use client";

import { useEffect, useState, useCallback } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Image from "next/image";
import { supabase } from "@/lib/supabaseClient";
import withSurveyProtection from "@/lib/withSurveyProtection";

const TARGET_TRIALS = 25;
const LOAD_TIMEOUT_MS = 12000;

function Task() {
    const searchParams = useSearchParams();
    const router = useRouter();
    const [participantId, setParticipantId] = useState(null);

    const [assignments, setAssignments] = useState([]);
    const [currentIndex, setCurrentIndex] = useState(0);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [confidence, setConfidence] = useState(50);
    const [hasAdjustedConfidence, setHasAdjustedConfidence] = useState(false);
    const [timeLeft, setTimeLeft] = useState(null);
    const [pendingTime, setPendingTime] = useState(null);
    const [showLabel, setShowLabel] = useState(false);
    const [trialStartTime, setTrialStartTime] = useState(null);
    const [trialStartedAtIso, setTrialStartedAtIso] = useState(null);
    const [selectedChoice, setSelectedChoice] = useState(null);
    const [darkMode, setDarkMode] = useState(false);
    const [contentReady, setContentReady] = useState(false);
    const [mediaError, setMediaError] = useState("");
    const [answeredCount, setAnsweredCount] = useState(0);

    // Load participant ID
    useEffect(() => {
        if (!participantId && typeof window !== "undefined") {
            const id =
                searchParams.get("participant_id") ||
                new URLSearchParams(window.location.search).get("participant_id");
            if (id) {
                setParticipantId(id);
                localStorage.setItem("participant_id", id);
            } else {
                router.replace("/");
            }
        }
    }, [participantId, searchParams, router]);

    // Fetch total completed trial count
    useEffect(() => {
        if (!participantId) return;
        const fetchAnswered = async () => {
            const { count } = await supabase
                .from("trials")
                .select("id", { count: "exact", head: true })
                .eq("participant_id", participantId);
            setAnsweredCount(count || 0);
        };
        fetchAnswered();
    }, [participantId]);
    // Fetch assignments and stimuli safely
    useEffect(() => {
        if (!participantId) return;

        const fetchAssignments = async () => {
            try {
                const { data, error } = await supabase
                    .from("assignments")
                    .select(`
                        id,
                        participant_id,
                        stimulus_id,
                        order_idx,
                        show_label,
                        attention_check,
                        task_progress,
                        stimuli:stimuli ( id, modality, file_url, ai_true, category )
                    `)
                    .eq("participant_id", participantId)
                    .order("order_idx", { ascending: true });

                if (error) throw error;

                if (!data || data.length === 0) {
                    setError("No tasks assigned.");
                    setLoading(false);
                    return;
                }

                // Restore task progress (prefer participant-specific local key)
                const progressKey = `currentIndex_${participantId}`;
                let restoredIndex = 0;
                const maxProgress = data.reduce((max, a) => {
                    return a.task_progress !== null && a.task_progress > max
                        ? a.task_progress
                        : max;
                }, 0);

                if (maxProgress > 0 && maxProgress < data.length) {
                    restoredIndex = maxProgress;
                } else {
                    const savedIndex = localStorage.getItem(progressKey);
                    if (savedIndex) restoredIndex = parseInt(savedIndex, 10);
                }

                setCurrentIndex(restoredIndex);
                setAssignments(data);
                setLoading(false);
            } catch (err) {
                console.error("Error fetching assignments:", err);
                setError("Could not load assignments.");
                setLoading(false);
            }
        };

        fetchAssignments();
    }, [participantId]);

    // Persist currentIndex in localStorage
    useEffect(() => {
        if (!participantId) return;
        const progressKey = `currentIndex_${participantId}`;
        localStorage.setItem(progressKey, currentIndex.toString());
    }, [currentIndex, participantId]);

    const [mediaRetryKey, setMediaRetryKey] = useState(0);

    // Setup trial
    useEffect(() => {
        if (!assignments.length || currentIndex >= assignments.length) return;

        const isTimed = assignments[currentIndex]?.stimuli?.category === "urgency";
        setPendingTime(isTimed ? 20 : null); // only urgency stimuli are timed
        setTimeLeft(null);
        // use assignment's planned label flag so it persists and can be saved
        setShowLabel(assignments[currentIndex]?.show_label ?? false);
        setTrialStartTime(null);
        setTrialStartedAtIso(null);
        setSelectedChoice(null);
        setHasAdjustedConfidence(false);
        setConfidence(50);
        setContentReady(false);
        setMediaError("");
        setError("");
        setMediaRetryKey(0);
    }, [assignments, currentIndex]);

    const retryMediaLoad = useCallback(() => {
        setContentReady(false);
        setMediaError("");
        setMediaRetryKey(prev => prev + 1);
    }, []);

    const getMediaUrl = useCallback((url) => {
        if (!url) return "";
        if (mediaRetryKey === 0) return url;
        const sep = url.includes("?") ? "&" : "?";
        return `${url}${sep}retry=${mediaRetryKey}&t=${Date.now()}`;
    }, [mediaRetryKey]);

    // Media load watchdog: auto-retry loading if delayed
    useEffect(() => {
        if (!assignments.length || currentIndex >= assignments.length) return;
        if (contentReady) return;

        const timer = setTimeout(() => {
            if (!contentReady) {
                if (mediaRetryKey < 2) {
                    retryMediaLoad();
                } else {
                    handleMediaError(assignments[currentIndex]?.stimuli?.modality || "media");
                }
            }
        }, LOAD_TIMEOUT_MS);

        return () => clearTimeout(timer);
    }, [assignments, currentIndex, contentReady, mediaRetryKey, retryMediaLoad]);

    // Start timer once content is ready
    useEffect(() => {
        if (!contentReady) return;
        if (pendingTime !== null) setTimeLeft(pendingTime);
    }, [contentReady, pendingTime]);

    // Handle answer
    const handleAnswer = useCallback(
        async (choice, confidenceValue) => {
            if (!participantId || saving) return;
            const current = assignments[currentIndex];
            if (!current) return;
            const isTimed = current.stimuli?.category === "urgency";

            setSaving(true);

            let correct = null;
            if (choice !== "timeout") {
                correct =
                    (choice === "ai" && current.stimuli.ai_true) ||
                    (choice === "real" && !current.stimuli.ai_true);
            }

            try {
                // Save trial idempotently (prevents duplicate rows on retry/reload)
                const { error: tError } = await supabase
                    .from("trials")
                    .upsert(
                        [
                            {
                                participant_id: participantId,
                                stimulus_id: current.stimulus_id,
                                order_idx: currentIndex + 1,
                                choice,
                                confidence: choice === "timeout" ? 0 : confidenceValue,
                                correct: choice === "timeout" ? null : correct,
                                rt_ms: trialStartTime
                                    ? Math.round(performance.now() - trialStartTime)
                                    : null,
                                label_shown: showLabel,
                                timer_s: isTimed ? 20 : null,
                                started_at: trialStartedAtIso,
                                ended_at: new Date().toISOString(),
                                reason: choice === "timeout" ? "timeout" : null,
                                flags: { timeout: choice === "timeout" },
                            },
                        ],
                        { onConflict: "participant_id,order_idx" }
                    );

                if (tError) throw tError;

                // Update task_progress in assignments table
                await supabase
                    .from("assignments")
                    .update({ task_progress: currentIndex + 1 })
                    .eq("participant_id", participantId)
                    .eq("id", current.id);

                const answeredNext = answeredCount + 1;
                setAnsweredCount(answeredNext);

                if (answeredNext >= TARGET_TRIALS) {
                    localStorage.removeItem(`currentIndex_${participantId}`);
                    router.push(`/results?participant_id=${participantId}`);
                } else if (currentIndex + 1 >= assignments.length) {
                    setCurrentIndex(0);
                } else {
                    setCurrentIndex(prev => prev + 1);
                }
            } catch (err) {
                // Surface useful error info
                const detail =
                    err?.message ||
                    err?.hint ||
                    err?.details ||
                    (typeof err === "object" ? JSON.stringify(err) : String(err));
                console.error("Error saving trial:", err);
                setError(`Could not save your response. ${detail}`);
            } finally {
                setSaving(false);
            }
        },
        [
            participantId,
            assignments,
            currentIndex,
            trialStartTime,
            trialStartedAtIso,
            showLabel,
            timeLeft,
            saving,
            router,
        ]
    );

    // Timer
    useEffect(() => {
        if (timeLeft === null) return;
        if (timeLeft <= 0) {
            handleAnswer("timeout", confidence);
            return;
        }
        const timer = setTimeout(() => setTimeLeft(prev => prev - 1), 1000);
        return () => clearTimeout(timer);
    }, [timeLeft, confidence, handleAnswer]);

    const onSelectChoice = choice => setSelectedChoice(choice);
    const onSliderChange = val => {
        setConfidence(val);
        setHasAdjustedConfidence(true);
    };
    const handleMediaReady = useCallback(() => {
        if (contentReady) return;
        const start = performance.now();
        const startIso = new Date().toISOString();
        setTrialStartTime(start);
        setTrialStartedAtIso(startIso);
        setContentReady(true);
        setMediaError("");
    }, [contentReady]);

    const handleMediaError = modality => {
        setMediaError(`The ${modality} failed to load. You can reload the page or skip this stimulus.`);
        setContentReady(false);
        setPendingTime(null);
        setTimeLeft(null);
    };

    const onSubmit = () => {
        if (contentReady && selectedChoice && hasAdjustedConfidence) handleAnswer(selectedChoice, confidence);
    };

    if (loading) return <p className="text-center mt-10">Loading tasks...</p>;
    if (error)
        return (
            <div className="text-center mt-10 space-y-3">
                <p className="text-red-600 font-semibold">{error}</p>
                <p className="text-sm text-slate-600">
                    If the trial failed to load, please reload the page and try again.
                </p>
            </div>
        );
    if (!assignments.length) return <p className="text-center mt-10">No tasks assigned.</p>;

    const current = assignments[currentIndex];
    const progressBase = Math.min(Math.max(answeredCount, currentIndex + 1), TARGET_TRIALS);
    const progressPct = Math.round((progressBase / TARGET_TRIALS) * 100);

    return (
        <main className={`min-h-screen px-4 py-8 flex items-center justify-center ${
            darkMode
                ? "bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 text-slate-100"
                : "bg-gradient-to-br from-slate-50 via-sky-50 to-blue-100 text-slate-900"
        }`}>
            <div className="w-full max-w-5xl space-y-4">
                {/* Title + theme toggle */}
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mt-2">
                    <div className={`${darkMode ? "text-white" : "text-slate-900"} text-center md:text-left`}>
                        <h1 className="text-3xl md:text-4xl font-extrabold">AI Recognition Study</h1>
                        <p className={`text-base md:text-lg mt-1 ${darkMode ? "text-slate-100" : "text-slate-700"}`}>
                            Decide if each stimulus is AI or Real, then rate your confidence.
                        </p>
                        <p className={`text-base mt-2 font-semibold ${darkMode ? "text-amber-100" : "text-amber-800"}`}>
                            If the trial fails to load, please reload the page and try again.
                        </p>
                    </div>
                    <label className="flex items-center gap-2 text-sm self-center md:self-end">
                        <span className={darkMode ? "text-slate-200" : "text-slate-700"}>Light</span>
                        <button
                            onClick={() => setDarkMode(!darkMode)}
                            className={`relative inline-flex h-6 w-11 items-center rounded-full transition ${darkMode ? "bg-slate-600" : "bg-slate-300"}`}
                            aria-label="Toggle dark mode"
                        >
                            <span
                                className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${darkMode ? "translate-x-5" : "translate-x-1"}`}
                            />
                        </button>
                        <span className={darkMode ? "text-slate-200" : "text-slate-700"}>Dark</span>
                    </label>
                </div>

                {/* Top bar */}
                <div className={`flex items-center justify-between text-sm ${darkMode ? "text-slate-200" : "text-slate-600"}`}>
                    <div className={`text-xs px-3 py-1 rounded-full border ${darkMode ? "bg-slate-800 border-slate-600 text-slate-100" : "bg-slate-100 border-slate-200 text-slate-700"}`}>
                        Trial {currentIndex + 1} / {assignments.length}
                    </div>
                    {timeLeft !== null && (
                        <div
                            className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold shadow-sm border ${
                                darkMode
                                    ? "bg-rose-800/80 text-rose-50 border-rose-300/50"
                                    : "bg-rose-50 text-rose-800 border-rose-200"
                            }`}
                        >
                            <span>⏱ Timed trial</span>
                            <span className="text-sm">{timeLeft}s left</span>
                        </div>
                    )}
                </div>

                {/* Glass layout */}
                <div className="grid lg:grid-cols-5 gap-4">
                    {/* Stimulus panel */}
                    <div className={`lg:col-span-3 rounded-2xl shadow-2xl p-5 flex flex-col gap-4 ${
                        darkMode
                            ? "bg-slate-900 text-slate-100 border border-slate-700"
                            : "bg-slate-200 text-slate-900 border border-slate-300"
                    }`}>
                        {/* Progress */}
                        <div>
                            <div className={`flex justify-between text-[11px] font-semibold mb-1 ${darkMode ? "text-slate-700" : "text-slate-800"}`}>
                                <span>Progress</span>
                                <span>{progressPct}%</span>
                            </div>
                            <div className={`relative h-2 rounded-full overflow-hidden ${darkMode ? "bg-slate-200" : "bg-slate-400"}`}>
                                <div
                                    className="absolute inset-0 rounded-full bg-gradient-to-r from-emerald-500 via-blue-500 to-indigo-500 transition-all duration-300"
                                    style={{ width: `${progressPct}%` }}
                                />
                            </div>
                        </div>

                        {showLabel && (
                            <div className={`flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-semibold ${darkMode ? "text-amber-100 bg-amber-600/30 border border-amber-400/60" : "text-amber-100 bg-amber-700/80 border border-amber-500/60"}`}>
                                <span>⚠️ Warning:</span>
                                <span>This content may be AI-generated</span>
                            </div>
                        )}

                        <div className={`rounded-xl overflow-hidden shadow-inner flex justify-center items-center min-h-[260px] p-2 relative ${
                            darkMode ? "bg-white border border-slate-200" : "bg-slate-500 border border-slate-600"
                        }`}>
                            {!contentReady && !mediaError && (
                                <div className={`absolute inset-0 flex flex-col items-center justify-center gap-2 ${darkMode ? "bg-black/40" : "bg-black/30"}`}>
                                    <div className={`h-12 w-12 rounded-full border-4 ${darkMode ? "border-white/20 border-t-white" : "border-white/30 border-t-white"} animate-spin`}></div>
                                    <p className="text-white text-xs font-semibold">Loading media...</p>
                                </div>
                            )}

                            {mediaError && (
                                <div className="z-20 flex flex-col items-center justify-center p-6 text-center gap-3 bg-white/90 rounded-xl shadow-lg border border-rose-200 text-slate-800">
                                    <p className="text-xs font-semibold text-rose-700">{mediaError}</p>
                                    <button
                                        type="button"
                                        onClick={retryMediaLoad}
                                        className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-full text-xs font-bold shadow-md transition-all active:scale-95"
                                    >
                                        🔄 Reload Media
                                    </button>
                                </div>
                            )}

                            {current.stimuli?.modality === "image" && (
                                <Image
                                    key={`${current.stimulus_id || currentIndex}_${mediaRetryKey}`}
                                    src={getMediaUrl(current.stimuli.file_url)}
                                    alt="Stimulus"
                                    width={720}
                                    height={480}
                                    className="object-contain max-h-[420px] w-full rounded-lg"
                                    unoptimized
                                    onLoad={handleMediaReady}
                                    onError={() => {
                                        handleMediaError("image");
                                    }}
                                />
                            )}

                            {current.stimuli?.modality === "video" && (
                                <video
                                    key={`${current.stimulus_id || currentIndex}_${mediaRetryKey}`}
                                    controls
                                    preload="metadata"
                                    className={`w-full max-h-[420px] rounded-lg border ${darkMode ? "border-white/10 bg-black" : "border-slate-300 bg-black"}`}
                                    onLoadedData={handleMediaReady}
                                    onError={() => {
                                        handleMediaError("video");
                                    }}
                                >
                                    <source src={getMediaUrl(current.stimuli.file_url)} type="video/mp4" />
                                </video>
                            )}

                            {current.stimuli?.modality === "audio" && (
                                <div className="w-full max-w-xl">
                                    <audio
                                        key={`${current.stimulus_id || currentIndex}_${mediaRetryKey}`}
                                        controls
                                        preload="metadata"
                                        className="w-full"
                                        onLoadedData={handleMediaReady}
                                        onError={() => {
                                            handleMediaError("audio");
                                        }}
                                    >
                                        <source src={getMediaUrl(current.stimuli.file_url)} type="audio/mpeg" />
                                    </audio>
                                </div>
                            )}
                        </div>

                        {timeLeft !== null && (
                            <div className="text-right text-xs font-semibold text-rose-600">
                                Time left: <span className="text-rose-700">{timeLeft}s</span>
                            </div>
                        )}

                        {mediaError && (
                            <div className="mt-2 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
                                {mediaError}
                            </div>
                        )}
                    </div>

                    {/* Controls panel */}
                    <div className={`lg:col-span-2 rounded-2xl shadow-2xl p-6 flex flex-col gap-5 ${
                        darkMode
                            ? "bg-slate-900 text-slate-100 border border-slate-700"
                            : "bg-slate-200 text-slate-900 border border-slate-300"
                    }`}>
                        <h2 className="text-2xl font-extrabold text-center tracking-tight">
                            Your Judgement
                        </h2>
                        <p className="text-center text-sm text-slate-600">
                            Choose clearly, then set how confident you feel.
                        </p>

                        <div className="grid grid-cols-2 gap-3">
                            <button
                                onClick={() => onSelectChoice("ai")}
                                disabled={saving || !contentReady}
                                className={`py-4 rounded-2xl text-lg font-semibold border transition shadow-md ${
                                    selectedChoice === "ai"
                                        ? "bg-rose-600 text-white border-rose-700 shadow-[0_12px_35px_rgba(244,63,94,0.45)] scale-[1.02]"
                                        : "bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100"
                                } ${(saving || !contentReady) ? "opacity-60" : ""}`}
                            >
                                AI
                            </button>
                            <button
                                onClick={() => onSelectChoice("real")}
                                disabled={saving || !contentReady}
                                className={`py-4 rounded-2xl text-lg font-semibold border transition shadow-md ${
                                    selectedChoice === "real"
                                        ? "bg-emerald-600 text-white border-emerald-700 shadow-[0_12px_35px_rgba(16,185,129,0.45)] scale-[1.02]"
                                        : "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100"
                                } ${(saving || !contentReady) ? "opacity-60" : ""}`}
                            >
                                Real
                            </button>
                        </div>

                        {selectedChoice && (
                            <div className="flex items-center justify-center gap-2 text-sm font-semibold text-slate-700">
                                <span className="text-slate-500">Selected:</span>
                                <span className={`px-3 py-1 rounded-full ${selectedChoice === "ai" ? "bg-rose-100 text-rose-700" : "bg-emerald-100 text-emerald-700"}`}>
                                    {selectedChoice === "ai" ? "AI" : "Real"}
                                </span>
                            </div>
                        )}

                        <div className="rounded-2xl border border-slate-200 bg-white/80 p-4 shadow-inner">
                            <div className="flex justify-between text-xs text-slate-500 mb-2">
                                <span>Confidence</span>
                                <span className="font-semibold text-slate-700">{confidence}%</span>
                            </div>
                            <input
                                type="range"
                                min="0"
                                max="100"
                                value={confidence}
                                onChange={e => onSliderChange(parseInt(e.target.value))}
                                disabled={!selectedChoice || saving || !contentReady}
                                className={`w-full h-3 cursor-pointer accent-indigo-600 rounded-lg bg-gradient-to-r from-rose-200 via-indigo-200 to-emerald-200 ${
                                    (!selectedChoice || !contentReady) ? "opacity-50" : ""
                                }`}
                            />
                            <div className="flex justify-between text-[11px] text-slate-500 mt-1">
                                <span>0%</span>
                                <span>50%</span>
                                <span>100%</span>
                            </div>
                            {!selectedChoice && (
                                <p className="text-[12px] text-amber-700 mt-2 font-medium">
                                    Choose AI or Real to enable the confidence slider.
                                </p>
                            )}
                        </div>

                        <button
                            onClick={onSubmit}
                            disabled={saving || !selectedChoice || !hasAdjustedConfidence || !contentReady}
                            className={`w-full py-3 rounded-xl font-semibold text-white transition ${
                                saving || !selectedChoice || !hasAdjustedConfidence || !contentReady
                                    ? "bg-slate-300 cursor-not-allowed"
                                    : "bg-indigo-600 hover:bg-indigo-700 shadow-lg"
                            }`}
                        >
                            {saving ? "Saving..." : "Submit response"}
                        </button>

                        {mediaError && (
                            <button
                                onClick={() => handleAnswer("timeout", 0)}
                                disabled={saving}
                                className="w-full py-2 rounded-md text-sm font-semibold border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                            >
                                Skip this stimulus
                            </button>
                        )}

                        {error && (
                            <div className="text-center text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg p-3">
                                {error}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </main>
    );
}

export default withSurveyProtection(Task);
