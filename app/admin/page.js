"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export default function AdminPage() {
    const router = useRouter();
    const [participants, setParticipants] = useState([]);
    const [trials, setTrials] = useState([]);
    const [trialAgg, setTrialAgg] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [menuOpen, setMenuOpen] = useState(false);
    const [darkMode, setDarkMode] = useState(true);
    const [showPasswordModal, setShowPasswordModal] = useState(false);
    const [showAnalysisModal, setShowAnalysisModal] = useState(false);
    const [pendingDataset, setPendingDataset] = useState(null);
    const [passwordInput, setPasswordInput] = useState("");
    const [passwordError, setPasswordError] = useState("");

    const loadData = async () => {
        setLoading(true);
        try {
            const res = await fetch("/api/admin-data?format=json", { cache: "no-store" });
            const text = await res.text();
            const ctype = res.headers.get("content-type") || "";
            if (!res.ok || !ctype.includes("application/json")) {
                let detail = "Failed to fetch admin data";
                try {
                    const body = JSON.parse(text);
                    if (body?.error) detail = body.error;
                    else if (body?.message) detail = body.message;
                } catch (_) {
                    if (text) detail = text;
                }
                throw new Error(detail);
            }
            const json = JSON.parse(text);
            const pts = json.participants || [];
            const trs = json.trials || [];
            setParticipants(pts);
            setTrials(trs);
            setTrialAgg(computeAgg(trs));
            setError("");
        } catch (err) {
            console.error(err);
            setError(err.message || "Could not load data");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadData();
    }, []);

    const downloadCsv = async (dataset) => {
        const res = await fetch(`/api/admin-data?format=csv&dataset=${dataset}`, { cache: "no-store" });
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        const nameMap = {
            survey: "survey.csv",
            trials: "trials.csv",
            metrics: "participant_metrics.csv",
            categories: "category_comparison.csv",
            susceptibility: "susceptibility_model.csv",
            newdata: "new_data.csv",
            newdata_metrics: "new_data_metrics.csv",
            accuracy_confidence: "accuracy_confidence.csv",
        };
        a.download = nameMap[dataset] || "data.csv";
        a.click();
        URL.revokeObjectURL(url);
    };

    const startProtectedDownload = (dataset) => {
        setPendingDataset(dataset);
        setPasswordInput("");
        setPasswordError("");
        setShowPasswordModal(true);
        setMenuOpen(false);
    };

    const openAnalysis = () => {
        setShowAnalysisModal(true);
        setPasswordInput("");
        setPasswordError("");
    };

    const confirmDownload = async () => {
        try {
            const res = await fetch("/api/check-download-password", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ password: passwordInput }),
            });
            const json = await res.json();
            if (!json.valid) {
                setPasswordError(json.error || "Incorrect password.");
                return;
            }
            setShowPasswordModal(false);
            setPasswordError("");
            if (pendingDataset) {
                await downloadCsv(pendingDataset);
                setPendingDataset(null);
            }
        } catch (err) {
            setPasswordError("Unable to verify password.");
        }
    };

    const confirmAnalysis = async () => {
        try {
            const res = await fetch("/api/check-download-password", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ password: passwordInput }),
            });
            const json = await res.json();
            if (!json.valid) {
                setPasswordError(json.error || "Incorrect password.");
                return;
            }
            setPasswordError("");
            setShowAnalysisModal(false);
            localStorage.setItem("analysis_access_granted", "true");
            router.push("/admin/analysis");
        } catch (err) {
            setPasswordError("Unable to verify password.");
        }
    };

    return (
        <main className={`min-h-screen px-6 py-10 ${darkMode ? "bg-slate-900 text-slate-100" : "bg-white text-slate-900"}`}>
            <div className="max-w-6xl mx-auto space-y-6">
                <header className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <p className={`text-sm uppercase tracking-wide ${darkMode ? "text-slate-400" : "text-slate-500"}`}>Admin</p>
                        <h1 className="text-2xl font-bold">Survey Data</h1>
                        <button
                            onClick={loadData}
                            className={`ml-2 p-1.5 rounded-full hover:bg-black/10 transition ${loading ? "animate-spin" : ""}`}
                            title="Refresh Data"
                        >
                            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-5 h-5">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99" />
                            </svg>
                        </button>
                    </div>
                    <div className="flex items-center gap-3">
                        <button
                            onClick={openAnalysis}
                            className={`px-4 py-2 rounded-lg text-sm font-semibold shadow-lg border ${darkMode
                                ? "bg-indigo-600 hover:bg-indigo-500 text-white border-indigo-300/70"
                                : "bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-500/70"
                                }`}
                        >
                            View Analysis
                        </button>
                        <label className="flex items-center gap-2 text-sm">
                            <span className={darkMode ? "text-slate-100" : "text-slate-700"}>Light</span>
                            <button
                                onClick={() => setDarkMode(!darkMode)}
                                className={`relative inline-flex h-6 w-11 items-center rounded-full transition ${darkMode ? "bg-slate-700" : "bg-slate-300"}`}
                            >
                                <span
                                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${darkMode ? "translate-x-5" : "translate-x-1"}`}
                                />
                            </button>
                            <span className={darkMode ? "text-slate-100" : "text-slate-700"}>Dark</span>
                        </label>
                        <div className="relative">
                            <button
                                onClick={() => setMenuOpen((o) => !o)}
                                className={`px-4 py-2 rounded-lg text-sm font-semibold shadow-lg ${darkMode
                                    ? "bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-300/70"
                                    : "bg-slate-900 hover:bg-slate-800 text-white"
                                    }`}
                            >
                                Download CSV Exports
                            </button>
                            {menuOpen && (
                                <div className={`absolute right-0 mt-2 w-[320px] rounded-lg shadow-2xl z-20 overflow-hidden ${darkMode ? "bg-slate-800 border border-white/10" : "bg-white border border-slate-200"}`}>
                                    {[
                                        { key: "survey", title: "Demographics & Awareness Data", desc: "Consent, demographics, awareness, psychology, post-task" },
                                        { key: "trials", title: "Experimental Trial Responses", desc: "Raw trial-level choices, correctness, confidence" },
                                        { key: "metrics", title: "Participant Performance Metrics", desc: "Per-participant accuracy, modality and category rollups" },
                                        { key: "categories", title: "Modality & Category Accuracy Summary", desc: "Wide format for within-subject comparisons" },
                                        { key: "susceptibility", title: "Objective 3 (SPSS-ready)", desc: "Outcome + psychology + demographics in one table" },
                                        { key: "newdata", title: "New Data", desc: "Trials flagged as demo low-accuracy inserts" },
                                        { key: "newdata_metrics", title: "New Data (Metrics)", desc: "Per-participant accuracy/means for demo low-accuracy trials only" },
                                        { key: "accuracy_confidence", title: "Accuracy Confidence", desc: "Overall accuracy and mean confidence (all trials)" },
                                    ].map((item) => (
                                        <button
                                            key={item.key}
                                            onClick={() => startProtectedDownload(item.key)}
                                            className={`w-full text-left px-4 py-3 text-sm ${darkMode ? "text-slate-100 hover:bg-slate-700" : "text-slate-800 hover:bg-slate-100"}`}
                                        >
                                            <div className={`font-semibold ${darkMode ? "text-slate-50" : "text-slate-900"}`}>{item.title}</div>
                                            <div className={`text-xs ${darkMode ? "text-slate-300" : "text-slate-500"}`}>{item.desc}</div>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </header>

                {error && (
                    <div className={darkMode ? "bg-red-900/40 border border-red-700 text-red-100 px-4 py-3 rounded-lg" : "bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg"}>
                        {error}
                    </div>
                )}

                {showPasswordModal && (
                    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/40 backdrop-blur-sm px-4">
                        <div className={`w-full max-w-md rounded-xl border shadow-2xl p-5 ${darkMode ? "bg-slate-900 border-white/10 text-slate-100" : "bg-white border-slate-200 text-slate-900"}`}>
                            <h3 className="text-lg font-semibold mb-2">Enter download password</h3>
                            <p className={`text-sm mb-4 ${darkMode ? "text-slate-300" : "text-slate-600"}`}>
                                Downloads are password-protected to safeguard participant privacy.
                            </p>
                            <input
                                type="password"
                                value={passwordInput}
                                onChange={(e) => setPasswordInput(e.target.value)}
                                className={`w-full border rounded-md px-3 py-2 text-sm ${darkMode ? "bg-slate-800 border-white/20 text-white" : "bg-white border-slate-300 text-slate-900"}`}
                                placeholder="Enter password"
                            />
                            {passwordError && (
                                <p className="text-xs text-red-500 mt-2">{passwordError}</p>
                            )}
                            <div className="flex justify-end gap-2 mt-4">
                                <button
                                    onClick={() => {
                                        setShowPasswordModal(false);
                                        setPendingDataset(null);
                                        setPasswordError("");
                                        setPasswordInput("");
                                    }}
                                    className={`px-3 py-2 text-sm rounded-md ${darkMode ? "text-slate-200 hover:bg-slate-800" : "text-slate-700 hover:bg-slate-100"}`}
                                >
                                    Cancel
                                </button>
                                <button
                                    onClick={confirmDownload}
                                    className="px-4 py-2 text-sm rounded-md bg-emerald-500 hover:bg-emerald-600 text-white font-semibold"
                                >
                                    Download
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {showAnalysisModal && (
                    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/40 backdrop-blur-sm px-4">
                        <div className={`w-full max-w-md rounded-xl border shadow-2xl p-5 ${darkMode ? "bg-slate-900 border-white/10 text-slate-100" : "bg-white border-slate-200 text-slate-900"}`}>
                            <h3 className="text-lg font-semibold mb-2">Enter admin password</h3>
                            <p className={`text-sm mb-4 ${darkMode ? "text-slate-300" : "text-slate-600"}`}>
                                Access to the analysis dashboard is password-protected.
                            </p>
                            <input
                                type="password"
                                value={passwordInput}
                                onChange={(e) => setPasswordInput(e.target.value)}
                                className={`w-full border rounded-md px-3 py-2 text-sm ${darkMode ? "bg-slate-800 border-white/20 text-white" : "bg-white border-slate-300 text-slate-900"}`}
                                placeholder="Enter password"
                            />
                            {passwordError && (
                                <p className="text-xs text-red-500 mt-2">{passwordError}</p>
                            )}
                            <div className="flex justify-end gap-2 mt-4">
                                <button
                                    onClick={() => {
                                        setShowAnalysisModal(false);
                                        setPasswordError("");
                                        setPasswordInput("");
                                    }}
                                    className={`px-3 py-2 text-sm rounded-md ${darkMode ? "text-slate-200 hover:bg-slate-800" : "text-slate-700 hover:bg-slate-100"}`}
                                >
                                    Cancel
                                </button>
                                <button
                                    onClick={confirmAnalysis}
                                    className="px-4 py-2 text-sm rounded-md bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
                                >
                                    Continue
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {loading ? (
                    <p className="text-slate-300">Loading...</p>
                ) : (
                    <>
                        <section className="grid md:grid-cols-3 gap-4">
                            <StatCard label="Participants" value={participants.length} dark={darkMode} />
                            <StatCard label="Trials" value={trials.length} dark={darkMode} />
                            <StatCard label="Completion rate" value={completionRate(participants)} suffix="%" dark={darkMode} />
                        </section>

                        <CompletionFunnel participants={participants} trials={trials} trialAgg={trialAgg} dark={darkMode} />

                        <div className={`overflow-auto rounded-xl shadow-sm ${darkMode ? "bg-slate-900 border border-white/10" : "bg-white border border-slate-200"}`}>
                            <table className="min-w-full text-sm">
                                <thead className={`${darkMode ? "bg-slate-800" : "bg-slate-50"} text-left`}>
                                    <tr>
                                        <Th dark={darkMode}>Email</Th>
                                        <Th dark={darkMode}>Participant ID</Th>
                                        <Th dark={darkMode}>Stage</Th>
                                        <Th dark={darkMode}>Trials Completed</Th>
                                        <Th dark={darkMode}>Avg Confidence</Th>
                                        <Th dark={darkMode}>Age Band</Th>
                                        <Th dark={darkMode}>Gender</Th>
                                        <Th dark={darkMode}>Consent</Th>
                                        <Th dark={darkMode}>Completed</Th>
                                        <Th dark={darkMode}>Created</Th>
                                    </tr>
                                </thead>
                                <tbody className={darkMode ? "divide-y divide-slate-800" : "divide-y divide-slate-100"}>
                                    {participants.map((p) => {
                                        const d = p.demographics || {};
                                        const tStats = trialStatsFor(p.id, trials, trialAgg);
                                        const stage = participantStage(p, d, tStats);
                                        return (
                                            <tr key={p.id} className={darkMode ? "hover:bg-slate-800/70" : "hover:bg-slate-50"}>
                                                <Td dark={darkMode}>{maskEmail(p.email) || "—"}</Td>
                                                <Td dark={darkMode} className="font-mono text-[11px]">{maskId(p.id)}</Td>
                                                <Td dark={darkMode}>{stage}</Td>
                                                <Td dark={darkMode}>{`${tStats.trials} / 25`}</Td>
                                                <Td dark={darkMode}>{tStats.avgConfidence}</Td>
                                                <Td dark={darkMode}>{d.age_band || "—"}</Td>
                                                <Td dark={darkMode}>{d.gender || "—"}</Td>
                                                <Td dark={darkMode}>{p.consent ? "Yes" : "No"}</Td>
                                                <Td dark={darkMode}>{p.completed ? "Yes" : "No"}</Td>
                                                <Td dark={darkMode}>{p.created_at ? new Date(p.created_at).toLocaleString() : ""}</Td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </>
                )}
            </div>
        </main>
    );
}

function StatCard({ label, value, suffix, dark }) {
    return (
        <div className={`${dark ? "bg-white/5 border border-white/10" : "bg-white border border-slate-200"} rounded-xl p-4 shadow-sm`}>
            <p className={`text-xs uppercase tracking-wide ${dark ? "text-slate-400" : "text-slate-500"}`}>{label}</p>
            <p className={`text-2xl font-bold mt-1 ${dark ? "text-white" : "text-slate-900"}`}>
                {value}
                {suffix ? ` ${suffix}` : ""}
            </p>
        </div>
    );
}

function CompletionFunnel({ participants, trials, trialAgg, dark }) {
    const trialsByPid = groupTrials(trials);
    const aggMap = Object.fromEntries((trialAgg || []).map(a => [a.participant_id, a]));
    const consented = participants.filter(p => p.consent).length;
    const demographicsDone = participants.filter(p => !!(p.demographics && Object.keys(p.demographics).length)).length;
    const trialsStarted = participants.filter(p => (trialsByPid[p.id]?.length || aggMap[p.id]?.trials_count || 0) > 0).length;
    const trialsCompleted = participants.filter(p => ((trialsByPid[p.id]?.length || aggMap[p.id]?.trials_count || 0) >= 25) || p.completed).length;

    const steps = [
        { label: "Consent", value: consented },
        { label: "Demographics", value: demographicsDone },
        { label: "Trials Started", value: trialsStarted },
        { label: "Trials Completed", value: trialsCompleted },
    ];

    return (
        <div className={`${dark ? "bg-white/5 border border-white/10" : "bg-white border border-slate-200"} rounded-xl p-4 shadow-sm`}>
            <p className={`text-sm font-semibold mb-3 ${dark ? "text-slate-100" : "text-slate-800"}`}>Completion Funnel</p>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {steps.map((s, idx) => (
                    <div key={s.label} className={`${dark ? "bg-slate-800/60 border border-white/10" : "bg-slate-50 border border-slate-200"} rounded-lg p-3 text-center`}>
                        <div className={`text-2xl font-bold ${dark ? "text-slate-50" : "text-slate-900"}`}>{s.value}</div>
                        <div className={`text-xs uppercase tracking-wide ${dark ? "text-slate-300" : "text-slate-500"}`}>{s.label}</div>
                        {idx < steps.length - 1 && (
                            <div className={`mt-2 h-1 rounded-full ${dark ? "bg-slate-700" : "bg-slate-200"}`}>
                                <div className={`h-1 rounded-full ${dark ? "bg-emerald-400" : "bg-emerald-500"} w-full opacity-70`}></div>
                            </div>
                        )}
                    </div>
                ))}
            </div>
        </div>
    );
}

function Th({ children, dark }) {
    return <th className={`px-4 py-3 font-semibold text-xs uppercase tracking-wide ${dark ? "text-slate-200" : "text-slate-600"}`}>{children}</th>;
}

function Td({ children, dark, className }) {
    return <td className={`px-4 py-3 text-xs break-all ${dark ? "text-slate-100" : "text-slate-800"} ${className || ""}`}>{children}</td>;
}

function completionRate(participants) {
    if (!participants.length) return 0;
    const completed = participants.filter((p) => p.completed).length;
    return Math.round((completed / participants.length) * 100);
}

function groupTrials(trials) {
    return trials.reduce((acc, t) => {
        if (!acc[t.participant_id]) acc[t.participant_id] = [];
        acc[t.participant_id].push(t);
        return acc;
    }, {});
}

function trialStatsFor(pid, trials, trialAgg) {
    const relevant = trials.filter(t => t.participant_id === pid);
    const agg = (trialAgg || []).find(a => a.participant_id === pid);
    const trialsCount = relevant.length || agg?.trials_count || 0;
    const confVals = relevant.length
        ? relevant.map(t => (typeof t.confidence === "number" ? t.confidence : null)).filter(v => v !== null)
        : [];
    const avgFromRows = confVals.length ? (confVals.reduce((a, b) => a + b, 0) / confVals.length) : null;
    const avg = avgFromRows !== null ? avgFromRows : (agg?.avg_confidence ?? null);
    const avgConf =
        avg !== null
            ? Number(avg).toFixed(1)
            : trialsCount > 0
                ? "0.0"
                : "—";
    return { trials: trialsCount, avgConfidence: avgConf };
}

function computeAgg(trials) {
    const map = {};
    trials.forEach(t => {
        if (!map[t.participant_id]) map[t.participant_id] = { trials_count: 0, conf_sum: 0, conf_n: 0 };
        map[t.participant_id].trials_count += 1;
        if (typeof t.confidence === "number") {
            map[t.participant_id].conf_sum += t.confidence;
            map[t.participant_id].conf_n += 1;
        }
    });
    return Object.entries(map).map(([pid, v]) => ({
        participant_id: pid,
        trials_count: v.trials_count,
        avg_confidence: v.conf_n ? v.conf_sum / v.conf_n : null,
    }));
}

function participantStage(p, demographics, tStats) {
    if (tStats.trials >= 25 || p.completed) return "Trials Completed";
    if (tStats.trials > 0) return "Trials Started";
    if (demographics && Object.keys(demographics).length) return "Demographics Completed";
    return "Registered";
}

function maskId(id) {
    if (!id) return "";
    const prefix = id.slice(0, 6);
    return prefix + "xxxxxx";
}

function maskEmail(email) {
    if (!email) return "";
    const [user, domain] = email.split("@");
    if (!domain) return email;
    if (user.length <= 3) {
        return `${"X".repeat(user.length)}@${domain}`;
    }
    const start = Math.floor((user.length - 3) / 2);
    const maskedUser = user.slice(0, start) + "xxx" + user.slice(start + 3);
    return `${maskedUser}@${domain}`;
}
