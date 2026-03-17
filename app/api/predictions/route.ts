import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";

export async function GET() {
  try {
    const { data, error } = await supabase
      .from("predictions")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) {
      console.error("Predictions route error:", error);
      return NextResponse.json(
        { error: `Predictions route error: ${error.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({
      predictions: data || [],
    });
  } catch (error: any) {
    console.error("Predictions route crash:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to fetch predictions" },
      { status: 500 }
    );
  }
}
