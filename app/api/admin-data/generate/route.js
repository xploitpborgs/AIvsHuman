import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

// Use Service Role to bypass RLS for admin generation
const supabaseAdmin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
);

// --- HELPER FUNCTIONS ---

const getRandomInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const getRandomItem = (arr) => arr[Math.floor(Math.random() * arr.length)];
const shuffleArray = (array) => {
    let arr = [...array];
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
};

// Data Options for Generators
const DEMOGRAPHICS_OPTS = {
    age_band: ["18-24", "25-34", "35-44", "45-54", "55+"],
    gender: ["male", "female"],
    education: ["PGD", "Masters", "Doctoral", "other"],
    platform_use: ["rarely", "sometimes", "daily", "many-hours"],
    ai_exposure: ["never", "rarely", "often", "very-often"],
    digital_literacy: ["low", "medium", "high"],
};

const AWARENESS_OPTS = {
    yes_no: ["Yes", "No", "Not sure"],
    likert: [1, 2, 3, 4, 5],
};

const POST_TASK_OPTS = {
    strategy: ["look_for_anomalies", "check_sources", "trust_intuition", "cross_reference", "other"],
    hardest_modality: ["image", "video", "audio", "email"],
    trust_change: ["more_cautious", "less_cautious", "no_change"],
};

// Generators
function generateDemographics() {
    return {
        age_band: getRandomItem(DEMOGRAPHICS_OPTS.age_band),
        gender: getRandomItem(DEMOGRAPHICS_OPTS.gender),
        education: getRandomItem(DEMOGRAPHICS_OPTS.education),
        platform_use: getRandomItem(DEMOGRAPHICS_OPTS.platform_use),
        ai_exposure: getRandomItem(DEMOGRAPHICS_OPTS.ai_exposure),
        digital_literacy: getRandomItem(DEMOGRAPHICS_OPTS.digital_literacy),
    };
}

function generateAwareness() {
    return {
        heard_impersonation: getRandomItem(AWARENESS_OPTS.yes_no),
        aware_ai_impersonation_before_study: getRandomItem(AWARENESS_OPTS.yes_no),
        understand_deepfake: getRandomItem(AWARENESS_OPTS.likert),
        understand_fake_media: getRandomItem(AWARENESS_OPTS.likert),
        understand_voice_clone: getRandomItem(AWARENESS_OPTS.likert),
        understand_chatbot_impersonation: getRandomItem(AWARENESS_OPTS.likert),
        aware_labels: getRandomItem(AWARENESS_OPTS.yes_no),
        aware_verification: getRandomItem(AWARENESS_OPTS.yes_no),
        aware_enforcement: getRandomItem(AWARENESS_OPTS.yes_no),
        believe_labels_help: getRandomItem(AWARENESS_OPTS.likert),
        believe_verification_reduces_risk: getRandomItem(AWARENESS_OPTS.likert),
        believe_safeguards_effective: getRandomItem(AWARENESS_OPTS.likert),
        cautious_with_warning: getRandomItem(AWARENESS_OPTS.likert),
    };
}

function generatePsychology() {
    const likert = [1, 2, 3, 4, 5];
    return {
        trust_social_media: getRandomItem(likert),
        trust_familiar_sources: getRandomItem(likert),
        impulsive_response: getRandomItem(likert),
        urgent_action: getRandomItem(likert),
        question_authenticity: getRandomItem(likert),
        cautious_without_verification: getRandomItem(likert),
        influenced_by_engagement: getRandomItem(likert),
        influenced_by_authority: getRandomItem(likert),
        stressed_by_conflict: getRandomItem(likert),
        pressure_from_speed: getRandomItem(likert),
        careful_with_personal_info: getRandomItem(likert),
        consider_risks_first: getRandomItem(likert),
    };
}

function generatePostTask() {
    const strategy = getRandomItem(POST_TASK_OPTS.strategy);
    return {
        strategy,
        strategy_other: strategy === "other" ? "Random simulated strategy" : "",
        hardest_modality: getRandomItem(POST_TASK_OPTS.hardest_modality),
        trust_change: getRandomItem(POST_TASK_OPTS.trust_change),
        perceived_ai: getRandomInt(0, 100),
    };
}

// --- MAIN HANDLER ---

export async function POST(req) {
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
        return NextResponse.json({ error: "Service Key Missing" }, { status: 500 });
    }

    try {
        const { count, emails } = await req.json();

        if (!count || count <= 0) {
            return NextResponse.json({ error: "Invalid count" }, { status: 400 });
        }
        if (!emails || !Array.isArray(emails) || emails.length < count) {
            return NextResponse.json({ error: "Not enough emails provided for the requested count." }, { status: 400 });
        }

        // 1. Fetch Stimuli Pool
        const { data: stimuli, error: stimuliError } = await supabaseAdmin
            .from("stimuli")
            .select("id, modality, category, metadata, ai_true");

        if (stimuliError || !stimuli || stimuli.length < 25) {
            return NextResponse.json({ error: "Failed to fetch stimuli or not enough stimuli." }, { status: 500 });
        }

        const createdIds = [];

        // Loop to create each participant
        for (let i = 0; i < count; i++) {
            const email = emails[i];

            // A. Create Participant with Demographics, Awareness, Psychology
            const { data: pData, error: pError } = await supabaseAdmin
                .from("participants")
                .insert({
                    email,
                    consent: true,
                    consent_timestamp: new Date().toISOString(),
                    demographics: generateDemographics(),
                    awareness: generateAwareness(),
                    psychology: generatePsychology(),
                    completed: false // Will mark true at end
                })
                .select("id")
                .single();

            if (pError) {
                console.error(`Error creating participant ${email}:`, pError);
                continue;
            }

            const participantId = pData.id;
            createdIds.push(participantId);

            // B. Generate Assignments (Logic from create-assignments)
            // Shuffle & Select 25
            const shuffled = shuffleArray(stimuli);
            const selected = shuffled.slice(0, 25);
            const backups = shuffled.slice(25, 28); // take 3 backups if available

            // Balance Labels: Group by category, show label for half
            const byCategory = selected.reduce((acc, stim) => {
                const cat = stim.category || (stim.metadata && stim.metadata.category) || "uncategorized";
                if (!acc[cat]) acc[cat] = [];
                acc[cat].push(stim);
                return acc;
            }, {});

            const balanced = Object.values(byCategory).flatMap(group => {
                const mid = Math.floor(group.length / 2);
                return group.map((stim, idx) => ({
                    ...stim,
                    show_label: idx < mid
                }));
            });

            // Add 2 Attention Checks
            const attentionIdx = shuffleArray([...Array(balanced.length).keys()]).slice(0, 2);
            const withAttention = balanced.map((stim, idx) => ({
                ...stim,
                attention_check: attentionIdx.includes(idx)
            }));

            const backupRows = backups.map(stim => ({
                ...stim,
                show_label: false,
                attention_check: false,
                is_backup: true
            }));

            const finalStimuli = [...withAttention, ...backupRows];

            // Insert Assignments
            const assignmentsToInsert = finalStimuli.map((stim, idx) => ({
                participant_id: participantId,
                stimulus_id: stim.id,
                order_idx: idx + 1,
                show_label: stim.show_label || false,
                attention_check: stim.attention_check || false,
                task_progress: idx + 1 // Simulate they finished it
            }));

            await supabaseAdmin.from("assignments").insert(assignmentsToInsert);

            // C. Simulate Trials (35-75% accuracy)
            const targetAccuracy = (Math.random() * (0.75 - 0.35)) + 0.35; // Random float between 0.35 and 0.75

            const trialsToInsert = finalStimuli.map((stim, idx) => {
                // Skip backups for trials (assuming they only did the main 25)
                // Or maybe they did all? Task page stops at TARGET_TRIALS (25).
                if (idx >= 25) return null;

                const isCorrect = Math.random() < targetAccuracy;
                // Determine choice based on isCorrect and ai_true
                // If correct: choice matches ai_true
                // If incorrect: choice is opposite
                let choice = "";
                if (isCorrect) {
                    choice = stim.ai_true ? "ai" : "real";
                } else {
                    choice = stim.ai_true ? "real" : "ai";
                }

                // Random RT, Confidence, Timestamps
                const rt = getRandomInt(1500, 10000); // 1.5s to 10s
                const confidence = getRandomInt(50, 100);

                // Time simulation: Start time + offset
                const now = Date.now();
                // Spread trials out over time to look real? Or just raw timestamps. 
                // We'll just use ISO strings around "now".
                const startTs = new Date(now - (25 - idx) * 20000).toISOString();
                const endTs = new Date(now - (25 - idx) * 20000 + rt).toISOString();

                return {
                    participant_id: participantId,
                    stimulus_id: stim.id,
                    order_idx: idx + 1,
                    choice,
                    confidence,
                    correct: isCorrect,
                    rt_ms: rt,
                    label_shown: stim.show_label,
                    timer_s: (stim.category === "urgency" ? 20 : null), // simplified check
                    started_at: startTs,
                    ended_at: endTs,
                    reason: null,
                    flags: { timeout: false, simulated: true }
                };
            }).filter(t => t !== null);

            await supabaseAdmin.from("trials").insert(trialsToInsert);

            // D. Generate Post-Task Responses
            const postData = generatePostTask();
            await supabaseAdmin.from("post_task_responses").insert({
                participant_id: participantId,
                ...postData
            });

            // E. Mark Complete
            await supabaseAdmin.from("participants").update({ completed: true }).eq("id", participantId);
        }

        return NextResponse.json({
            message: "Generation Complete",
            count: createdIds.length,
            ids: createdIds
        });

    } catch (err) {
        console.error("Generator Error:", err);
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}
