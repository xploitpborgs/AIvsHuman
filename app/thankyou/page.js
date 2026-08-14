"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState, Suspense } from "react";
import { supabase } from "@/lib/supabaseClient";

function ThankYouContent() {
    const searchParams = useSearchParams();
    const [saving, setSaving] = useState(true);

    useEffect(() => {
        const id = searchParams.get("participant_id");
        if (id) {
            const markComplete = async () => {
                try {
                    const res = await fetch("/api/mark-complete", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ participant_id: id }),
                    });
                    if (!res.ok) {
                        const body = await res.json().catch(() => ({}));
                        throw new Error(body.error || "Failed to mark complete");
                    }
                    localStorage.setItem("survey_completed", "true");
                } catch (err) {
                    console.error("Error saving completion:", err);
                    localStorage.setItem("survey_completed", "true");
                } finally {
                    setSaving(false);
                }
            };
            markComplete();
        } else {
            setSaving(false);
        }
    }, [searchParams]);

    if (saving) {
        return (
            <p className="text-gray-700 text-lg text-center">
                Saving your completion status...
            </p>
        );
    }

    return (
        <div className="max-w-xl w-full bg-white shadow-xl rounded-2xl p-10 text-center animate-fadeIn">
            <h1 className="text-3xl font-extrabold text-gray-900 mb-4">🎉 Thank You!</h1>
            <p className="text-gray-700 mb-6">
                Your participation is greatly appreciated. Your responses have been recorded anonymously and will contribute to our research.
            </p>
            <p className="text-gray-600 mb-6">
                You may now close this window or continue with your day. Thank you for your time and effort!
            </p>
        </div>
    );
}

export default function ThankYou() {
    return (
        <main className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100 p-6">
            <Suspense fallback={<p className="text-gray-700 text-center">Loading...</p>}>
                <ThankYouContent />
            </Suspense>
        </main>
    );
}
