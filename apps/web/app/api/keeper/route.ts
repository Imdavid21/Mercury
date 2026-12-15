import { NextResponse } from "next/server";
import { status } from "@/lib/keeper/run";

export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json(status());
}
