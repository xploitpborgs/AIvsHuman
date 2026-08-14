"use client";

import { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import withSurveyProtection from "@/lib/withSurveyProtection";

function PostTask() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const [participantId, setParticipantId] = useState(null);

    const [strategy, setStrategy] = useState("");
    const [customStrategy, setCustomStrategy] = useState("");
    const [hardestModality, setHardestModality] = useState("");
    const [trustChange, setTrustChange] = useState("");
    const [perceivedAi, setPerceivedAi] = useState(50);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [initializing, setInitializing] = useState(true);

    // Redirect directly to results
    useEffect(() => {
        const id = searchParams.get("participant_id") || localStorage.getItem("participant_id");
        router.replace(`/results${id ? `?participant_id=${id}` : ""}`);
    }, [searchParams, router]);

    // Load saved responses
    useEffect(() => {
        if (!participantId) return;

        const loadData = async () => {
            try {
                const { data, error } = await supabase
                    .from("post_task_responses")
                    .select("*")
                    .eq("participant_id", participantId)
                    .single();

                if (error && error.code !== "PGRST116") throw error;

                if (data) {
                    setStrategy(data.strategy || "");
                    setCustomStrategy(data.strategy_other || "");
                    setHardestModality(data.hardest_modality || "");
                    setTrustChange(data.trust_change || "");
                    setPerceivedAi(data.perceived_ai ?? 50);
                }
            } catch (err) {
                console.error("Error loading PostTask data:", err);
            } finally {
                setInitializing(false);
            }
        };

        loadData();
    }, [participantId]);

    // Batched auto-save
    useEffect(() => {
        if (!participantId || initializing) return;

        const debounce = setTimeout(async () => {
            const finalStrategy = strategy === "other" ? customStrategy : strategy;

            try {
                const { data: existing } = await supabase
                    .from("post_task_responses")
                    .select("id")
                    .eq("participant_id", participantId)
                    .maybeSingle();

                if (existing) {
                    await supabase
                        .from("post_task_responses")
                        .update({
                            strategy: finalStrategy,
                            strategy_other: customStrategy,
                            hardest_modality: hardestModality,
                            trust_change: trustChange,
                            perceived_ai: perceivedAi,
                        })
                        .eq("participant_id", participantId);
                } else {
                    await supabase.from("post_task_responses").insert([
                        {
                            participant_id: participantId,
                            strategy: finalStrategy,
                            strategy_other: customStrategy,
                            hardest_modality: hardestModality,
                            trust_change: trustChange,
                            perceived_ai: perceivedAi,
                        },
                    ]);
                }
            } catch (err) {
                console.error("Auto-save failed:", err);
            }
        }, 1000); // 1 second debounce

        return () => clearTimeout(debounce);
    }, [participantId, strategy, customStrategy, hardestModality, trustChange, perceivedAi, initializing]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError("");

        if (!participantId) {
            setError("Participant ID missing.");
            return;
        }

        const finalStrategy = strategy === "other" ? customStrategy : strategy;

        if (!finalStrategy || !hardestModality || !trustChange || perceivedAi === null) {
            setError("Please fill in all fields.");
            return;
        }

        setLoading(true);
        try {
            const { data: existing } = await supabase
                .from("post_task_responses")
                .select("id")
                .eq("participant_id", participantId)
                .maybeSingle();

            if (existing) {
                await supabase
                    .from("post_task_responses")
                    .update({
                        strategy: finalStrategy,
                        strategy_other: customStrategy,
                        hardest_modality: hardestModality,
                        trust_change: trustChange,
                        perceived_ai: perceivedAi,
                    })
                    .eq("participant_id", participantId);
            } else {
                await supabase.from("post_task_responses").insert([
                    {
                        participant_id: participantId,
                        strategy: finalStrategy,
                        strategy_other: customStrategy,
                        hardest_modality: hardestModality,
                        trust_change: trustChange,
                        perceived_ai: perceivedAi,
                    },
                ]);
            }

            // Mark participant as completed in DB and locally
            await supabase
                .from("participants")
                .update({ completed: true })
                .eq("id", participantId);
            if (typeof window !== "undefined") {
                localStorage.setItem("survey_completed", "true");
            }

            router.push(`/thankyou?participant_id=${participantId}`);
        } catch (err) {
            console.error("Error saving post-task response:", err);
            setError("Something went wrong. Please try again.");
        } finally {
            setLoading(false);
        }
    };

    if (initializing)
        return <p className="text-center mt-10 text-gray-600">Loading saved responses...</p>;

    return (
        <main className="min-h-screen flex flex-col items-center justify-center p-6 bg-gray-50">
            <div className="max-w-3xl w-full bg-white shadow-xl rounded-2xl p-8">
                <h1 className="text-2xl font-bold mb-4 text-center text-black">Post-Task Survey</h1>
                <p className="mb-6 text-gray-700 text-center">
                    Please answer the following questions about your experience during the task.
                </p>

                {error && (
                    <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded text-center">
                        {error}
                    </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-6 text-gray-900">
                    {/* Strategy */}
                    <div>
                        <label className="block mb-2 font-medium">
                            1. What strategy did you use to detect AI content?
                        </label>
                        <select
                            value={strategy}
                            onChange={(e) => setStrategy(e.target.value)}
                            className="w-full p-3 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-400 text-black"
                        >
                            <option value="">Select a strategy</option>
                            <option value="look_for_anomalies">Look for anomalies</option>
                            <option value="check_sources">Check sources</option>
                            <option value="trust_intuition">Trust intuition</option>
                            <option value="cross_reference">Cross-reference with other content</option>
                            <option value="other">Other</option>
                        </select>
                        {strategy === "other" && (
                            <textarea
                                value={customStrategy}
                                onChange={(e) => setCustomStrategy(e.target.value)}
                                className="w-full mt-2 p-3 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-400 text-black"
                                rows={2}
                                placeholder="Describe your custom strategy..."
                            />
                        )}
                    </div>

                    {/* Hardest Modality */}
                    <div>
                        <label className="block mb-2 font-medium">
                            2. Which modality was hardest to judge?
                        </label>
                        <select
                            value={hardestModality}
                            onChange={(e) => setHardestModality(e.target.value)}
                            className="w-full p-3 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-400 text-black"
                        >
                            <option value="">Select modality</option>
                            <option value="image">Image</option>
                            <option value="video">Video</option>
                            <option value="audio">Audio</option>
                            <option value="email">Email/Text</option>
        
                        </select>
                    </div>

                    {/* Trust Change */}
                    <div>
                        <label className="block mb-2 font-medium">
                            3. Did this task change your trust in online content?
                        </label>
                        <select
                            value={trustChange}
                            onChange={(e) => setTrustChange(e.target.value)}
                            className="w-full p-3 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-400 text-black"
                        >
                            <option value="">Select an option</option>
                            <option value="more_cautious">More cautious</option>
                            <option value="less_cautious">Less cautious</option>
                            <option value="no_change">No change</option>
                        </select>
                    </div>

                    {/* Perceived AI */}
                    <div>
                        <label className="block mb-2 font-medium">
                            4. What percentage of content do you think was AI-generated?
                        </label>
                        <input
                            type="number"
                            min={0}
                            max={100}
                            value={perceivedAi}
                            onChange={(e) =>
                                setPerceivedAi(parseInt(e.target.value) || 0)
                            }
                            className="w-full p-3 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-400 text-black"
                        />
                    </div>

                    <button
                        type="submit"
                        disabled={loading}
                        className={`w-full py-3 mt-4 rounded-md text-white font-medium ${loading
                            ? "bg-gray-400 cursor-wait"
                            : "bg-blue-600 hover:bg-blue-700"
                            }`}
                    >
                        {loading ? "Saving..." : "Submit"}
                    </button>
                </form>
            </div>
        </main>
    );
}

export default withSurveyProtection(PostTask);
