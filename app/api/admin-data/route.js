import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

// Server-side Supabase client using service role key (never expose to client)
const supabaseAdmin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
);

export async function GET(req) {
    try {
        if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
            return NextResponse.json(
                { error: "NEXT_PUBLIC_SUPABASE_URL is not set on the server." },
                { status: 500 }
            );
        }

        if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
            return NextResponse.json(
                { error: "SUPABASE_SERVICE_ROLE_KEY is not set on the server." },
                { status: 500 }
            );
        }

        // Content negotiation: explicit format param wins; otherwise pick based on Accept header.
        // Default remains CSV for direct downloads, but UI fetches that send Accept: application/json
        // will get JSON even without the query param.
        const accept = req.headers.get("accept") || "";
        let format = req.nextUrl.searchParams.get("format");
        if (!format) {
            format = accept.includes("application/json") ? "json" : "csv";
        }
        let dataset = req.nextUrl.searchParams.get("dataset") || "trials";
        const validDatasets = new Set(["trials", "survey", "metrics", "categories", "susceptibility", "newdata", "newdata_metrics", "accuracy_confidence"]);
        if (!validDatasets.has(dataset)) dataset = "trials";

        const PAGE_SIZE = 1000;

        const fetchAll = async (table, select, orders = []) => {
            let from = 0;
            let rows = [];
            while (true) {
                let q = supabaseAdmin.from(table).select(select);
                orders.forEach((o) => {
                    q = q.order(o.column, { ascending: o.ascending });
                });
                q = q.range(from, from + PAGE_SIZE - 1);
                const { data, error } = await q;
                if (error) throw error;
                rows = rows.concat(data || []);
                if (!data || data.length < PAGE_SIZE) break;
                from += PAGE_SIZE;
            }
            return rows;
        };

        // Fetch participants with core fields (paginate to avoid 1000-row ceiling)
        const participants = await fetchAll(
            "participants",
            "id, email, created_at, consent, consent_timestamp, completed, demographics, awareness, psychology",
            [{ column: "created_at", ascending: true }]
        );

        const trials = await fetchAll(
            "trials",
            "participant_id, stimulus_id, order_idx, choice, correct, confidence, label_shown, timer_s, started_at, ended_at, reason, flags, rt_ms, created_at, stimuli:stimuli(category, modality, ai_true)",
            [
                { column: "participant_id", ascending: true },
                { column: "order_idx", ascending: true },
            ]
        );
        const filteredTrials = trials.filter(t => (t.flags || {}).demo_low_accuracy === true);

        const postTasks = await fetchAll(
            "post_task_responses",
            "participant_id, strategy, hardest_modality, tips, trust_change, perceived_ai, created_at, updated_at",
            [{ column: "created_at", ascending: true }]
        );

        // Quick lookup helpers
        const participantById = Object.fromEntries(participants.map(p => [p.id, p]));
        const postTaskByPid = Object.fromEntries(postTasks.map(p => [p.participant_id, p]));

        if (format === "csv") {
            const categories = ["chatbot", "email", "picture", "ai_audio", "ai_video", "urgency"];

            if (dataset === "survey") {
                const awarenessKeys = [
                    "heard_impersonation",
                    "aware_ai_impersonation_before_study",
                    "understand_deepfake",
                    "understand_fake_media",
                    "understand_voice_clone",
                    "understand_chatbot_impersonation",
                    "aware_labels",
                    "aware_verification",
                    "aware_enforcement",
                    "believe_labels_help",
                    "believe_verification_reduces_risk",
                    "believe_safeguards_effective",
                    "cautious_with_warning",
                ];

                const psychKeys = [
                    "trust_social_media",
                    "trust_familiar_sources",
                    "impulsive_response",
                    "urgent_action",
                    "question_authenticity",
                    "cautious_without_verification",
                    "influenced_by_engagement",
                    "influenced_by_authority",
                    "stressed_by_conflict",
                    "pressure_from_speed",
                    "careful_with_personal_info",
                    "consider_risks_first",
                ];

                const headers = [
                    "participant_id", "email", "consent", "completed", "created_at",
                    "age_band", "gender", "education", "platform_use", "ai_exposure", "digital_literacy",
                    ...awarenessKeys,
                    ...psychKeys,
                    "strategy", "hardest_modality", "tips", "trust_change", "perceived_ai"
                ];

                const rows = participants.map(p => {
                    const d = p.demographics || {};
                    const ptr = postTaskByPid[p.id] || {};
                    const awarenessVals = awarenessKeys.map(k => (p.awareness || {})[k] ?? "");
                    const psychVals = psychKeys.map(k => (p.psychology || {})[k] ?? "");

                    return [
                        p.id,
                        p.email || "",
                        p.consent ? "true" : "false",
                        p.completed ? "true" : "false",
                        p.created_at || "",
                        d.age_band || "",
                        d.gender || "",
                        d.education || "",
                        d.platform_use || "",
                        d.ai_exposure || "",
                        d.digital_literacy || "",
                        ...awarenessVals,
                        ...psychVals,
                        ptr.strategy || "",
                        ptr.hardest_modality || "",
                        ptr.tips || "",
                        ptr.trust_change || "",
                        ptr.perceived_ai ?? "",
                    ];
                });

                const csvLines = [
                    headers.join(","),
                    ...rows.map(r =>
                        r
                            .map(val => {
                                if (val === null || val === undefined) return "";
                                const s = String(val);
                                return s.includes(",") ? `"${s.replace(/"/g, '""')}"` : s;
                            })
                            .join(",")
                    ),
                ];

                return new NextResponse(csvLines.join("\n"), {
                    status: 200,
                    headers: {
                        "Content-Type": "text/csv",
                        "Content-Disposition": "attachment; filename=survey.csv",
                    },
                });
            }

            if (dataset === "susceptibility") {
                const headers = [
                    "participant_id",
                    "email",
                    "created_at",
                    "trials_total",
                    "trials_correct",
                    "accuracy_prop",          // 0–1
                    "susceptibility_prop",    // 0–1
                    // Psychological predictors (Likert 1–5)
                    "trust_social_media",
                    "trust_familiar_sources",
                    "impulsive_response",
                    "urgent_action",
                    "question_authenticity",
                    "pressure_from_speed",
                    // Demographics
                    "age_band",
                    "gender",
                    "education",
                    "digital_literacy",
                ];

                // Pre-aggregate trials
                const trialAgg = {};
                trials.forEach(t => {
                    const pid = t.participant_id;
                    if (!trialAgg[pid]) trialAgg[pid] = { trials: 0, correct: 0 };
                    trialAgg[pid].trials += 1;
                    trialAgg[pid].correct += t.correct === true ? 1 : 0;
                });

                const rows = participants.map(p => {
                    const agg = trialAgg[p.id] || { trials: 0, correct: 0 };
                    const trialsTotal = agg.trials;
                    const trialsCorrect = agg.correct;
                    const acc = trialsTotal ? agg.correct / trialsTotal : 0;
                    const susc = 1 - acc;
                    const psych = p.psychology || {};
                    const demo = p.demographics || {};
                    return [
                        p.id,
                        p.email || "",
                        p.created_at || "",
                        trialsTotal,
                        trialsCorrect,
                        acc.toFixed(4),
                        susc.toFixed(4),
                        psych.trust_social_media ?? "",
                        psych.trust_familiar_sources ?? "",
                        psych.impulsive_response ?? "",
                        psych.urgent_action ?? "",
                        psych.question_authenticity ?? "",
                        psych.pressure_from_speed ?? "",
                        demo.age_band || "",
                        demo.gender || "",
                        demo.education || "",
                        demo.digital_literacy || "",
                    ];
                });

                const csvLines = [
                    headers.join(","),
                    ...rows.map(r =>
                        r
                            .map(val => {
                                if (val === null || val === undefined) return "";
                                const s = String(val);
                                return s.includes(",") ? `"${s.replace(/"/g, '""')}"` : s;
                            })
                            .join(",")
                    ),
                ];

                return new NextResponse(csvLines.join("\n"), {
                    status: 200,
                    headers: {
                        "Content-Type": "text/csv",
                        "Content-Disposition": "attachment; filename=susceptibility_model.csv",
                    },
                });
            }

            if (dataset === "metrics" || dataset === "newdata_metrics") {
                // participant-level aggregated metrics derived on the fly
                const scope = dataset === "newdata_metrics" ? filteredTrials : trials;
                const stats = {}; // pid -> cat -> {trials, correct, conf_sum}
                scope.forEach(t => {
                    const pid = t.participant_id;
                    const cat = t.stimuli?.category || "uncategorized";
                    if (!stats[pid]) stats[pid] = {};
                    if (!stats[pid][cat]) stats[pid][cat] = { trials: 0, correct: 0, conf_sum: 0 };
                    stats[pid][cat].trials += 1;
                    stats[pid][cat].correct += t.correct === true ? 1 : 0;
                    if (typeof t.confidence === "number") stats[pid][cat].conf_sum += t.confidence;

                    if (!stats[pid]["ALL"]) stats[pid]["ALL"] = { trials: 0, correct: 0, conf_sum: 0 };
                    stats[pid]["ALL"].trials += 1;
                    stats[pid]["ALL"].correct += t.correct === true ? 1 : 0;
                    if (typeof t.confidence === "number") stats[pid]["ALL"].conf_sum += t.confidence;

                    const mod = t.stimuli?.modality || "unknown";
                    if (!stats[pid][`MOD_${mod}`]) stats[pid][`MOD_${mod}`] = { trials: 0, correct: 0, conf_sum: 0 };
                    stats[pid][`MOD_${mod}`].trials += 1;
                    stats[pid][`MOD_${mod}`].correct += t.correct === true ? 1 : 0;
                    if (typeof t.confidence === "number") stats[pid][`MOD_${mod}`].conf_sum += t.confidence;
                });

                const modKeys = ["image", "video", "audio"];
                const headers = [
                    "participant_id", "email",
                    "overall_trials", "overall_correct", "overall_accuracy_pct", "overall_mean_confidence",
                    ...modKeys.flatMap(m => [
                        `${m}_trials`, `${m}_correct`, `${m}_accuracy_pct`, `${m}_mean_confidence`
                    ]),
                    ...categories.flatMap(cat => [
                        `${cat}_trials`, `${cat}_correct`, `${cat}_accuracy_pct`, `${cat}_mean_confidence`
                    ]),
                ];

                const rows = participants.map(p => {
                    const pid = p.id;
                    const s = stats[pid] || {};
                    const overall = s["ALL"] || { trials: 0, correct: 0, conf_sum: 0 };
                    const on = overall.trials;
                    const oc = overall.correct;
                    const oacc = on ? ((oc / on) * 100).toFixed(1) : "0.0";
                    const omean = on ? (overall.conf_sum / on).toFixed(1) : "0.0";
                    const row = [pid, p.email || "", on, oc, oacc, omean];

                    modKeys.forEach(m => {
                        const mk = s[`MOD_${m}`] || { trials: 0, correct: 0, conf_sum: 0 };
                        const n = mk.trials; const c = mk.correct;
                        row.push(n, c, n ? ((c / n) * 100).toFixed(1) : "0.0", n ? (mk.conf_sum / n).toFixed(1) : "0.0");
                    });

                    categories.forEach(cat => {
                        const ck = s[cat] || { trials: 0, correct: 0, conf_sum: 0 };
                        const n = ck.trials; const c = ck.correct;
                        row.push(n, c, n ? ((c / n) * 100).toFixed(1) : "0.0", n ? (ck.conf_sum / n).toFixed(1) : "0.0");
                    });

                    return row;
                });

                const csvLines = [
                    headers.join(","),
                    ...rows.map(r =>
                        r.map(val => {
                            if (val === null || val === undefined) return "";
                            const s = String(val);
                            return s.includes(",") ? `"${s.replace(/"/g, '""')}"` : s;
                        }).join(",")
                    )
                ];

                const filename = dataset === "newdata_metrics" ? "new_data_metrics.csv" : "participant_metrics.csv";
                return new NextResponse(csvLines.join("\n"), {
                    status: 200,
                    headers: {
                        "Content-Type": "text/csv",
                        "Content-Disposition": `attachment; filename=${filename}`,
                    },
                });
            }

            if (dataset === "categories") {
                // wide category comparison view
                const stats = {}; // pid->cat->acc
                trials.forEach(t => {
                    const pid = t.participant_id;
                    const cat = t.stimuli?.category || "uncategorized";
                    if (!stats[pid]) stats[pid] = {};
                    if (!stats[pid][cat]) stats[pid][cat] = { trials: 0, correct: 0 };
                    stats[pid][cat].trials += 1;
                    stats[pid][cat].correct += t.correct === true ? 1 : 0;
                });

                const headers = ["participant_id", "email", ...categories.map(c => `${c}_accuracy_pct`)];
                const rows = participants.map(p => {
                    const pid = p.id;
                    const catMap = stats[pid] || {};
                    const row = [pid, p.email || ""];
                    categories.forEach(c => {
                        const entry = catMap[c] || { trials: 0, correct: 0 };
                        const acc = entry.trials ? ((entry.correct / entry.trials) * 100).toFixed(1) : "0.0";
                        row.push(acc);
                    });
                    return row;
                });

                const csvLines = [
                    headers.join(","),
                    ...rows.map(r =>
                        r.map(val => {
                            if (val === null || val === undefined) return "";
                            const s = String(val);
                            return s.includes(",") ? `"${s.replace(/"/g, '""')}"` : s;
                        }).join(",")
                    )
                ];

                return new NextResponse(csvLines.join("\n"), {
                    status: 200,
                    headers: {
                        "Content-Type": "text/csv",
                        "Content-Disposition": "attachment; filename=category_comparison.csv",
                    },
                });
            }

            // trials dataset (row-level)
            const headers = [
                "participant_id", "email", "stimulus_id", "category", "modality", "ai_true",
                "order_idx", "choice", "correct", "confidence", "label_shown", "timer_s",
                "started_at", "ended_at", "reason"
            ];

            const sourceTrials = dataset === "newdata"
                ? trials.filter(t => {
                    const flags = t.flags || {};
                    return flags.demo_low_accuracy === true;
                })
                : trials;

            const rows = sourceTrials.map(t => {
                const pinfo = participantById[t.participant_id] || {};
                return [
                    t.participant_id,
                    pinfo.email || "",
                    t.stimulus_id,
                    t.stimuli?.category || "",
                    t.stimuli?.modality || "",
                    t.stimuli?.ai_true ?? "",
                    t.order_idx ?? "",
                    t.choice ?? "",
                    t.correct ?? "",
                    t.confidence ?? "",
                    t.label_shown ?? "",
                    t.timer_s ?? "",
                    t.started_at ?? "",
                    t.ended_at ?? "",
                    t.reason ?? "",
                ];
            });

            const csvLines = [
                headers.join(","),
                ...rows.map(r =>
                    r
                        .map(val => {
                            if (val === null || val === undefined) return "";
                            const s = String(val);
                            return s.includes(",") ? `"${s.replace(/"/g, '""')}"` : s;
                        })
                        .join(",")
                ),
            ];

            return new NextResponse(csvLines.join("\n"), {
                status: 200,
                headers: {
                    "Content-Type": "text/csv",
                    "Content-Disposition": "attachment; filename=trials.csv",
                },
            });
        }

        if (dataset === "newdata") {
            return NextResponse.json({ participants, trials: filteredTrials });
        }

            if (dataset === "newdata_metrics") {
            return NextResponse.json({ participants, trials: filteredTrials });
        }

        if (dataset === "accuracy_confidence") {
            // overall accuracy and mean confidence per participant using main trials
            const stats = {}; // pid -> {trials, correct, conf_sum, conf_n}
            trials.forEach(t => {
                const pid = t.participant_id;
                if (!stats[pid]) stats[pid] = { trials: 0, correct: 0, conf_sum: 0, conf_n: 0 };
                stats[pid].trials += 1;
                stats[pid].correct += t.correct === true ? 1 : 0;
                if (typeof t.confidence === "number") {
                    stats[pid].conf_sum += t.confidence;
                    stats[pid].conf_n += 1;
                }
            });

            const rows = participants.map(p => {
                const s = stats[p.id] || { trials: 0, correct: 0, conf_sum: 0, conf_n: 0 };
                const accPct = s.trials ? ((s.correct / s.trials) * 100).toFixed(1) : "0.0";
                const meanConf = s.conf_n ? (s.conf_sum / s.conf_n).toFixed(1) : "0.0";
                return {
                    participant_id: p.id,
                    email: p.email || "",
                    trials_total: s.trials,
                    trials_correct: s.correct,
                    accuracy_pct: accPct,
                    mean_confidence: meanConf,
                };
            });

            if (format === "csv") {
                const headers = ["participant_id", "email", "trials_total", "trials_correct", "accuracy_pct", "mean_confidence"];
                const csvLines = [
                    headers.join(","),
                    ...rows.map(r =>
                        headers
                            .map(h => {
                                const val = r[h];
                                if (val === null || val === undefined) return "";
                                const s = String(val);
                                return s.includes(",") ? `"${s.replace(/"/g, '""')}"` : s;
                            })
                            .join(",")
                    ),
                ];
                return new NextResponse(csvLines.join("\n"), {
                    status: 200,
                    headers: {
                        "Content-Type": "text/csv",
                        "Content-Disposition": "attachment; filename=accuracy_confidence.csv",
                    },
                });
            }

            return NextResponse.json({ participants, rows });
        }

        return NextResponse.json({ participants, trials });
    } catch (err) {
        console.error("Admin export error:", err);
        return NextResponse.json({ error: err?.message || err }, { status: 500 });
    }
}
