import { getCurrentUser } from "@/lib/auth";
import { dbAvailable } from "@/lib/db";
import { duoEnabled } from "@/lib/duo-availability";
import { hasIncomingDuoRequest } from "@/lib/duo-activity";

// Nav badge probe: one bounded EXISTS-style check, only for signed-in users.
// Guests and a paused duo system answer false without touching duo tables.
export async function GET() {
  const user = duoEnabled() && dbAvailable() ? await getCurrentUser().catch(() => null) : null;
  const pending = user
    ? await hasIncomingDuoRequest(user.id).catch(() => false)
    : false;
  return Response.json({ pending }, { headers: { "Cache-Control": "private, no-store" } });
}
