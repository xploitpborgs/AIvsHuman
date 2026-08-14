import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const supabaseAdmin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);

export async function POST(req) {
    try {
        let body = {};
        try {
            body = await req.json();
        } catch (_) {
            body = {};
        }

        const { email } = body;

        const { data, error } = await supabaseAdmin
            .from("participants")
            .insert([
                {
                    email: email || null,
                    consent: true,
                    consent_timestamp: new Date().toISOString(),
                },
            ])
            .select()
            .single();

        if (error) {
            console.error("Error creating participant:", error);
            return NextResponse.json({ error: error.message || error }, { status: 500 });
        }

        return NextResponse.json({ participant: data });
    } catch (err) {
        console.error("Unexpected error creating participant:", err);
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}
