import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

// Supabase client
const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);

// Fisher–Yates shuffle
function shuffleArray(array) {
    let arr = [...array];
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

export async function POST(req) {
    try {
        const { participantId } = await req.json();

        if (!participantId) {
            return NextResponse.json(
                { error: "Missing participantId" },
                { status: 400 }
            );
        }

        // 1. Check if assignments already exist
        const { data: existingAssignments, error: existingError } = await supabase
            .from("assignments")
            .select("id")
            .eq("participant_id", participantId);

        if (existingError) {
            console.error("Error checking assignments:", existingError);
            return NextResponse.json({ error: existingError }, { status: 500 });
        }

        if (existingAssignments.length > 0) {
            return NextResponse.json({ message: "Assignments already exist" });
        }

        // 2. Fetch stimuli pool with category metadata
        const { data: stimuli, error: stimuliError } = await supabase
            .from("stimuli")
            .select("id, modality, category, metadata");

        if (stimuliError) {
            console.error("Error fetching stimuli:", stimuliError);
            return NextResponse.json({ error: stimuliError }, { status: 500 });
        }

        if (!stimuli || stimuli.length < 25) {
            return NextResponse.json(
                { error: "Not enough stimuli in database (need at least 25)" },
                { status: 400 }
            );
        }

        // 3. Pick 25 primary stimuli + 5 distinct backup stimuli
        const shuffled = shuffleArray(stimuli);
        const primaryCount = 25;
        const backupCount = Math.min(5, Math.max(0, shuffled.length - primaryCount));
        const selected = shuffled.slice(0, primaryCount);
        const backups = shuffled.slice(primaryCount, primaryCount + backupCount);

        // 4. Balance labels per category: for each category, first half labeled
        const byCategory = selected.reduce((acc, stim) => {
            const cat =
                stim.category ||
                (stim.metadata && stim.metadata.category) ||
                "uncategorized";
            if (!acc[cat]) acc[cat] = [];
            acc[cat].push(stim);
            return acc;
        }, {});

        const balanced = Object.values(byCategory).flatMap(group => {
            const mid = Math.floor(group.length / 2);
            return group.map((stim, idx) => ({
                ...stim,
                show_label: idx < mid,
            }));
        });

        // 5. Pick 2 attention checks within the already-selected set
        const attentionIdx = shuffleArray([...Array(balanced.length).keys()]).slice(0, 2);
        const withAttention = balanced.map((stimulus, idx) => ({
            ...stimulus,
            attention_check: attentionIdx.includes(idx),
        }));

        // 6. Append backups (no label/attention) to the end
        const backupRows = backups.map(stim => ({
            ...stim,
            show_label: false,
            attention_check: false,
            is_backup: true,
        }));

        const finalStimuli = [...withAttention, ...backupRows];

        // 7. Deduplicate finalStimuli by stimulus id
        const seenIds = new Set();
        const uniqueStimuli = [];
        for (const stim of finalStimuli) {
            if (!seenIds.has(stim.id)) {
                seenIds.add(stim.id);
                uniqueStimuli.push(stim);
            }
        }

        // 8. Build assignment rows
        const assignmentsToInsert = uniqueStimuli.map((stimulus, idx) => ({
            participant_id: participantId,
            stimulus_id: stimulus.id,
            order_idx: idx + 1,
            show_label: stimulus.show_label || false,
            attention_check: stimulus.attention_check || false,
        }));

        // 9. Insert into DB with upsert (ignoreDuplicates handles concurrent requests gracefully)
        const { data, error } = await supabase
            .from("assignments")
            .upsert(assignmentsToInsert, { onConflict: "participant_id,stimulus_id", ignoreDuplicates: true })
            .select();

        if (error) {
            if (error.code === "23505") {
                return NextResponse.json({ message: "Assignments already exist" });
            }
            console.error("Error inserting assignments:", error);
            return NextResponse.json({ error }, { status: 500 });
        }

        return NextResponse.json({ message: "Assignments created", data });
    } catch (err) {
        console.error("Unexpected error:", err);
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}
