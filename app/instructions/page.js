"use client";

import { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Brain, Image as ImageIcon, Video, Music, Clock, ShieldCheck } from "lucide-react";
import withSurveyProtection from "@/lib/withSurveyProtection";

function Instructions() {
    const router = useRouter();
    const searchParams = useSearchParams();

    const [participantId, setParticipantId] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        const ensureParticipant = async () => {
            const id = searchParams.get("participant_id") || localStorage.getItem("participant_id");
            if (id) {
                setParticipantId(id);
                return;
            }

            try {
                const res = await fetch("/api/create-participant", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                });

                if (!res.ok) {
                    const errData = await res.json().catch(() => ({}));
                    throw new Error(errData.error || "Failed to create participant session");
                }

                const { participant } = await res.json();
                if (!participant?.id) throw new Error("No participant ID returned");

                localStorage.setItem("participant_id", participant.id);
                setParticipantId(participant.id);
            } catch (err) {
                console.error("Error initializing participant:", err);
                setError("Could not initialize session. Please refresh.");
            }
        };

        ensureParticipant();
    }, [searchParams]);

    const handleStart = async () => {
        if (!participantId) return;
        setLoading(true);
        setError("");
        try {
            const res = await fetch("/api/create-assignments", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ participantId }),
            });

            if (!res.ok) {
                let detail = "Failed to prepare tasks";
                try {
                    const body = await res.json();
                    if (body?.error?.message) detail = body.error.message;
                    else if (body?.error) detail = typeof body.error === "string" ? body.error : JSON.stringify(body.error);
                } catch (_) {}
                throw new Error(detail);
            }

            router.push(`/task?participant_id=${participantId}`);
        } catch (err) {
            console.error("Create assignments error:", err);
            setError(err.message || "Failed to start task. Please try again.");
        } finally {
            setLoading(false);
        }
    };

    if (!participantId) {
        return <p className="text-center mt-8 text-gray-700">Loading participant info...</p>;
    }

    return (
        <main className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100 p-6">
            <div className="max-w-3xl w-full bg-white shadow-xl rounded-2xl p-10 animate-fadeIn">
                <div className="flex flex-col items-center mb-8">
                    <Brain className="w-12 h-12 text-blue-600 mb-3" alt="brain" aria-hidden="true" />
                    <h1 className="text-3xl font-extrabold text-gray-900 text-center">
                        Task Instructions
                    </h1>
                    <p className="text-gray-600 text-center mt-2">
                        Get ready to test your ability to spot <b>AI vs Real</b> content.
                    </p>
                </div>

                <p className="mb-6 text-gray-700 text-center leading-relaxed">
                    You will be shown a series of <b>images</b>, <b>videos</b>, and <b>audio clips</b>. Some are{" "}
                    <span className="text-blue-600 font-semibold">AI-generated</span>, and some are{" "}
                    <span className="text-green-600 font-semibold">Real</span>. Your task is to <b>decide which is which</b> and rate your confidence.
                </p>

                <div className="grid gap-6 sm:grid-cols-2 mb-8">
                    <div className="flex items-start space-x-3 p-4 bg-blue-50 rounded-lg">
                        <ImageIcon className="w-6 h-6 text-blue-600 mt-1" alt="" aria-hidden="true" />
                        <p className="text-gray-700">
                            Judge whether each <b>image, video, or audio</b> is AI or Real.
                        </p>
                    </div>

                    <div className="flex items-start space-x-3 p-4 bg-green-50 rounded-lg">
                        <ShieldCheck className="w-6 h-6 text-green-600 mt-1" aria-hidden="true" />
                        <p className="text-gray-700">
                            Some trials may include a <b>warning label</b> hinting the content might be AI.
                        </p>
                    </div>

                    <div className="flex items-start space-x-3 p-4 bg-yellow-50 rounded-lg">
                        <Clock className="w-6 h-6 text-yellow-600 mt-1" aria-hidden="true" />
                        <p className="text-gray-700">
                            A few trials will be <b>timed (20 seconds)</b>. If time runs out, it moves on automatically.
                        </p>
                    </div>

                    <div className="flex items-start space-x-3 p-4 bg-purple-50 rounded-lg">
                        <Music className="w-6 h-6 text-purple-600 mt-1" aria-hidden="true" />
                        <p className="text-gray-700">
                            After each choice, rate your <b>confidence (0–100%)</b>.
                        </p>
                    </div>
                </div>

                <p className="mb-6 text-gray-600 text-center">
                    Please answer <b>honestly</b>. Your responses are <span className="font-semibold">anonymous</span> and used only for academic research.
                </p>

                {error && (
                    <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded text-center">
                        {error}
                    </div>
                )}

                <div className="flex justify-center">
                    <button
                        onClick={handleStart}
                        disabled={!participantId || loading}
                        aria-disabled={!participantId || loading}
                        className={`px-8 py-3 text-white font-semibold text-lg rounded-full shadow-md active:scale-95 transition ${
                            participantId && !loading
                                ? "bg-blue-600 hover:bg-blue-700"
                                : "bg-gray-400 cursor-not-allowed"
                        }`}
                    >
                        {loading ? "Preparing tasks..." : "🚀 Start Task"}
                    </button>
                </div>
            </div>
        </main>
    );
}

export default withSurveyProtection(Instructions);
