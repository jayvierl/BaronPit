import { getCurrentUser } from "@/lib/auth";
import { dbAvailable } from "@/lib/db";
import { hasIncomingDuoRequest } from "@/lib/duo-activity";

// Nav badge probe: one bounded EXISTS-style check, only for signed-in users.
// Guests and a paused duo system answer false without touching duo tables.
export async function GET() {
  const user = await getCurrentUser().catch(() => null);
  const pending = user && dbAvailable()
    ? await hasIncomingDuoRequest(user.id).catch(() => false)
    : false;
  return Response.json({ pending }, { headers: { "Cache-Control": "private, no-store" } });
}
