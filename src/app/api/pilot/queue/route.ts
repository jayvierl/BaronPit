import { authError, readObject, requireUser } from "@/lib/auth-http";
import { isQueueGame } from "@/lib/queue-arcade";
import { joinQueuePilot, leaveQueuePilot, queueConsent, queueEvents, writeQueueEvent, type QueueEvent } from "@/lib/queue-pilot";
import { validSubmissionId } from "@/lib/ids";
import { validDay } from "@/lib/signal-sweep";

const ok = (data = {}) => Response.json({ok: true, ...data}, {headers: {"Cache-Control": "private, no-store"}});
export async function POST(req: Request) {
  const data = await readObject(req);
  const access = await requireUser(req, data.action === "leave" || data.action === "status" ? "protect" : "participate");
  if (!access.ok) return access.response;
  const id = access.user.id;
  try {
    if (data.action === "status") return ok(await queueConsent(id));
    if (data.action === "leave") {
      await leaveQueuePilot(id);
      return ok();
    }
    if (data.action === "join" && data.version === 1 && data.consent === true) {
      const state = await joinQueuePilot(id);
      if (!state.token || state.closed) return authError("Enrollment is unavailable for this account or study window.", 409);
      return ok(state);
    }
    if (data.action === "event" && isQueueGame(data.game) && queueEvents.includes(data.event as QueueEvent)
        && validSubmissionId(data.token)
        && typeof data.fromShare === "boolean" && (data.dailyDay === null || (typeof data.dailyDay === "string" && validDay(data.dailyDay)))) {
      await writeQueueEvent(id, data.token, data.game, data.event as QueueEvent, data.fromShare, data.dailyDay);
      return ok();
    }
    return authError("Choose a valid study action.", 400);
  } catch {
    return authError("Queue-game study records are temporarily unavailable.", 503);
  }
}
