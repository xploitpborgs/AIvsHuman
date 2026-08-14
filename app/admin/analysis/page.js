"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

const StatCard = ({ label, value, suffix = "", sub, dark }) => {
    const cardClass = dark
        ? "rounded-xl border border-slate-700 bg-slate-800 shadow-sm p-4 text-slate-100"
        : "rounded-xl border border-slate-200 bg-white shadow-sm p-4 text-slate-900";
    return (
        <div className={cardClass}>
            <p className={`text-xs uppercase tracking-wide ${dark ? "text-slate-400" : "text-slate-500"}`}>{label}</p>
            <p className={`text-2xl font-bold mt-1 ${dark ? "text-white" : "text-slate-900"}`}>
                {value}
                {suffix}
            </p>
            {sub && <p className={`text-xs mt-1 ${dark ? "text-slate-400" : "text-slate-500"}`}>{sub}</p>}
        </div>
    );
};

export default function Analysis() {
    const router = useRouter();
    const [darkMode, setDarkMode] = useState(true);
    const [authorized, setAuthorized] = useState(false);
    const [participants, setParticipants] = useState([]);
    const [trials, setTrials] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        const allowed = typeof window !== "undefined" && localStorage.getItem("analysis_access_granted") === "true";
        if (!allowed) {
            router.replace("/admin");
            return;
        }
        setAuthorized(true);
    }, [router]);

    useEffect(() => {
        if (!authorized) return;
        const load = async () => {
            try {
                const res = await fetch("/api/admin-data?format=json", { cache: "no-store" });
                const text = await res.text();
                const ctype = res.headers.get("content-type") || "";
                if (!res.ok || !ctype.includes("application/json")) {
                    let detail = "Failed to load admin data";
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
                setParticipants(json.participants || []);
                setTrials(json.trials || []);
            } catch (err) {
                console.error(err);
                setError(err.message || "Could not load data");
            } finally {
                setLoading(false);
            }
        };
        load();
    }, [authorized]);

    const completedRespondents = useMemo(() => {
        if (!participants.length) return [];
        const completed = participants.filter(p => p.completed && p.email);
        const trialsByPid = trials.reduce((acc, t) => {
            if (!acc[t.participant_id]) acc[t.participant_id] = [];
            acc[t.participant_id].push(t);
            return acc;
        }, {});

        return completed.map(p => {
            const tlist = trialsByPid[p.id] || [];
            const trialsCount = tlist.length;
            const correctCount = tlist.filter(t => t.correct === true).length;
            const accuracy = trialsCount ? Math.round((correctCount / trialsCount) * 100) : 0;
            const confVals = tlist
                .map(t => t.confidence)
                .filter(v => typeof v === "number");
            const meanConf = confVals.length
                ? Math.round(confVals.reduce((a, b) => a + b, 0) / confVals.length)
                : 0;
            return {
                email: p.email || "—",
                trials: trialsCount,
                correct: correctCount,
                accuracy,
                meanConfidence: meanConf,
            };
        });
    }, [participants, trials]);

    const modalityBreakdown = useMemo(() => {
        const agg = {};
        trials.forEach(t => {
            const mod = t.stimuli?.modality || "unknown";
            if (!agg[mod]) agg[mod] = { trials: 0, correct: 0 };
            agg[mod].trials += 1;
            agg[mod].correct += t.correct === true ? 1 : 0;
        });
        return Object.entries(agg).map(([name, { trials: n, correct }]) => ({
            name,
            accuracy: n ? Math.round((correct / n) * 100) : 0,
            trials: n,
        }));
    }, [trials]);

    const categoryTable = useMemo(() => {
        const agg = {};
        trials.forEach(t => {
            const cat = t.stimuli?.category || "uncategorized";
            if (!agg[cat]) agg[cat] = { trials: 0, correct: 0, confSum: 0, confN: 0 };
            agg[cat].trials += 1;
            agg[cat].correct += t.correct === true ? 1 : 0;
            if (typeof t.confidence === "number") {
                agg[cat].confSum += t.confidence;
                agg[cat].confN += 1;
            }
        });
        return Object.entries(agg).map(([category, v]) => ({
            category,
            accuracy: v.trials ? Math.round((v.correct / v.trials) * 100) : 0,
            meanConfidence: v.confN ? Math.round(v.confSum / v.confN) : 0,
            trials: v.trials,
        }));
    }, [trials]);

    // Calibration by confidence decile
    const calibration = useMemo(() => {
        const valid = trials
            .filter(t => typeof t.confidence === "number" && t.choice !== "timeout")
            .map(t => ({ c: t.confidence, correct: t.correct === true }));
        if (!valid.length) return [];
        const sorted = [...valid].sort((a, b) => a.c - b.c);
        const bucketSize = Math.max(1, Math.floor(sorted.length / 10));
        const buckets = [];
        for (let i = 0; i < sorted.length; i += bucketSize) {
            const slice = sorted.slice(i, i + bucketSize);
            const avgConf = Math.round(slice.reduce((s, x) => s + x.c, 0) / slice.length);
            const acc = Math.round((slice.filter(x => x.correct).length / slice.length) * 100);
            buckets.push({ bucket: buckets.length + 1, avgConf, acc, n: slice.length });
        }
        return buckets;
    }, [trials]);

    // Accuracy by trial quartile (learning/fatigue)
    const quartiles = useMemo(() => {
        if (!trials.length) return [];
        const byQuart = [[], [], [], []];
        trials.forEach(t => {
            const idx = t.order_idx || 0;
            const quart = Math.min(3, Math.floor((idx - 1) / 6)); // assuming 24-25 trials; safe clamp
            byQuart[quart].push(t);
        });
        return byQuart.map((list, i) => {
            const clean = list.filter(t => t.choice !== "timeout");
            const acc = clean.length ? Math.round((clean.filter(t => t.correct === true).length / clean.length) * 100) : 0;
            return { label: `Q${i + 1}`, accuracy: acc, n: clean.length };
        });
    }, [trials]);

    // False positive / false negative by modality
    const errorBreakdown = useMemo(() => {
        const agg = {};
        trials.forEach(t => {
            if (!t.stimuli) return;
            const mod = t.stimuli.modality || "unknown";
            if (!agg[mod]) agg[mod] = { fp: 0, fn: 0, total: 0 };
            if (t.choice === "timeout") return;
            agg[mod].total += 1;
            const aiTrue = !!t.stimuli.ai_true;
            if (t.choice === "ai" && !aiTrue) agg[mod].fp += 1;
            if (t.choice === "real" && aiTrue) agg[mod].fn += 1;
        });
        return Object.entries(agg).map(([mod, v]) => ({
            modality: mod,
            fp: v.fp,
            fn: v.fn,
            total: v.total,
            fpRate: v.total ? Math.round((v.fp / v.total) * 100) : 0,
            fnRate: v.total ? Math.round((v.fn / v.total) * 100) : 0,
        }));
    }, [trials]);

    // Accuracy by demographic factors
    const accuracyByFactor = useMemo(() => {
        const byPid = trials.reduce((acc, t) => {
            if (!acc[t.participant_id]) acc[t.participant_id] = { total: 0, correct: 0 };
            if (t.choice === "timeout") return acc;
            acc[t.participant_id].total += 1;
            acc[t.participant_id].correct += t.correct === true ? 1 : 0;
            return acc;
        }, {});

        const add = (map, key, acc) => {
            if (!key) return;
            if (!map[key]) map[key] = { correct: 0, total: 0 };
            map[key].correct += acc.correct;
            map[key].total += acc.total;
        };

        const factors = {
            age_band: {},
            education: {},
            ai_exposure: {},
            digital_literacy: {},
        };

        participants.forEach(p => {
            const acc = byPid[p.id];
            if (!acc || !acc.total) return;
            add(factors.age_band, p.demographics?.age_band, acc);
            add(factors.education, p.demographics?.education, acc);
            add(factors.ai_exposure, p.demographics?.ai_exposure, acc);
            add(factors.digital_literacy, p.demographics?.digital_literacy, acc);
        });

        const toArray = (obj) =>
            Object.entries(obj).map(([k, v]) => ({
                group: k || "Unspecified",
                accuracy: v.total ? Math.round((v.correct / v.total) * 100) : 0,
                n: v.total,
            }));

        return {
            age_band: toArray(factors.age_band),
            education: toArray(factors.education),
            ai_exposure: toArray(factors.ai_exposure),
            digital_literacy: toArray(factors.digital_literacy),
        };
    }, [participants, trials]);

    const demoMetrics = useMemo(() => {
        const totalTrials = trials.length;
        const correct = trials.filter(t => t.correct === true).length;
        const accuracy = totalTrials ? Math.round((correct / totalTrials) * 100) : 0;
        const confVals = trials.map(t => t.confidence).filter(v => typeof v === "number");
        const median = confVals.length
            ? (() => {
                  const sorted = [...confVals].sort((a, b) => a - b);
                  const mid = Math.floor(sorted.length / 2);
                  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
              })()
            : 0;
        return [
            { label: "Avg Accuracy", value: `${accuracy}%`, change: "", positive: true },
            { label: "Median Confidence", value: `${median}%`, change: "", positive: true },
            { label: "Completed Respondents", value: completedRespondents.length, change: "", positive: true },
            { label: "Trials Completed", value: totalTrials, change: "", positive: true },
        ];
    }, [trials, completedRespondents]);

    if (!authorized) {
        return (
            <main className={`min-h-screen flex items-center justify-center ${darkMode ? "bg-slate-900 text-slate-200" : "bg-white text-slate-600"}`}>
                Checking access...
            </main>
        );
    }

    if (loading) {
        return (
            <main className={`min-h-screen flex items-center justify-center ${darkMode ? "bg-slate-900 text-slate-200" : "bg-white text-slate-600"}`}>
                Loading analysis...
            </main>
        );
    }

    if (error) {
        return (
            <main className={`min-h-screen flex items-center justify-center ${darkMode ? "bg-slate-900 text-red-300" : "bg-white text-red-600"}`}>
                {error}
            </main>
        );
    }

    return (
        <main className={`min-h-screen px-6 py-10 ${darkMode ? "bg-slate-900 text-slate-100" : "bg-gradient-to-br from-slate-50 via-white to-indigo-50 text-slate-900"}`}>
            <div className="max-w-6xl mx-auto space-y-8">
                <header className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <p className={`text-sm uppercase tracking-wide ${darkMode ? "text-slate-400" : "text-slate-500"}`}>Admin</p>
                        <h1 className="text-3xl font-bold">Analysis Dashboard</h1>
                        <p className={`${darkMode ? "text-slate-300" : "text-slate-600"}`}>PowerBI-style quick insights from recent trials.</p>
                    </div>
                    <div className="flex gap-2 items-center">
                        <label className="flex items-center gap-2 text-sm">
                            <span className={darkMode ? "text-slate-200" : "text-slate-700"}>Light</span>
                            <button
                                onClick={() => setDarkMode(!darkMode)}
                                className={`relative inline-flex h-6 w-11 items-center rounded-full transition ${darkMode ? "bg-slate-700" : "bg-slate-300"}`}
                            >
                                <span
                                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${darkMode ? "translate-x-5" : "translate-x-1"}`}
                                />
                            </button>
                            <span className={darkMode ? "text-slate-200" : "text-slate-700"}>Dark</span>
                        </label>
                        <Link
                            href="/admin"
                            className={`px-4 py-2 rounded-lg text-sm font-semibold border shadow-sm ${
                                darkMode
                                    ? "bg-slate-800 border-slate-700 text-slate-100 hover:bg-slate-750"
                                    : "bg-white border-slate-200 text-slate-900 hover:bg-slate-50"
                            }`}
                        >
                            ← Back to Admin
                        </Link>
                    </div>
                </header>

                {/* Metric cards */}
                <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {demoMetrics.map((m) => (
                        <StatCard key={m.label} label={m.label} value={m.value} suffix="" sub="" dark={darkMode} />
                    ))}
                </section>

                {/* Respondent table */}
                <section className={`rounded-2xl p-6 shadow-md border ${darkMode ? "bg-slate-800 border-slate-700" : "bg-white border-slate-200"}`}>
                    <div className="flex items-center justify-between mb-3">
                        <div>
                            <h2 className="text-lg font-semibold">Completed Respondents</h2>
                            <p className={`text-sm ${darkMode ? "text-slate-400" : "text-slate-500"}`}>
                                Uses email as identifier; shows only users with completed trials.
                            </p>
                        </div>
                        <span className={`text-sm ${darkMode ? "text-slate-400" : "text-slate-500"}`}>Live data</span>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="min-w-full text-sm">
                            <thead>
                                <tr className={`text-left ${darkMode ? "text-slate-300" : "text-slate-500"} border-b ${darkMode ? "border-slate-700" : "border-slate-200"}`}>
                                    <th className="py-2 pr-4">Email</th>
                                    <th className="py-2 pr-4">Trials</th>
                                    <th className="py-2 pr-4">Correct</th>
                                    <th className="py-2 pr-4">Accuracy</th>
                                    <th className="py-2 pr-4">Mean Confidence</th>
                                </tr>
                            </thead>
                            <tbody>
                                {completedRespondents.map((row) => (
                                    <tr key={row.email} className={`border-b last:border-b-0 ${darkMode ? "border-slate-700" : "border-slate-200"}`}>
                                        <td className={`py-2 pr-4 font-medium ${darkMode ? "text-slate-100" : "text-slate-800"}`}>{row.email}</td>
                                        <td className="py-2 pr-4">{row.trials}</td>
                                        <td className="py-2 pr-4">{row.correct}</td>
                                        <td className="py-2 pr-4">{row.accuracy}%</td>
                                        <td className="py-2 pr-4">{row.meanConfidence}%</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </section>

                {/* Two-column layout */}
                <section className="grid lg:grid-cols-2 gap-6">
                    {/* Modality chart */}
                    <div className={`rounded-2xl p-6 shadow-md border ${darkMode ? "bg-slate-800 border-slate-700" : "bg-white border-slate-200"}`}>
                        <div className="flex items-center justify-between mb-4">
                            <h2 className="text-lg font-semibold">Accuracy by Modality</h2>
                            <span className={`text-sm ${darkMode ? "text-slate-400" : "text-slate-500"}`}>Live data</span>
                        </div>
                        <div className="space-y-4">
                            {modalityBreakdown.map((m) => (
                                <div key={m.name}>
                                    <div className="flex justify-between text-sm font-medium mb-1">
                                        <span className={darkMode ? "text-slate-100" : "text-slate-800"}>{m.name}</span>
                                        <span className={darkMode ? "text-slate-300" : "text-slate-600"}>{m.accuracy}%</span>
                                    </div>
                                    <div className={`h-3 rounded-full overflow-hidden ${darkMode ? "bg-slate-700" : "bg-slate-100"}`}>
                                        <div
                                            className="h-full bg-gradient-to-r from-indigo-500 to-emerald-500"
                                            style={{ width: `${m.accuracy}%` }}
                                        />
                                    </div>
                                    <p className={`text-xs mt-1 ${darkMode ? "text-slate-400" : "text-slate-500"}`}>{m.trials} trials</p>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Category table */}
                    <div className={`rounded-2xl p-6 shadow-md border ${darkMode ? "bg-slate-800 border-slate-700" : "bg-white border-slate-200"}`}>
                        <div className="flex items-center justify-between mb-4">
                            <h2 className="text-lg font-semibold">Category Comparison</h2>
                            <span className={`text-sm ${darkMode ? "text-slate-400" : "text-slate-500"}`}>Live data</span>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="min-w-full text-sm">
                                <thead>
                                    <tr className={`text-left ${darkMode ? "text-slate-300" : "text-slate-500"} border-b ${darkMode ? "border-slate-700" : "border-slate-200"}`}>
                                        <th className="py-2 pr-4">Category</th>
                                        <th className="py-2 pr-4">Accuracy</th>
                                        <th className="py-2 pr-4">Mean Confidence</th>
                                        <th className="py-2 pr-4">Trials</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {categoryTable.map((row) => (
                                        <tr key={row.category} className={`border-b last:border-b-0 ${darkMode ? "border-slate-700" : "border-slate-200"}`}>
                                            <td className={`py-2 pr-4 font-medium ${darkMode ? "text-slate-100" : "text-slate-800"}`}>{row.category}</td>
                                            <td className="py-2 pr-4">{row.accuracy}%</td>
                                            <td className="py-2 pr-4">{row.meanConfidence}%</td>
                                            <td className="py-2 pr-4">{row.trials}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </section>

                {/* Confidence calibration */}
                <section className={`rounded-2xl p-6 shadow-md border ${darkMode ? "bg-slate-800 border-slate-700" : "bg-white border-slate-200"}`}>
                    <div className="flex items-center justify-between mb-3">
                        <h2 className="text-lg font-semibold">Confidence Calibration (deciles)</h2>
                        <span className="text-sm text-slate-500">Live data</span>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="min-w-full text-sm">
                            <thead>
                                <tr className={`text-left ${darkMode ? "text-slate-300" : "text-slate-500"} border-b ${darkMode ? "border-slate-700" : "border-slate-200"}`}>
                                    <th className="py-2 pr-4">Bucket</th>
                                    <th className="py-2 pr-4">Avg Confidence</th>
                                    <th className="py-2 pr-4">Actual Accuracy</th>
                                    <th className="py-2 pr-4">Trials</th>
                                </tr>
                            </thead>
                            <tbody>
                                {calibration.map((b) => (
                                    <tr key={b.bucket} className={`border-b last:border-b-0 ${darkMode ? "border-slate-700" : "border-slate-200"}`}>
                                        <td className="py-2 pr-4 font-medium">Decile {b.bucket}</td>
                                        <td className="py-2 pr-4">{b.avgConf}%</td>
                                        <td className="py-2 pr-4">{b.acc}%</td>
                                        <td className="py-2 pr-4">{b.n}</td>
                                    </tr>
                                ))}
                                {!calibration.length && (
                                    <tr>
                                        <td colSpan={4} className="py-3 text-center text-slate-500">
                                            No confidence data yet.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </section>

                {/* Learning/fatigue */}
                <section className={`rounded-2xl p-6 shadow-md border ${darkMode ? "bg-slate-800 border-slate-700" : "bg-white border-slate-200"}`}>
                    <div className="flex items-center justify-between mb-3">
                        <h2 className="text-lg font-semibold">Accuracy by Trial Quartile</h2>
                        <span className={`text-sm ${darkMode ? "text-slate-400" : "text-slate-500"}`}>Live data</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        {quartiles.map((q) => (
                            <div
                                key={q.label}
                                className={`rounded-xl border p-4 text-center ${
                                    darkMode
                                        ? "border-slate-700 bg-slate-800 text-slate-100"
                                        : "border-slate-200 bg-slate-50 text-slate-900"
                                }`}
                            >
                                <p className={`text-xs uppercase tracking-wide ${darkMode ? "text-slate-400" : "text-slate-500"}`}>{q.label}</p>
                                <p className="text-2xl font-bold">{q.accuracy}%</p>
                                <p className={`text-[11px] ${darkMode ? "text-slate-400" : "text-slate-500"}`}>{q.n} trials</p>
                            </div>
                        ))}
                        {!quartiles.length && (
                            <div className="col-span-4 text-center text-slate-500">No trial data.</div>
                        )}
                    </div>
                </section>

                {/* Error breakdown */}
                <section className={`rounded-2xl p-6 shadow-md border ${darkMode ? "bg-slate-800 border-slate-700" : "bg-white border-slate-200"}`}>
                    <div className="flex items-center justify-between mb-3">
                        <h2 className="text-lg font-semibold">False Positives / Negatives by Modality</h2>
                        <span className={`text-sm ${darkMode ? "text-slate-400" : "text-slate-500"}`}>Live data</span>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="min-w-full text-sm">
                            <thead>
                                <tr className={`text-left ${darkMode ? "text-slate-300" : "text-slate-500"} border-b ${darkMode ? "border-slate-700" : "border-slate-200"}`}>
                                    <th className="py-2 pr-4">Modality</th>
                                    <th className="py-2 pr-4">FP</th>
                                    <th className="py-2 pr-4">FN</th>
                                    <th className="py-2 pr-4">FP Rate</th>
                                    <th className="py-2 pr-4">FN Rate</th>
                                    <th className="py-2 pr-4">Trials</th>
                                </tr>
                            </thead>
                            <tbody>
                                {errorBreakdown.map((m) => (
                                    <tr key={m.modality} className={`border-b last:border-b-0 ${darkMode ? "border-slate-700" : "border-slate-200"}`}>
                                        <td className={`py-2 pr-4 font-medium ${darkMode ? "text-slate-100" : "text-slate-800"}`}>{m.modality}</td>
                                        <td className="py-2 pr-4">{m.fp}</td>
                                        <td className="py-2 pr-4">{m.fn}</td>
                                        <td className="py-2 pr-4">{m.fpRate}%</td>
                                        <td className="py-2 pr-4">{m.fnRate}%</td>
                                        <td className="py-2 pr-4">{m.total}</td>
                                    </tr>
                                ))}
                                {!errorBreakdown.length && (
                                    <tr>
                                        <td colSpan={6} className="py-3 text-center text-slate-500">
                                            No trials yet.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </section>

                {/* Demographic factors */}
                <section className={`rounded-2xl p-6 shadow-md border space-y-4 ${darkMode ? "bg-slate-800 border-slate-700" : "bg-white border-slate-200"}`}>
                    <div className="flex items-center justify-between">
                        <h2 className="text-lg font-semibold">Accuracy by Demographic Factors</h2>
                        <span className={`text-sm ${darkMode ? "text-slate-400" : "text-slate-500"}`}>Live data</span>
                    </div>
                    {[
                        { key: "age_band", label: "Age Band" },
                        { key: "education", label: "Education" },
                        { key: "ai_exposure", label: "AI Exposure" },
                        { key: "digital_literacy", label: "Digital Literacy" },
                    ].map(({ key, label }) => {
                        const rows = accuracyByFactor[key] || [];
                        return (
                            <div key={key}>
                                <h3 className={`text-sm font-semibold mb-1 ${darkMode ? "text-slate-200" : "text-slate-700"}`}>{label}</h3>
                                <div className="overflow-x-auto">
                                    <table className="min-w-full text-sm">
                                        <thead>
                                            <tr className={`text-left ${darkMode ? "text-slate-300" : "text-slate-500"} border-b ${darkMode ? "border-slate-700" : "border-slate-200"}`}>
                                                <th className="py-2 pr-4">Group</th>
                                                <th className="py-2 pr-4">Accuracy</th>
                                                <th className="py-2 pr-4">Trials</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {rows.map((r) => (
                                                <tr key={r.group} className={`border-b last:border-b-0 ${darkMode ? "border-slate-700" : "border-slate-200"}`}>
                                                    <td className={`py-2 pr-4 font-medium ${darkMode ? "text-slate-100" : "text-slate-800"}`}>{r.group}</td>
                                                    <td className="py-2 pr-4">{r.accuracy}%</td>
                                                    <td className="py-2 pr-4">{r.n}</td>
                                                </tr>
                                            ))}
                                            {!rows.length && (
                                                <tr>
                                                    <td colSpan={3} className={`py-3 text-center ${darkMode ? "text-slate-400" : "text-slate-500"}`}>
                                                        No data for this factor.
                                                    </td>
                                                </tr>
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        );
                    })}
                </section>
            </div>
        </main>
    );
}
