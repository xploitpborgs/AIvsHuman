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

function Awareness({ participantId: initialId }) {
    const router = useRouter();
    const [participantId, setParticipantId] = useState(initialId || null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [initializing, setInitializing] = useState(true);
    const isMobile = useIsMobile();

    const awarenessFields = [
        // A. General awareness
        "heard_impersonation",
        "aware_ai_impersonation_before_study",
        // B. Knowledge of manipulation techniques (Likert)
        "understand_deepfake",
        "understand_fake_media",
        "understand_voice_clone",
        "understand_chatbot_impersonation",
        // C. Awareness of safeguards
        "aware_labels",
        "aware_verification",
        "aware_enforcement",
        // D. Perceived effectiveness of safeguards (Likert)
        "believe_labels_help",
        "believe_verification_reduces_risk",
        "believe_safeguards_effective",
        "cautious_with_warning",
    ];

    const [answers, setAnswers] = useState(Object.fromEntries(awarenessFields.map((f) => [f, ""])));
    const refs = useRef(Object.fromEntries(awarenessFields.map((f) => [f, null]))).current;

    /* --- LOAD EXISTING RESPONSES (PERSISTENCE) --- */
    useEffect(() => {
        async function fetchParticipantData(pid) {
            try {
                const { data, error } = await supabase
                    .from("participants")
                    .select("awareness")
                    .eq("id", pid)
                    .single();

                if (error) {
                    console.error("Fetch error:", error);
                    return;
                }

                if (data?.awareness) {
                    setAnswers((prev) => ({ ...prev, ...data.awareness }));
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
        setAnswers((prev) => ({ ...prev, [field]: value }));
    };

    /* --- AUTO SAVE WHEN CHANGING ANSWERS --- */
    useEffect(() => {
        if (!participantId || initializing) return;

        const timeout = setTimeout(async () => {
            try {
                await supabase
                    .from("participants")
                    .update({ awareness: answers })
                    .eq("id", participantId);
            } catch (err) {
                console.error("Autosave failed:", err);
            }
        }, 1000);

        return () => clearTimeout(timeout);
    }, [answers, participantId, initializing]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError("");

        if (!participantId) {
            setError("Participant ID missing.");
            return;
        }

        const missing = awarenessFields
            .filter((key) => answers[key] === "" || answers[key] === null || answers[key] === undefined)
            .map((key) => labels[key] || key);

        if (missing.length) {
            setError(
                `Please answer all questions. Missing: ${missing.join("; ")}`
            );
            const firstMissingKey = awarenessFields.find(
                (f) => answers[f] === "" || answers[f] === null || answers[f] === undefined
            );
            if (firstMissingKey && refs[firstMissingKey]) {
                refs[firstMissingKey].scrollIntoView({
                    behavior: "smooth",
                    block: "center",
                });
            }
            return;
        }

        setLoading(true);
        try {
            const { error: updateError } = await supabase
                .from("participants")
                .update({ awareness: answers })
                .eq("id", participantId);

            if (updateError) throw updateError;
            router.push(`/psychology?participant_id=${participantId}`);
        } catch (err) {
            console.error(err);
            setError("Failed to save. Please try again.");
        } finally {
            setLoading(false);
        }
    };

    /* --- QUESTION RENDERING --- */
    const renderMobile = (field, label, options = [1, 2, 3, 4, 5]) => (
        <fieldset key={field} ref={(el) => (refs[field] = el)} className="mb-6">
            <legend className="font-medium text-gray-800 mb-2">{label}</legend>
            <div className="space-y-2">
                {options.map((opt) => (
                    <div
                        key={opt}
                        className={`flex items-center border p-3 rounded-md cursor-pointer hover:bg-blue-50 transition-colors duration-150 ${answers[field] === opt ? "bg-blue-100 border-blue-600" : "bg-white border-gray-300"
                            }`}
                        onClick={() => handleChange(field, opt)}
                    >
                        <input
                            type="radio"
                            name={field}
                            value={opt}
                            checked={answers[field] === opt}
                            onChange={() => handleChange(field, opt)}
                            className="h-5 w-5 accent-blue-600"
                        />
                        <label className="ml-3 text-gray-700 cursor-pointer">
                            {typeof opt === "number" ? likertLabels[opt] : opt}
                        </label>
                    </div>
                ))}
            </div>
        </fieldset>
    );

    const renderDesktop = (field, label, options = [1, 2, 3, 4, 5]) => (
        <div key={field} ref={(el) => (refs[field] = el)} className="mb-8">
            <div className="p-4 border rounded-lg shadow-sm bg-gray-50">
                <p className="text-lg font-medium text-gray-800 mb-4 text-center">{label}</p>
                <div className="flex justify-center space-x-3">
                    {options.map((n) => (
                        <button
                            key={n}
                            type="button"
                            onClick={() => handleChange(field, n)}
                            className={`px-4 py-2 rounded-lg border transition-colors duration-200 ${answers[field] === n ? "bg-blue-600 text-white border-blue-600" : "bg-white text-gray-700 border-gray-300 hover:bg-gray-100"
                                }`}
                        >
                            {n}
                        </button>
                    ))}
                </div>
                {typeof options[0] === "number" && (
                    <div className="grid grid-cols-3 text-xs text-gray-500 mt-3 px-4">
                        <span className="text-left">Strongly Disagree</span>
                        <span className="text-center">Neutral</span>
                        <span className="text-right">Strongly Agree</span>
                    </div>
                )}
            </div>
        </div>
    );

    if (initializing) return <p className="text-center mt-10">Loading saved responses...</p>;

    return (
        <main className="min-h-screen flex flex-col items-center justify-start p-6 bg-gray-50">
            <div className="max-w-4xl w-full bg-white shadow-md rounded-xl p-8">
                <h1 className="text-2xl font-bold mb-4 text-center text-black">Awareness Survey</h1>
                <div className="mb-8 text-gray-700 text-center space-y-3">

                    <p>
                        Questions about your awareness of AI-generated content and platform safeguards.
                    </p>
                    <p className="text-sm text-gray-700">
                        1 = Strongly Disagree · 2 = Disagree · 3 = Neutral · 4 = Agree · 5 = Strongly Agree
                    </p>
                    <p className="text-sm text-gray-600">
                        (For Yes/No/Not sure items, please select the option that best reflects your awareness.)
                    </p>
                </div>

                {error && (
                    <div className="mb-6 p-3 bg-red-50 border border-red-200 text-red-700 rounded text-center">
                        {error}
                    </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                    {awarenessFields.map((field) =>
                        isMobile
                            ? renderMobile(field, labels[field], awarenessFieldOptions[field])
                            : renderDesktop(field, labels[field], awarenessFieldOptions[field])
                    )}

                    <button
                        type="submit"
                        disabled={loading}
                        className={`w-full py-3 mt-6 rounded-md text-white font-medium transition-colors duration-200 ${loading ? "bg-gray-400 cursor-wait" : "bg-blue-600 hover:bg-blue-700"
                            }`}
                    >
                        {loading ? "Saving..." : "Proceed to Psychology"}
                    </button>
                </form>
            </div>
        </main>
    );
}

const likertLabels = {
    1: "Strongly Disagree",
    2: "Disagree",
    3: "Neutral",
    4: "Agree",
    5: "Strongly Agree",
};

const labels = {
    // A. General Awareness
    heard_impersonation:
        "Have you heard of AI-generated impersonation techniques such as deepfakes, cloned voices, or fake AI profiles on social media?",
    aware_ai_impersonation_before_study:
        "Before this study, were you aware that AI can be used to convincingly impersonate real people online?",

    // B. Knowledge of AI manipulation techniques
    understand_deepfake: 'I understand what the term "deepfake" means.',
    understand_fake_media:
        "I understand that AI can generate realistic fake videos or images of real people.",
    understand_voice_clone:
        "I understand that AI can clone or imitate a person's voice for phone calls or voice notes.",
    understand_chatbot_impersonation:
        "I understand that AI chatbots can be used to impersonate humans during online conversations.",

    // C. Awareness of platform safeguards
    aware_labels:
        "I am aware that some social media platforms use warning labels to flag AI-generated or manipulated content.",
    aware_verification:
        "I am aware that social media platforms use verification badges or identity checks to reduce impersonation.",
    aware_enforcement:
        "I am aware of platform enforcement actions taken against impersonation and deceptive accounts.",

    // D. Perceived effectiveness of safeguards
    believe_labels_help:
        "I can correctly interpret warning labels that indicate AI-generated or manipulated content.",
    believe_verification_reduces_risk:
        "I understand how platform verification features work to prevent impersonation.",
    believe_safeguards_effective:
        "I have knowledge of existing social media safeguards used to detect or limit impersonation.",
    cautious_with_warning:
        "I can use warning labels to make informed decisions when interacting with online content.",
};

const awarenessFieldOptions = {
    heard_impersonation: ["Yes", "No", "Not sure"],
    aware_ai_impersonation_before_study: ["Yes", "No", "Not sure"],
    aware_labels: ["Yes", "No", "Not sure"],
    aware_verification: ["Yes", "No", "Not sure"],
    aware_enforcement: ["Yes", "No", "Not sure"],
};

export default withSurveyProtection(Awareness);
