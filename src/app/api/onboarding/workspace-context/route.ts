import { NextResponse } from "next/server";

import { isDevelopmentAuthBypassEnabled } from "@/lib/auth/auth-mode";
import { readActiveBrandCookie } from "@/lib/dev/active-brand-cookie";
import { resolveWorkspaceContext } from "@/lib/dev/resolve-workspace-context";

/**
 * Canonical dashboard context for development bypass:
 * signed cookie (+ Neon profile) → CSV fixture fallback.
 */
export async function GET() {
  if (!isDevelopmentAuthBypassEnabled()) {
    return NextResponse.json({ ok: false, active: false });
  }

  const cookie = await readActiveBrandCookie();
  const result = await resolveWorkspaceContext(cookie);
  return NextResponse.json(result);
}
