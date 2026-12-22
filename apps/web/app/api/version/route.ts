import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** The commit this deployment was built from. The end-to-end workflow waits for it before testing. */
export function GET() {
  return NextResponse.json({ commit: process.env.VERCEL_GIT_COMMIT_SHA ?? null });
}
