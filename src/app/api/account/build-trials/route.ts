import { NextResponse } from "next/server";
import { authError, readObject, requireUser } from "@/lib/auth-http";
import { addReflection, removeCore, saveCore } from "@/lib/build-trials";
import { validId, validSubmissionId } from "@/lib/ids";
import { matchRegion } from "@/lib/match-context";

export async function POST(req: Request) {
  const body = await readObject(req);
  const access = await requireUser(req, body.action === "remove" ? "protect" : "participate");
  if (!access.ok) return access.response;
  const user = access.user.id;
  try {
    if (body.action === "save" && typeof body.champion === "string" && typeof body.slug === "string") {
      const id = await saveCore(user,body.champion,body.slug);
      return id ? NextResponse.json({ok:true,id}) : authError("This guide is unavailable.",404);
    }
    if (!validId(body.id)) return authError("Choose a saved build.",400);
    if (body.action === "remove") {
      await removeCore(user,body.id);
      return NextResponse.json({ok:true});
    }
    const {verdict,note,matchId,submission} = body;
    if (body.action !== "reflect" || !validSubmissionId(submission) ||
      (verdict !== "again" && verdict !== "change" && verdict !== "note") ||
      typeof note !== "string" || note.length > 500 || (matchId !== null && (typeof matchId !== "string" || !matchRegion(matchId))) ||
      (verdict === "note" && !note.trim() && !matchId)) return authError("Choose an outcome, write a note, or attach a match.",400);
    const saved = await addReflection(user,body.id,submission,verdict,note.trim(),matchId);
    return saved ? NextResponse.json({ok:true}) : authError("The saved build or selected match is unavailable. Refresh to check.",404);
  } catch {
    return authError("Your build playbook is temporarily unavailable. Try again shortly.",503);
  }
}
