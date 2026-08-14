"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import withSurveyProtection from "@/lib/withSurveyProtection";
import { supabase } from "@/lib/supabaseClient";

function Debrief() {
    const router = useRouter();

    const [isAdult, setIsAdult] = useState("");
    const [consent, setConsent] = useState(false);
    const [email, setEmail] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    const creatingPromiseRef = useRef(null);

    const emailIsValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

    // Persist form state so going back keeps answers.
    useEffect(() => {
        const savedEmail = localStorage.getItem("participant_email");
        const savedConsent = localStorage.getItem("participant_consent");
        const savedIsAdult = localStorage.getItem("participant_isAdult");

        if (savedEmail) setEmail(savedEmail);
        if (savedConsent !== null) setConsent(savedConsent === "true");
        if (savedIsAdult) setIsAdult(savedIsAdult);
    }, []);

    const ensureParticipant = async () => {
        if (creatingPromiseRef.current) return creatingPromiseRef.current;

        const existingId = localStorage.getItem("participant_id");
        if (existingId) return existingId;

        const promise = (async () => {
            try {
                const { data, error: insertError } = await supabase
                    .from("participants")
                    .insert([
                        {
                            email,
                            consent: true,
                            consent_timestamp: new Date().toISOString(),
                        },
                    ])
                    .select()
                    .single();

                if (insertError) {
                    if (insertError.code === "23505") {
                        setError("This email address has already been used to participate.");
                        return null;
                    }
                    throw insertError;
                }

                localStorage.setItem("participant_id", data.id);
                return data.id;
            } catch (err) {
                console.error(err);
                setError(
                    err?.message ||
                    "An error occurred while registering your participation."
                );
                return null;
            } finally {
                creatingPromiseRef.current = null;
            }
        })();

        creatingPromiseRef.current = promise;
        return promise;
    };

    const handleContinue = async () => {
        setError("");

        if (isAdult !== "yes") {
            setError("Please confirm you are 18 or older.");
            return;
        }
        if (!consent) {
            setError("Please check the consent box to continue.");
            return;
        }
        if (!emailIsValid) {
            setError("Please enter a valid email address.");
            return;
        }

        setLoading(true);

        // persist latest values before navigation
        localStorage.setItem("participant_email", email);
        localStorage.setItem("participant_consent", String(consent));
        localStorage.setItem("participant_isAdult", isAdult);

        const participantId = await ensureParticipant();

        if (!participantId) {
            setLoading(false);
            return;
        }

        router.push(`/instructions?participant_id=${participantId}`);
        setLoading(false);
    };

    return (
        <main className="min-h-screen flex items-center justify-center bg-gray-50 py-10 px-4">
            <div className="max-w-3xl w-full bg-white rounded-xl shadow-lg p-8 md:p-10">
                <h1 className="text-2xl md:text-3xl font-bold text-center mb-6 text-black">
                    Research Debrief
                </h1>

                <h2 className="text-lg md:text-xl font-semibold text-center mb-6 text-black">
                    <span className="italic">
                        Assessment of University of Ibadan Graduate Students' Susceptibility to AI-Driven Impersonation Attack on Social Media
                    </span>
                </h2>

                <div className="space-y-4 text-gray-700">
                    <p>Dear Participant,</p>
                    <p>
                        Thank you for taking part in this study titled “Factors Affecting User Susceptibility to
                        AI-Driven Impersonation Attacks on Social Media.”
                    </p>
                    <p>
                        This postgraduate research examines how artificial intelligence is used to create impersonation
                        content on social media and how users perceive and respond to such content. Participation
                        involved completing a short questionnaire and evaluating selected images, videos, and audio
                        samples to determine whether they were AI-generated or authentic. The session lasted
                        approximately 12–15 minutes.
                    </p>
                    <p>
                        Participation was entirely voluntary, and you were free to withdraw at any time without penalty.
                        Email addresses were collected for response validation, withdrawal requests, clarification of
                        responses where necessary, and limited follow-up strictly related to this study. All information
                        provided will be treated confidentially and used only for academic purposes.
                    </p>
                    <p>
                        There are no known risks beyond normal exposure to digital media. If you have questions about
                        this study or wish to withdraw your data, please contact the researcher at
                        <span className="font-semibold"> Oluwasolabayo@gmail.com</span>.
                    </p>
                    <p>Thank you for your valuable contribution.</p>
                </div>

                {/* Age Gate */}
                <div className="mt-6">
                    <label className="block mb-2 font-medium text-gray-800">
                        Are you 18 years or older?
                    </label>
                    <select
                        value={isAdult}
                        onChange={(e) => {
                            setIsAdult(e.target.value);
                            localStorage.setItem("participant_isAdult", e.target.value);
                        }}
                        className="w-full border rounded-md p-2 text-black"
                    >
                        <option value="">Select</option>
                        <option value="yes">Yes, I am 18 or older</option>
                        <option value="no">No, I am under 18</option>
                    </select>
                </div>

                {isAdult === "no" && (
                    <div className="mt-4 p-3 bg-yellow-50 border border-yellow-200 rounded text-yellow-800">
                        You are not eligible to participate in this study.
                    </div>
                )}

                {/* Email */}
                <div className="mt-4">
                    <label className="block mb-2 font-medium text-gray-800">
                        Email address <span className="text-red-600">*</span>
                    </label>
                    <input
                        type="email"
                        value={email}
                        onChange={(e) => {
                            setEmail(e.target.value);
                            localStorage.setItem("participant_email", e.target.value);
                        }}
                        className="w-full border rounded-md p-2 text-black placeholder:text-black"
                        placeholder="you@example.com"
                        required
                    />
                </div>

                {/* Consent */}
                <div className="flex items-center mt-4 space-x-2">
                    <input
                        type="checkbox"
                        checked={consent}
                        onChange={() => {
                            const next = !consent;
                            setConsent(next);
                            localStorage.setItem("participant_consent", String(next));
                        }}
                    />
                    <label className="text-black">
                        I consent to participate in this research study.
                    </label>
                </div>

                {error && (
                    <div className="mt-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded">
                        {error}
                    </div>
                )}

                <div className="flex justify-center mt-6">
                    <button
                        onClick={handleContinue}
                        disabled={loading}
                        className={`px-6 py-2 rounded-md text-white ${!loading ? "bg-blue-600 hover:bg-blue-700" : "bg-gray-400 cursor-not-allowed"}`}
                    >
                        {loading ? "Processing..." : "Continue"}
                    </button>
                </div>
            </div>
        </main>
    );
}

export default withSurveyProtection(Debrief);
