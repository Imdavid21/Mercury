import { NextResponse } from "next/server";
import { run } from "@/lib/keeper/run";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Public crank: anyone may trigger a round. Every move it makes is checked by the vault contracts. */
async function handle() {
  const result = await run();
  return NextResponse.json(result, { status: result.error ? 500 : 200 });
}

export const GET = handle;
export const POST = handle;
