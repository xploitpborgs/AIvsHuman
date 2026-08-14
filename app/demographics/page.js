"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import withSurveyProtection from "@/lib/withSurveyProtection";

function Demographics() {
    const router = useRouter();
    const searchParams = useSearchParams();

    // Participant ID
    const [participantId, setParticipantId] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [initializing, setInitializing] = useState(true);

    // Fields
    const [ageBand, setAgeBand] = useState("");
    const [gender, setGender] = useState("");
    const [education, setEducation] = useState("");
    const [platformUse, setPlatformUse] = useState("");
    const [aiExposure, setAiExposure] = useState("");
    const [digitalLiteracy, setDigitalLiteracy] = useState("");

    // Refs for auto-scroll
    const refs = {
        ageBand: useRef(null),
        gender: useRef(null),
        education: useRef(null),
        platformUse: useRef(null),
        aiExposure: useRef(null),
        digitalLiteracy: useRef(null),
    };

    // Load participantId & any saved demographics
    useEffect(() => {
        const loadParticipant = async () => {
            const urlId = searchParams.get("participant_id");
            const storedId = localStorage.getItem("participant_id");
            const participantId = urlId || storedId;
            router.replace(`/instructions${participantId ? `?participant_id=${participantId}` : ""}`);
            return;

            if (!participantId) {
                setError("Participant ID not found. Please accept consent first.");
                setInitializing(false);
                return;
            }

            // keep storage in sync with URL
            localStorage.setItem("participant_id", participantId);

            if (completed === "true") {
                router.replace("/thankyou");
                return;
            }

            setParticipantId(participantId);

            try {
                const { data, error } = await supabase
                    .from("participants")
                    .select("demographics")
                    .eq("id", participantId)
                    .single();

                if (error) {
                    if (error.code === "PGRST116") {
                        // Stale or missing participant; reset and send back to consent
                        localStorage.removeItem("participant_id");
                        localStorage.removeItem("survey_completed");
                        router.replace("/debrief");
                        return;
                    }
                    throw error;
                }

                if (data?.demographics) {
                    const d = data.demographics;
                    setAgeBand(d.age_band || "");
                    setGender(d.gender || "");
                    setEducation(d.education || "");
                    setPlatformUse(d.platform_use || "");
                    setAiExposure(d.ai_exposure || "");
                    setDigitalLiteracy(d.digital_literacy || "");
                }
            } catch (err) {
                console.error("Error loading saved demographics:", err);
            } finally {
                setInitializing(false);
            }
        };

        loadParticipant();
    }, [router, searchParams]);

    const requiredFields = {
        ageBand,
        gender,
        education,
        platformUse,
        aiExposure,
        digitalLiteracy,
    };

    // Auto-save responses
    useEffect(() => {
        if (!participantId || initializing) return;

        const timeout = setTimeout(async () => {
            try {
                await supabase
                    .from("participants")
                    .update({
                        demographics: {
                            age_band: ageBand,
                            gender,
                            education,
                            platform_use: platformUse,
                            ai_exposure: aiExposure,
                            digital_literacy: digitalLiteracy,
                        },
                    })
                    .eq("id", participantId);

            } catch (err) {
                console.error("Autosave failed:", err);
            }
        }, 1000);

        return () => clearTimeout(timeout);
    }, [participantId, ageBand, gender, education, platformUse, aiExposure, digitalLiteracy, initializing]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError("");

        // Validate fields
        for (const [key, val] of Object.entries(requiredFields)) {
            if (!val) {
                setError("Please answer all required questions.");
                if (refs[key]?.current) {
                    refs[key].current.scrollIntoView({ behavior: "smooth", block: "center" });
                }
                return;
            }
        }

        if (!participantId) {
            setError("Participant ID not found. Please accept consent first.");
            return;
        }

        setLoading(true);

        try {
            // Update demographics
            await supabase
                .from("participants")
                .update({
                        demographics: {
                            age_band: ageBand,
                            gender,
                            education,
                            platform_use: platformUse,
                            ai_exposure: aiExposure,
                            digital_literacy: digitalLiteracy,
                        },
                    })
                    .eq("id", participantId);

            router.push(`/awareness?participant_id=${participantId}`);
        } catch (err) {
            console.error("Demographics error:", err);
            setError("Something went wrong. Please try again.");
        } finally {
            setLoading(false);
        }
    };

    const RadioGroup = ({ label, name, value, setValue, options, innerRef }) => (
        <fieldset ref={innerRef} className="mb-6">
            <legend className="font-medium text-gray-800 mb-2">{label}</legend>
            <div className="space-y-2">
                {options.map((opt) => {
                    const inputId = `${name}-${opt.value}`;
                    return (
                        <div
                            key={inputId}
                            className={`flex items-center border p-3 rounded-md cursor-pointer hover:bg-blue-50 transition-colors duration-150 ${value === opt.value ? "bg-blue-100 border-blue-600" : "bg-white border-gray-300"
                                }`}
                            onClick={() => setValue(opt.value)}
                        >
                            <input
                                id={inputId}
                                type="radio"
                                name={name}
                                value={opt.value}
                                checked={value === opt.value}
                                onChange={() => setValue(opt.value)}
                                className="h-5 w-5 accent-blue-600"
                            />
                            <label htmlFor={inputId} className="ml-3 text-gray-700 cursor-pointer">
                                {opt.label}
                            </label>
                        </div>
                    );
                })}
            </div>
        </fieldset>
    );

    if (initializing) return <p className="text-center mt-10 text-gray-600">Loading saved responses...</p>;

    return (
        <main className="min-h-screen flex flex-col items-center justify-center p-8 bg-gray-50">
            <div className="max-w-4xl w-full bg-white shadow-lg rounded-2xl p-8">
                <h1 className="text-3xl font-bold mb-6 text-center text-black">Demographic Information</h1>
                <p className="mb-6 text-gray-700 text-center">
                    Please answer the following questions. Your responses are anonymous and will only be used for research purposes.
                </p>

                {error && (
                    <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded text-center">
                        {error}
                    </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-6">
                    <RadioGroup
                        label="Age Band"
                        name="ageBand"
                        value={ageBand}
                        setValue={setAgeBand}
                        options={[
                            { value: "18-24", label: "18–24" },
                            { value: "25-34", label: "25–34" },
                            { value: "35-44", label: "35–44" },
                            { value: "45-54", label: "45–54" },
                            { value: "55+", label: "55+" },
                        ]}
                        innerRef={refs.ageBand}
                    />

                    <RadioGroup
                        label="Gender"
                        name="gender"
                        value={gender}
                        setValue={setGender}
                        options={[
                            { value: "male", label: "Male" },
                            { value: "female", label: "Female" },
                        ]}
                        innerRef={refs.gender}
                    />

                    <RadioGroup
                        label="Current Level Of Study"
                        name="education"
                        value={education}
                        setValue={setEducation}
                        options={[
                            { value: "PGD", label: "PGD" },
                            { value: "Masters", label: "Masters" },
                            { value: "Doctoral", label: "Doctoral" },
                            { value: "other", label: "Other" },
                        ]}
                        innerRef={refs.education}
                    />

                    <RadioGroup
                        label="How often do you use social media?"
                        name="platformUse"
                        value={platformUse}
                        setValue={setPlatformUse}
                        options={[
                            { value: "rarely", label: "Rarely" },
                            { value: "sometimes", label: "Sometimes" },
                            { value: "daily", label: "Daily" },
                            { value: "many-hours", label: "Many hours per day" },
                        ]}
                        innerRef={refs.platformUse}
                    />

                    <RadioGroup
                        label="How often do you believe you have encountered AI-generated or manipulated content (such as deepfakes, synthetic images, cloned voices, or AI chatbots) on social media?"
                        name="aiExposure"
                        value={aiExposure}
                        setValue={setAiExposure}
                        options={[
                            { value: "never", label: "Never" },
                            { value: "rarely", label: "Rarely" },
                            { value: "often", label: "Often" },
                            { value: "very-often", label: "Very Often" },
                        ]}
                        innerRef={refs.aiExposure}
                    />

                    <RadioGroup
                        label="How confident are you in your ability to evaluate whether online content is genuine or misleading?"
                        name="digitalLiteracy"
                        value={digitalLiteracy}
                        setValue={setDigitalLiteracy}
                        options={[
                            { value: "low", label: "Low confidence" },
                            { value: "medium", label: "Moderate confidence" },
                            { value: "high", label: "High confidence" },
                        ]}
                        innerRef={refs.digitalLiteracy}
                    />


                    <button
                        type="submit"
                        disabled={loading}
                        className={`w-full py-3 mt-6 rounded-md text-white font-medium transition-colors duration-150 ${loading ? "bg-gray-400 cursor-wait" : "bg-blue-600 hover:bg-blue-700"
                            }`}
                    >
                        {loading ? "Submitting..." : "Proceed to Awareness"}
                    </button>
                </form>
            </div>
        </main>
    );
}

export default withSurveyProtection(Demographics);
