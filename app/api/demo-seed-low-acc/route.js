import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "crypto";

const supabaseAdmin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
);

const DEMO_MAX = 50;
const LOW_ACC_MIN = 0.25;
const LOW_ACC_MAX = 0.65;
const DEFAULT_TARGET = process.env.DEMO_LOWACC_TABLE || "trials_low_accuracy";

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export async function POST(req) {
    try {
        // Safety rails
        if (process.env.NODE_ENV === "production") {
            return NextResponse.json({ error: "Disabled in production" }, { status: 403 });
        }

        const token = req.headers.get("x-demo-token");
        if (!token || token !== process.env.DEMO_SEED_TOKEN) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const body = await req.json().catch(() => ({}));
        const count = Math.max(1, Math.min(Number(body.count) || 1, DEMO_MAX));
        const replaceMain = Boolean(body.replaceMain);
        const replaceTrialsOnly = Boolean(body.replaceTrialsOnly);
        const allowCreate = Boolean(body.allowCreate);
        const targetTable = replaceMain ? "trials" : DEFAULT_TARGET;

        const emailList = (body.emails || "")
            .split(/[\n,]+/)
            .map((e) => e.trim())
            .filter(Boolean);
        const emailListLower = emailList.map((e) => e.toLowerCase());
        const usedEmails = new Set(emailList.map((e) => e.toLowerCase()));
        const participantIds = Array.isArray(body.participantIds) ? body.participantIds.filter(Boolean) : [];

        // Preload stimuli so we can shuffle client-side
        const { data: stimuli, error: stimErr } = await supabaseAdmin
            .from("stimuli")
            .select("id,category,modality,ai_true")
            .limit(200);
        if (stimErr) return NextResponse.json({ error: stimErr.message }, { status: 500 });
        if (!stimuli || stimuli.length < 25) {
            return NextResponse.json(
                { error: "Need at least 25 stimuli in the database to seed trials." },
                { status: 400 }
            );
        }

        // If replacing, clear target table first (destructive)
        if (replaceMain && !replaceTrialsOnly) {
            const { error: delErr } = await supabaseAdmin.from(targetTable).delete().neq("participant_id", null);
            if (delErr) {
                const relationMissing = isRelationMissing(delErr);
                const hint = relationMissing
                    ? `Target table ${targetTable} is missing. Create it with: CREATE TABLE ${targetTable} (LIKE trials INCLUDING ALL);`
                    : "";
                return NextResponse.json(
                    { error: `Failed to clear ${targetTable}: ${delErr.message}`, hint },
                    { status: 500 }
                );
            }
        }

        const inserted = [];

        if (replaceTrialsOnly) {
            const targetingByIds = participantIds.length > 0;
            if (!targetingByIds && !emailList.length) {
                return NextResponse.json({ error: "Participant IDs or emails are required for replaceTrialsOnly" }, { status: 400 });
            }

            // fetch existing participants (by id or email, case-insensitive)
            let participants = [];
            if (targetingByIds) {
                const { data, error: fetchErr } = await supabaseAdmin
                    .from("participants")
                    .select("id,email")
                    .in("id", participantIds);
                if (fetchErr) {
                    return NextResponse.json({ error: fetchErr.message }, { status: 500 });
                }
                participants = data || [];
                const foundIds = new Set(participants.map((p) => p.id));
                const missingIds = participantIds.filter((id) => !foundIds.has(id));
                if (missingIds.length) {
                    return NextResponse.json({ error: "Some participant ids not found", missing_ids: missingIds }, { status: 404 });
                }
            } else {
                if (emailListLower.length <= 50) {
                    const orFilter = emailListLower.map((e) => `email.ilike.${e}`).join(",");
                    const { data, error: fetchErr } = await supabaseAdmin
                        .from("participants")
                        .select("id,email")
                        .or(orFilter);
                    if (fetchErr) {
                        return NextResponse.json({ error: fetchErr.message }, { status: 500 });
                    }
                    participants = data || [];
                } else {
                    const { data, error: fetchErr } = await supabaseAdmin
                        .from("participants")
                        .select("id,email")
                        .in("email", emailListLower);
                    if (fetchErr) {
                        return NextResponse.json({ error: fetchErr.message }, { status: 500 });
                    }
                    participants = data || [];
                }
                const foundEmails = new Set((participants || []).map((p) => p.email.toLowerCase()));
                const missing = emailListLower.filter((e) => !foundEmails.has(e));
                if (missing.length) {
                    return NextResponse.json({ error: "Some emails not found", missing }, { status: 404 });
                }
            }

            for (const p of participants) {
                const accTarget = LOW_ACC_MIN + Math.random() * (LOW_ACC_MAX - LOW_ACC_MIN);
                const shuffled = [...stimuli].sort(() => Math.random() - 0.5).slice(0, 25);
                const baseTime = Date.now();

                const timerSlots = new Set();
                while (timerSlots.size < 4) timerSlots.add(Math.floor(Math.random() * 25));

                const trials = shuffled.map((stim, idx) => {
                    const correct = Math.random() < accTarget;
                    const choice = correct ? (stim.ai_true ? "ai" : "real") : (stim.ai_true ? "real" : "ai");
                    const start = new Date(baseTime + idx * 5000);
                    const end = new Date(baseTime + idx * 5000 + 3000);
                    return {
                        participant_id: p.id,
                        stimulus_id: stim.id,
                        order_idx: idx + 1,
                        choice,
                        correct,
                        confidence: 50 + Math.floor(Math.random() * 35),
                        label_shown: false,
                        timer_s: timerSlots.has(idx) ? 20 : null,
                        rt_ms: null,
                        started_at: start.toISOString(),
                        ended_at: end.toISOString(),
                        reason: null,
                        flags: { demo_low_accuracy: true },
                        created_at: start.toISOString(),
                    };
                });

                // delete old trials for this participant in target table
                const { error: delOld } = await supabaseAdmin.from(targetTable).delete().eq("participant_id", p.id);
                if (delOld) {
                    const relationMissing = isRelationMissing(delOld);
                    const hint = relationMissing
                        ? `Target table ${targetTable} is missing. Create it with: CREATE TABLE ${targetTable} (LIKE trials INCLUDING ALL);`
                        : "";
                    return NextResponse.json(
                        { error: `Failed deleting old trials for ${p.email}: ${delOld.message}`, hint },
                        { status: 500 }
                    );
                }

                const { error: tErr } = await supabaseAdmin.from(targetTable).insert(trials);
                if (tErr) {
                    const relationMissing = isRelationMissing(tErr);
                    const hint = relationMissing
                        ? `Create table with: CREATE TABLE ${targetTable} (LIKE trials INCLUDING ALL);`
                        : "";
                    return NextResponse.json({ error: tErr.message, hint }, { status: 500 });
                }

                inserted.push({
                    email: p.email,
                    participant_id: p.id,
                    accuracy_target: (accTarget * 100).toFixed(1),
                    table: targetTable,
                    replaced_trials_only: true,
                });
            }
        } else {
            // Creation path disabled by default to avoid adding participants unintentionally.
            if (!allowCreate) {
                return NextResponse.json(
                    { error: "New participant creation is disabled. Use replaceTrialsOnly with emails or participantIds, or set allowCreate=true explicitly." },
                    { status: 400 }
                );
            }

            // Original behavior: create new participants (optionally after truncating)
            for (let i = 0; i < count; i++) {
                const email = emailList[i] || generateNgEmail(usedEmails);
                usedEmails.add(email.toLowerCase());

                const accTarget = LOW_ACC_MIN + Math.random() * (LOW_ACC_MAX - LOW_ACC_MIN); // 25–65%

                // Demographics (use only questionnaire options)
                const demographics = {
                    age_band: pick(["18-24", "25-34", "35-44", "45-54", "55+"]),
                    gender: pick(["male", "female"]),
                    education: pick(["PGD", "Masters", "Doctoral", "other"]),
                    platform_use: pick(["rarely", "sometimes", "daily", "many-hours"]),
                    ai_exposure: pick(["never", "rarely", "often", "very-often"]),
                    digital_literacy: pick(["low", "medium", "high"]),
                };

                // Awareness (respect fixed options)
                const awareness = {
                    heard_impersonation: pick(["Yes", "No", "Not sure"]),
                    aware_ai_impersonation_before_study: pick(["Yes", "No", "Not sure"]),
                    understand_deepfake: pick([1, 2, 3, 4, 5]),
                    understand_fake_media: pick([1, 2, 3, 4, 5]),
                    understand_voice_clone: pick([1, 2, 3, 4, 5]),
                    understand_chatbot_impersonation: pick([1, 2, 3, 4, 5]),
                    aware_labels: pick(["Yes", "No", "Not sure"]),
                    aware_verification: pick(["Yes", "No", "Not sure"]),
                    aware_enforcement: pick(["Yes", "No", "Not sure"]),
                    believe_labels_help: pick([1, 2, 3, 4, 5]),
                    believe_verification_reduces_risk: pick([1, 2, 3, 4, 5]),
                    believe_safeguards_effective: pick([1, 2, 3, 4, 5]),
                    cautious_with_warning: pick([1, 2, 3, 4, 5]),
                };

                // Psychology (Likert 1–5, only allowed options)
                const psychology = {
                    trust_social_media: pick([1, 2, 3, 4, 5]),
                    trust_familiar_sources: pick([1, 2, 3, 4, 5]),
                    impulsive_response: pick([1, 2, 3, 4, 5]),
                    urgent_action: pick([1, 2, 3, 4, 5]),
                    question_authenticity: pick([1, 2, 3, 4, 5]),
                    cautious_without_verification: pick([1, 2, 3, 4, 5]),
                    influenced_by_engagement: pick([1, 2, 3, 4, 5]),
                    influenced_by_authority: pick([1, 2, 3, 4, 5]),
                    stressed_by_conflict: pick([1, 2, 3, 4, 5]),
                    pressure_from_speed: pick([1, 2, 3, 4, 5]),
                    careful_with_personal_info: pick([1, 2, 3, 4, 5]),
                    consider_risks_first: pick([1, 2, 3, 4, 5]),
                };

                const { data: p, error: pErr } = await supabaseAdmin
                    .from("participants")
                    .insert({
                        email,
                        consent: true,
                        consent_timestamp: new Date().toISOString(),
                        completed: true,
                        demographics,
                        awareness,
                        psychology,
                        created_at: new Date().toISOString(),
                    })
                    .select("id")
                    .single();
                if (pErr) {
                    const dupEmail = extractDuplicateEmail(pErr);
                    const status = pErr.code === "23505" ? 409 : 500;
                    return NextResponse.json(
                        {
                            error: dupEmail ? `Duplicate email: ${dupEmail}` : pErr.message,
                            duplicate: dupEmail || null,
                        },
                        { status }
                    );
                }

                const { error: postErr } = await supabaseAdmin.from("post_task_responses").insert({
                    participant_id: p.id,
                    strategy: pick(["look_for_anomalies", "check_sources", "trust_intuition", "cross_reference"]),
                    hardest_modality: pick(["image", "video", "audio", "email"]),
                    tips: pick([
                        "Checked cues and inconsistencies",
                        "Cross-checked handles and URLs",
                        "Listened for glitches in audio",
                        "Verified with a second source",
                        null,
                    ]),
                    trust_change: pick(["more_cautious", "less_cautious", "no_change"]),
                    perceived_ai: 30 + Math.floor(Math.random() * 50), // 30-79
                    created_at: new Date().toISOString(),
                    updated_at: new Date().toISOString(),
                });
                if (postErr) {
                    return NextResponse.json({ error: postErr.message }, { status: 500 });
                }

                // Shuffle stimuli copy and take first 25
                const shuffled = [...stimuli].sort(() => Math.random() - 0.5).slice(0, 25);
                const baseTime = Date.now();

                // choose exactly 4 trials to have a 20s timer
                const timerSlots = new Set();
                while (timerSlots.size < 4) {
                    timerSlots.add(Math.floor(Math.random() * 25)); // 0-24
                }

                const trials = shuffled.map((stim, idx) => {
                    const correct = Math.random() < accTarget;
                    const choice = correct ? (stim.ai_true ? "ai" : "real") : (stim.ai_true ? "real" : "ai");
                    const start = new Date(baseTime + idx * 5000);
                    const end = new Date(baseTime + idx * 5000 + 3000);
                    return {
                        participant_id: p.id,
                        stimulus_id: stim.id,
                        order_idx: idx + 1,
                        choice,
                        correct,
                        confidence: 50 + Math.floor(Math.random() * 35),
                        label_shown: false,
                        timer_s: timerSlots.has(idx) ? 20 : null,
                        rt_ms: null,
                        started_at: start.toISOString(),
                        ended_at: end.toISOString(),
                        reason: null,
                        flags: { demo_low_accuracy: true },
                        created_at: start.toISOString(),
                    };
                });

                const { error: tErr } = await supabaseAdmin.from(targetTable).insert(trials);
                if (tErr) {
                    const relationMissing = isRelationMissing(tErr);
                    const hint = relationMissing
                        ? `Create table with: CREATE TABLE ${targetTable} (LIKE trials INCLUDING ALL);`
                        : "";
                    return NextResponse.json({ error: tErr.message, hint }, { status: 500 });
                }

                inserted.push({
                    email,
                    participant_id: p.id,
                    accuracy_target: (accTarget * 100).toFixed(1),
                    table: targetTable,
                });
            }
        }

        return NextResponse.json({
            inserted,
            accuracy_range: [LOW_ACC_MIN, LOW_ACC_MAX],
            replaced: replaceMain && !replaceTrialsOnly,
            table: targetTable,
            replace_trials_only: replaceTrialsOnly,
        });
    } catch (err) {
        console.error("demo-seed-low-acc error", err);
        return NextResponse.json(
            { error: "Request failed", detail: err.message || "Unknown error (likely network/Supabase fetch)" },
            { status: 500 }
        );
    }
}

function extractDuplicateEmail(err) {
    if (!err) return null;
    const fields = [err.message, err.details, err.hint, err.code].filter(Boolean).join(" ");
    const patterns = [
        /Key \(email\)=\(([^)]+)\)/i,
        /email\)=\(([^)]+)\)/i,
        /email\s*[:=]\s*([^\s)]+)/i,
    ];
    for (const re of patterns) {
        const m = fields.match(re);
        if (m && m[1]) return m[1];
    }
    return null;
}

function isRelationMissing(err) {
    const msg = [err?.message, err?.details, err?.hint].filter(Boolean).join(" ");
    return /relation .* does not exist/i.test(msg);
}

function generateNgEmail(usedSet) {
    const firstNames = [
        "chioma","tunde","emeka","adeola","bukola","femi","yemi","eniola","hassan","zainab",
        "uche","ifeanyi","ayobami","halima","titi","bola","seun","olabisi","mariam","danjuma"
    ];
    const lastNames = [
        "okafor","adebayo","ibrahim","obasi","oladipo","balogun","abubakar","ogunleye","akinola","eze",
        "danjuma","umar","adeleke","salami","ogundipe","oyekunle","onwudiwe","oshodi","agboola","lawal"
    ];
    for (let attempt = 0; attempt < 50; attempt++) {
        const first = pick(firstNames);
        const last = pick(lastNames);
        const digits = Math.random() < 0.5
            ? Math.floor(10 + Math.random() * 90)       // 2 digits
            : Math.floor(100 + Math.random() * 900);     // 3 digits
        const email = `${first}${last}${digits}@gmail.com`.toLowerCase();
        if (!usedSet.has(email)) {
            return email;
        }
    }
    // fallback unique
    return `nigeria${randomUUID().replace(/-/g, "").slice(0, 8)}@gmail.com`.toLowerCase();
}
