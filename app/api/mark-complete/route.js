import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export async function POST(req) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json(
      { error: "Service role key missing on server." },
      { status: 500 }
    );
  }

  try {
    const { participant_id } = await req.json();
    if (!participant_id) {
      return NextResponse.json(
        { error: "participant_id is required" },
        { status: 400 }
      );
    }

    const { error } = await supabaseAdmin
      .from("participants")
      .update({ completed: true })
      .eq("id", participant_id);

    if (error) throw error;

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("mark-complete error:", err);
    return NextResponse.json(
      { error: err?.message || err },
      { status: 500 }
    );
  }
}
