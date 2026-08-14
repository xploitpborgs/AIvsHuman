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
    const { password } = await req.json();
    if (!password) {
      return NextResponse.json(
        { valid: false, error: "Password required." },
        { status: 400 }
      );
    }

    const { data, error } = await supabaseAdmin
      .from("admin_settings")
      .select("value")
      .eq("key", "download_password")
      .single();

    if (error) throw error;

    const expected = data?.value || "";
    const valid = expected && password === expected;

    return NextResponse.json({ valid });
  } catch (err) {
    console.error("check-download-password error:", err);
    return NextResponse.json(
      { valid: false, error: err?.message || err },
      { status: 500 }
    );
  }
}
