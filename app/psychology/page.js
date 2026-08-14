"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import withSurveyProtection from "@/lib/withSurveyProtection";

/* Responsive hook */
function useIsMobile(breakpoint = 768) {
    const [isMobile, setIsMobile] = useState(
        typeof window !== "undefined" ? window.innerWidth <= breakpoint : false
    );

    useEffect(() => {
        if (typeof window === "undefined") return;
        const mq = window.matchMedia(`(max-width: ${breakpoint}px)`);
        const handler = (e) => setIsMobile(e.matches);
        if (mq.addEventListener) mq.addEventListener("change", handler);
        else mq.addListener(handler);
        setIsMobile(mq.matches);
        return () => {
            if (mq.removeEventListener) mq.removeEventListener("change", handler);
            else mq.removeListener(handler);
        };
    }, [breakpoint]);

    return isMobile;
}

function Psychology({ participantId: initialId }) {
    const router = useRouter();
    const [participantId, setParticipantId] = useState(initialId || null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [initializing, setInitializing] = useState(true);
    const isMobile = useIsMobile();

    const traitFields = [
        // A. Trust propensity
        "trust_social_media",
        "trust_familiar_sources",
        // B. Impulsivity / urgency response
        "impulsive_response",
        "urgent_action",
        // C. Skepticism / critical thinking
        "question_authenticity",
        "cautious_without_verification",
        // D. Social influence susceptibility
        "influenced_by_engagement",
        "influenced_by_authority",
        // E. Emotional reactivity
        "stressed_by_conflict",
        "pressure_from_speed",
        // F. Risk awareness and cautiousness
        "careful_with_personal_info",
        "consider_risks_first",
    ];

    const [traits, setTraits] = useState(Object.fromEntries(traitFields.map((f) => [f, ""])));
    const refs = useRef(Object.fromEntries(traitFields.map((f) => [f, null]))).current;

    /* --- LOAD EXISTING RESPONSES (PERSISTENCE) --- */
    useEffect(() => {
        async function fetchParticipantData(pid) {
            try {
                const { data, error } = await supabase
                    .from("participants")
                    .select("psychology")
                    .eq("id", pid)
                    .single();

                if (error) {
                    console.error("Fetch error:", error);
                    return;
                }

                if (data?.psychology) {
                    setTraits((prev) => ({ ...prev, ...data.psychology }));
                }
            } catch (err) {
                console.error("Load error:", err);
            } finally {
                setInitializing(false);
            }
        }

        if (!participantId && typeof window !== "undefined") {
            const id = new URLSearchParams(window.location.search).get("participant_id");
            if (id) {
                setParticipantId(id);
                fetchParticipantData(id);
            } else {
                router.replace("/");
            }
        } else if (participantId) {
            fetchParticipantData(participantId);
        }
    }, [participantId, router]);

    const handleChange = (field, value) => {
        setTraits((prev) => ({ ...prev, [field]: value }));
    };

    /* --- AUTO SAVE WHEN CHANGING ANSWERS --- */
    useEffect(() => {
        if (!participantId || initializing) return;

        const timeout = setTimeout(async () => {
            try {
                await supabase
                    .from("participants")
                    .update({ psychology: traits })
                    .eq("id", participantId);
            } catch (err) {
                console.error("Autosave failed:", err);
            }
        }, 1000);

        return () => clearTimeout(timeout);
    }, [traits, participantId, initializing]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError("");

        if (!participantId) {
            setError("Participant ID missing.");
            return;
        }

        for (const [key, val] of Object.entries(traits)) {
            if (!val) {
                setError("Please answer all questions.");
                if (refs[key]) refs[key].scrollIntoView({ behavior: "smooth", block: "center" });
                return;
            }
        }

        setLoading(true);
        try {
            const { error: updateError } = await supabase
                .from("participants")
                .update({ psychology: traits })
                .eq("id", participantId);

            if (updateError) {
                console.error("Supabase update error:", updateError);
                throw updateError;
            }
            router.push(`/instructions?participant_id=${participantId}`);
        } catch (err) {
            console.error("Save failed:", err);
            const detail =
                err?.message ||
                err?.details ||
                err?.hint ||
                (typeof err === "object" && Object.keys(err || {}).length ? JSON.stringify(err) : "Failed to save. Please try again.");
            setError(detail);
        } finally {
            setLoading(false);
        }
    };

    /* --- QUESTION RENDERING --- */
    const renderMobile = (field, label) => (
        <fieldset key={field} ref={(el) => (refs[field] = el)} className="mb-6">
            <legend className="font-medium text-gray-800 mb-2">{label}</legend>
            <div className="space-y-2">
                {[
                    { value: 1, label: "Strongly Disagree" },
                    { value: 2, label: "Disagree" },
                    { value: 3, label: "Neutral" },
                    { value: 4, label: "Agree" },
                    { value: 5, label: "Strongly Agree" },
                ].map((opt) => (
                    <div
                        key={opt.value}
                        className={`flex items-center border p-3 rounded-md cursor-pointer hover:bg-blue-50 transition-colors duration-150 ${traits[field] === opt.value ? "bg-blue-100 border-blue-600" : "bg-white border-gray-300"
                            }`}
                        onClick={() => handleChange(field, opt.value)}
                    >
                        <input
                            type="radio"
                            name={field}
                            value={opt.value}
                            checked={traits[field] === opt.value}
                            onChange={() => handleChange(field, opt.value)}
                            className="h-5 w-5 accent-blue-600"
                        />
                        <label className="ml-3 text-gray-700 cursor-pointer">{opt.label}</label>
                    </div>
                ))}
            </div>
        </fieldset>
    );

    const renderDesktop = (field, label) => (
        <div key={field} ref={(el) => (refs[field] = el)} className="mb-8">
            <div className="p-4 border rounded-lg shadow-sm bg-gray-50">
                <p className="text-lg font-medium text-gray-800 mb-4 text-center">{label}</p>
                <div className="flex justify-center space-x-3">
                    {[1, 2, 3, 4, 5].map((n) => (
                        <button
                            key={n}
                            type="button"
                            onClick={() => handleChange(field, n)}
                            className={`px-4 py-2 rounded-lg border transition-colors duration-200 ${traits[field] === n
                                    ? "bg-blue-600 text-white border-blue-600"
                                    : "bg-white text-gray-700 border-gray-300 hover:bg-gray-100"
                                }`}
                        >
                            {n}
                        </button>
                    ))}
                </div>
                <div className="grid grid-cols-3 text-xs text-gray-500 mt-3 px-4">
                    <span className="text-left">Strongly Disagree</span>
                    <span className="text-center">Neutral</span>
                    <span className="text-right">Strongly Agree</span>
                </div>
            </div>
        </div>
    );

    if (initializing) return <p className="text-center mt-10">Loading saved responses...</p>;

    return (
        <main className="min-h-screen flex flex-col items-center justify-start p-6 bg-gray-50">
            <div className="max-w-4xl w-full bg-white shadow-md rounded-xl p-8">
                <h1 className="text-2xl font-bold mb-4 text-center text-black">Psychological Traits</h1>
                <p className="mb-2 text-gray-700 text-left">
                    Please indicate how much you agree or disagree with the following statements. There are no right or wrong answers.
                </p>
                <p className="mb-8 text-gray-700 text-left text-sm">
                    1 = Strongly Disagree · 2 = Disagree · 3 = Neutral · 4 = Agree · 5 = Strongly Agree
                </p>

                {error && (
                    <div className="mb-6 p-3 bg-red-50 border border-red-200 text-red-700 rounded text-center">
                        {error}
                    </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                    {traitFields.map((field) =>
                        isMobile ? renderMobile(field, labels[field]) : renderDesktop(field, labels[field])
                    )}

                    <button
                        type="submit"
                        disabled={loading}
                        className={`w-full py-3 mt-6 rounded-md text-white font-medium transition-colors duration-200 ${loading ? "bg-gray-400 cursor-wait" : "bg-blue-600 hover:bg-blue-700"
                            }`}
                    >
                        {loading ? "Saving..." : "Proceed to Experiment"}
                    </button>
                </form>
            </div>
        </main>
    );
}

const labels = {
    // A. Trust propensity
    trust_social_media:
        "I generally trust information I see on social media unless there is a clear reason not to.",
    trust_familiar_sources:
        "I tend to believe messages that appear to come from familiar people or organizations online.",

    // B. Impulsivity / urgency response
    impulsive_response:
        "I often respond quickly to online messages without carefully checking their authenticity.",
    urgent_action: "When a message seems urgent, I am more likely to act immediately.",

    // C. Skepticism / critical thinking
    question_authenticity:
        "I usually question the authenticity of online messages before acting on them.",
    cautious_without_verification:
        "I am cautious about accepting information from social media without verification.",

    // D. Social influence susceptibility
    influenced_by_engagement:
        "I am more likely to trust content that has many likes, shares, or comments.",
    influenced_by_authority:
        "I am more likely to trust a message if it appears to come from a respected or authoritative person.",

    // E. Emotional reactivity
    stressed_by_conflict:
        "I feel stressed when I receive conflicting or confusing information online.",
    pressure_from_speed:
        "I feel pressure when asked to respond quickly to online requests.",

    // F. Risk awareness and cautiousness
    careful_with_personal_info:
        "I am careful about sharing personal or financial information online.",
    consider_risks_first:
        "I think about potential risks before interacting with unfamiliar online accounts.",
};

export default withSurveyProtection(Psychology);
