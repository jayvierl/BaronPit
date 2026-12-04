import { authError, readObject, requireUser } from "@/lib/auth-http";
import { clearDuoFit, saveDuoFit } from "@/lib/duo-fit-store";
import { parseDuoFit } from "@/lib/duo-fit";

import { shareDuoLine, hideDuoLine } from "@/lib/duo-profile-line";
import { DUO_ROLES, SCHEDULE_BLOCKS } from "@/lib/pure";

export async function POST(req: Request) {
  const data = await readObject(req);
  const clear = data.action === "clear";
  const access = await requireUser(req, clear || data.action === "hide-line" ? "protect" : "participate");
  if (!access.ok) return access.response;
  try {
    if (data.action === "hide-line") {
      await hideDuoLine(access.user.id);
    } else if (data.action === "share-line") {
      const {role, blocks} = data;
      if (typeof role !== "string" || !DUO_ROLES.some(r => r === role) || !Array.isArray(blocks) ||
          blocks.length > SCHEDULE_BLOCKS.length || !blocks.every(b => SCHEDULE_BLOCKS.some(s => s === b)))
        return authError("Check the role and play times.", 400);
      if (!await shareDuoLine(access.user.id, role, blocks)) return authError("Recheck your saved plan and matching eligibility.", 409);
    } else if (clear) {
      await clearDuoFit(access.user.id);
    } else {
      const fit = parseDuoFit(data);
      if (data.action !== "save" || !fit) return authError("Check your role and partner preferences.", 400);
      await saveDuoFit(access.user.id, fit);
    }
    return Response.json({ ok: true }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return authError("Your preferences couldn’t be updated. Please try again.", 503);
  }
}
