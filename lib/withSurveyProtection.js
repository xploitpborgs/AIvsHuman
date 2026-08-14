"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "./supabaseClient";

export default function withSurveyProtection(WrappedComponent) {
    return function ProtectedPage(props) {
        const router = useRouter();
        const [loading, setLoading] = useState(true);
        const [loadError, setLoadError] = useState("");

        const isNoRowError = (error) =>
            error?.code === "PGRST116" ||
            error?.details?.includes("0 rows") ||
            error?.hint?.includes("No rows");

        useEffect(() => {
            const participantId = localStorage.getItem("participant_id");

            // 1️⃣ Device-level check (disabled to allow repeat participation)
            // if (localStorage.getItem("survey_completed")) {
            //     router.replace("/thankyou");
            //     return;
            // }

            // 2️⃣ Server-side check (supabase fetch has its own 15s timeout + retry)
            const checkCompletion = async () => {
                if (!participantId) {
                    setLoading(false); // No participant yet, allow them to start survey
                    return;
                }

                try {
                    const { data, error } = await supabase
                        .from("participants")
                        .select("completed")
                        .eq("id", participantId)
                        .single();

                    if (error) {
                        if (isNoRowError(error)) {
                            // Local ID is stale; reset and restart consent
                            localStorage.removeItem("participant_id");
                            localStorage.removeItem("survey_completed");
                            router.replace("/debrief");
                            return;
                        }
                        setLoadError(error.message || "Could not verify survey status. Please retry.");
                        console.error("Error checking participant:", error);
                        setLoading(false);
                        return;
                    }

                    // Allow repeated participation even if previously completed
                    setLoading(false);
                } catch (err) {
                    setLoadError(err?.message || "Could not verify survey status. Please retry.");
                    if (isNoRowError(err)) {
                        // Local ID is stale; reset and restart consent
                        localStorage.removeItem("participant_id");
                        localStorage.removeItem("survey_completed");
                        router.replace("/debrief");
                        return;
                    }
                    console.error("Error checking participant:", err);
                    setLoading(false);
                }
            };

            checkCompletion();
        }, [router]);

        if (loading) return <p className="text-center mt-10">Checking survey status...</p>;
        if (loadError) {
            return (
                <div className="text-center mt-10 space-y-3">
                    <p className="text-red-600">Unable to verify survey status: {loadError}</p>
                    <button
                        className="px-4 py-2 bg-blue-600 text-white rounded"
                        onClick={() => {
                            setLoadError("");
                            setLoading(true);
                        }}
                    >
                        Retry
                    </button>
                </div>
            );
        }

        return <WrappedComponent {...props} />;
    };
}
