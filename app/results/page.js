"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import withSurveyProtection from "@/lib/withSurveyProtection";
import { CheckCircle2, XCircle, Clock, RotateCcw } from "lucide-react";

function ResultsContent() {
    const searchParams = useSearchParams();
    const router = useRouter();
    const [participantId, setParticipantId] = useState(null);
    const [trials, setTrials] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [activeFilter, setActiveFilter] = useState("all");

    // Get participant_id
    useEffect(() => {
        const id = searchParams.get("participant_id") || localStorage.getItem("participant_id");
        if (id) {
            setParticipantId(id);
            localStorage.setItem("participant_id", id);
        } else {
            router.replace("/");
        }
    }, [searchParams, router]);

    // Load trials from Supabase
    useEffect(() => {
        if (!participantId) return;
        const loadTrials = async () => {
            try {
                const { data, error } = await supabase
                    .from("trials")
                    .select(
                        `
                        participant_id,
                        order_idx,
                        choice,
                        correct,
                        confidence,
                        rt_ms,
                        label_shown,
                        stimuli:stimuli ( id, modality, category, ai_true, file_url )
                    `
                    )
                    .eq("participant_id", participantId)
                    .order("order_idx", { ascending: true });

                if (error) throw error;
                setTrials(data || []);
            } catch (err) {
                console.error(err);
                setError(err.message || "Could not load results.");
            } finally {
                setLoading(false);
            }
        };
        loadTrials();
    }, [participantId]);

    // Overall metrics calculation
    const metrics = useMemo(() => {
        if (!trials.length) return null;
        const answered = trials.filter(t => t.choice !== "timeout");
        const total = trials.length;
        const correctCount = answered.filter(t => t.correct === true).length;
        const accuracy = answered.length ? Math.round((correctCount / answered.length) * 100) : 0;

        const meanConf = answered.length
            ? Math.round(
                  answered
                      .map(t => t.confidence ?? 0)
                      .reduce((a, b) => a + b, 0) / answered.length
              )
            : 0;

        const validRts = answered.map(t => t.rt_ms).filter(rt => typeof rt === "number" && rt > 0);
        const avgRtSec = validRts.length
            ? (validRts.reduce((a, b) => a + b, 0) / validRts.length / 1000).toFixed(1)
            : "N/A";

        const aiTrials = answered.filter(t => t.stimuli?.ai_true === true);
        const realTrials = answered.filter(t => t.stimuli?.ai_true === false);

        const aiCorrect = aiTrials.filter(t => t.correct === true).length;
        const realCorrect = realTrials.filter(t => t.correct === true).length;

        const aiAccuracy = aiTrials.length ? Math.round((aiCorrect / aiTrials.length) * 100) : 0;
        const realAccuracy = realTrials.length ? Math.round((realCorrect / realTrials.length) * 100) : 0;

        return {
            total,
            answered: answered.length,
            timeouts: total - answered.length,
            correctCount,
            accuracy,
            meanConf,
            avgRtSec,
            aiAccuracy,
            realAccuracy,
            aiCount: aiTrials.length,
            realCount: realTrials.length,
        };
    }, [trials]);

    // Filtered trials list
    const filteredTrials = useMemo(() => {
        if (activeFilter === "correct") return trials.filter(t => t.correct === true);
        if (activeFilter === "incorrect") return trials.filter(t => t.correct === false);
        if (activeFilter === "timeout") return trials.filter(t => t.choice === "timeout");
        return trials;
    }, [trials, activeFilter]);

    const handleRestart = () => {
        localStorage.removeItem("participant_id");
        router.push("/instructions");
    };

    if (loading) {
        return (
            <main className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100 text-gray-800 p-6">
                <div className="w-10 h-10 rounded-full border-4 border-blue-200 border-t-blue-600 animate-spin" />
                <p className="mt-4 text-gray-700 text-sm font-medium">
                    Loading task summary...
                </p>
            </main>
        );
    }

    if (error || !metrics) {
        return (
            <main className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100 text-gray-800 p-6">
                <div className="max-w-md w-full bg-white shadow-xl rounded-2xl p-8 text-center space-y-4">
                    <h2 className="text-xl font-bold text-gray-900">Results Unavailable</h2>
                    <p className="text-gray-600 text-sm">{error || "No trial responses found for this session."}</p>
                    <button
                        onClick={() => router.push("/")}
                        className="px-6 py-2.5 rounded-full bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm transition"
                    >
                        Return Home
                    </button>
                </div>
            </main>
        );
    }

    return (
        <main className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 text-gray-900 p-6 sm:p-10">
            <div className="max-w-4xl mx-auto space-y-8">
                
                {/* Header */}
                <div className="bg-white shadow-xl rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div>
                        <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900">
                            Task Performance Summary
                        </h1>
                        <p className="text-gray-600 text-sm mt-1">
                            Thank you for completing the 25 media recognition trials.
                        </p>
                    </div>

                    <button
                        onClick={handleRestart}
                        className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm shadow-md transition active:scale-95"
                    >
                        <RotateCcw className="w-4 h-4" /> Restart Task
                    </button>
                </div>

                {/* Main Stats Grid */}
                <div className="grid sm:grid-cols-3 gap-6">
                    <div className="bg-white shadow-xl rounded-2xl p-6 text-center border-t-4 border-blue-600">
                        <p className="text-xs uppercase font-semibold tracking-wider text-gray-500">Overall Accuracy</p>
                        <p className="text-4xl font-extrabold text-blue-600 mt-2">{metrics.accuracy}%</p>
                        <p className="text-xs text-gray-500 mt-1">{metrics.correctCount} of {metrics.answered} correct</p>
                    </div>

                    <div className="bg-white shadow-xl rounded-2xl p-6 text-center border-t-4 border-purple-600">
                        <p className="text-xs uppercase font-semibold tracking-wider text-gray-500">Average Confidence</p>
                        <p className="text-4xl font-extrabold text-purple-600 mt-2">{metrics.meanConf}%</p>
                        <p className="text-xs text-gray-500 mt-1">Self-rated confidence level</p>
                    </div>

                    <div className="bg-white shadow-xl rounded-2xl p-6 text-center border-t-4 border-green-600">
                        <p className="text-xs uppercase font-semibold tracking-wider text-gray-500">Average Response Time</p>
                        <p className="text-4xl font-extrabold text-green-600 mt-2">{metrics.avgRtSec}s</p>
                        <p className="text-xs text-gray-500 mt-1">Seconds per item</p>
                    </div>
                </div>

                {/* Content Comparison */}
                <div className="bg-white shadow-xl rounded-2xl p-6 sm:p-8 space-y-6">
                    <h2 className="text-lg font-bold text-gray-900 border-b border-gray-100 pb-3">
                        Detection Accuracy Breakdown
                    </h2>

                    <div className="grid sm:grid-cols-2 gap-6">
                        <div className="p-5 bg-blue-50 rounded-xl border border-blue-100 space-y-2">
                            <div className="flex justify-between items-center">
                                <span className="font-semibold text-blue-900 text-sm">AI-Generated Content</span>
                                <span className="text-xl font-bold text-blue-700">{metrics.aiAccuracy}%</span>
                            </div>
                            <p className="text-xs text-blue-800">
                                {metrics.aiCount} total items presented in this category.
                            </p>
                        </div>

                        <div className="p-5 bg-green-50 rounded-xl border border-green-100 space-y-2">
                            <div className="flex justify-between items-center">
                                <span className="font-semibold text-green-900 text-sm">Authentic / Real Content</span>
                                <span className="text-xl font-bold text-green-700">{metrics.realAccuracy}%</span>
                            </div>
                            <p className="text-xs text-green-800">
                                {metrics.realCount} total items presented in this category.
                            </p>
                        </div>
                    </div>
                </div>

                {/* Trial-by-Trial Response Table */}
                <div className="bg-white shadow-xl rounded-2xl p-6 sm:p-8 space-y-6">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-gray-100 pb-4">
                        <h2 className="text-lg font-bold text-gray-900">
                            Item Response Log
                        </h2>

                        {/* Filters */}
                        <div className="flex gap-2">
                            {[
                                { id: "all", label: `All (${trials.length})` },
                                { id: "correct", label: "Correct" },
                                { id: "incorrect", label: "Incorrect" },
                                { id: "timeout", label: "Timed Out" },
                            ].map((f) => (
                                <button
                                    key={f.id}
                                    onClick={() => setActiveFilter(f.id)}
                                    className={`px-3 py-1 rounded-full text-xs font-semibold transition ${
                                        activeFilter === f.id
                                            ? "bg-blue-600 text-white"
                                            : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                                    }`}
                                >
                                    {f.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm border-collapse">
                            <thead>
                                <tr className="border-b border-gray-200 text-gray-500 text-xs uppercase tracking-wider">
                                    <th className="py-3 px-4 font-semibold">#</th>
                                    <th className="py-3 px-4 font-semibold">Modality</th>
                                    <th className="py-3 px-4 font-semibold">Content Type</th>
                                    <th className="py-3 px-4 font-semibold">Your Response</th>
                                    <th className="py-3 px-4 font-semibold">Result</th>
                                    <th className="py-3 px-4 font-semibold">Confidence</th>
                                    <th className="py-3 px-4 font-semibold">Time</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100 text-gray-700">
                                {filteredTrials.map((t) => {
                                    const mod = t.stimuli?.modality || "N/A";
                                    const isAi = t.stimuli?.ai_true;
                                    const isTimeout = t.choice === "timeout";
                                    const isCorrect = t.correct === true;
                                    const rtSec = t.rt_ms ? `${(t.rt_ms / 1000).toFixed(1)}s` : "N/A";

                                    return (
                                        <tr key={t.order_idx} className="hover:bg-gray-50 transition">
                                            <td className="py-3 px-4 font-mono text-xs text-gray-400">{t.order_idx}</td>
                                            <td className="py-3 px-4 capitalize font-medium text-gray-900">{mod}</td>
                                            <td className="py-3 px-4">
                                                <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${
                                                    isAi ? "bg-purple-100 text-purple-800" : "bg-green-100 text-green-800"
                                                }`}>
                                                    {isAi ? "AI-Generated" : "Authentic / Real"}
                                                </span>
                                            </td>
                                            <td className="py-3 px-4">
                                                {isTimeout ? (
                                                    <span className="inline-flex items-center gap-1 text-yellow-700 text-xs font-semibold">
                                                        <Clock className="w-3.5 h-3.5" /> Timed Out
                                                    </span>
                                                ) : (
                                                    <span className="uppercase font-semibold text-gray-900 text-xs">
                                                        {t.choice}
                                                    </span>
                                                )}
                                            </td>
                                            <td className="py-3 px-4">
                                                {isCorrect ? (
                                                    <span className="inline-flex items-center gap-1 text-green-700 text-xs font-semibold">
                                                        <CheckCircle2 className="w-4 h-4 text-green-600" /> Correct
                                                    </span>
                                                ) : isTimeout ? (
                                                    <span className="text-gray-400 text-xs">Skipped</span>
                                                ) : (
                                                    <span className="inline-flex items-center gap-1 text-red-600 text-xs font-semibold">
                                                        <XCircle className="w-4 h-4 text-red-500" /> Incorrect
                                                    </span>
                                                )}
                                            </td>
                                            <td className="py-3 px-4 font-mono text-xs text-gray-900">
                                                {typeof t.confidence === "number" ? `${t.confidence}%` : "N/A"}
                                            </td>
                                            <td className="py-3 px-4 font-mono text-xs text-gray-500">
                                                {rtSec}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>

                {/* Footer Restart Button */}
                <div className="text-center pt-4">
                    <button
                        onClick={handleRestart}
                        className="inline-flex items-center gap-2 px-8 py-3.5 rounded-full bg-blue-600 hover:bg-blue-700 text-white font-semibold text-base shadow-md transition active:scale-95"
                    >
                        <RotateCcw className="w-4 h-4" /> Restart Task
                    </button>
                </div>

            </div>
        </main>
    );
}

export default withSurveyProtection(ResultsContent);
