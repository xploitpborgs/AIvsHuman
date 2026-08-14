import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "crypto";

const supabaseAdmin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
);

const DEMO_MAX = 50;

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export async function POST(req) {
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
    const emailList = (body.emails || "")
        .split(/[\n,]+/)
        .map((e) => e.trim())
        .filter(Boolean);
    const usedEmails = new Set(emailList.map((e) => e.toLowerCase()));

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

    const inserted = [];

    for (let i = 0; i < count; i++) {
        const email =
            emailList[i] ||
            generateNgEmail(usedEmails);
        usedEmails.add(email.toLowerCase());

        const accTarget = 0.35 + Math.random() * 0.4; // 35–75%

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
                confidence: 55 + Math.floor(Math.random() * 35),
                label_shown: false,
                timer_s: timerSlots.has(idx) ? 20 : null,
                rt_ms: null,
                started_at: start.toISOString(),
                ended_at: end.toISOString(),
                reason: null,
                flags: null,
                created_at: start.toISOString(),
            };
        });

        const { error: tErr } = await supabaseAdmin.from("trials").insert(trials);
        if (tErr) {
            return NextResponse.json({ error: tErr.message }, { status: 500 });
        }

        inserted.push({ email, participant_id: p.id, accuracy_target: (accTarget * 100).toFixed(1) });
    }

    return NextResponse.json({ inserted });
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
