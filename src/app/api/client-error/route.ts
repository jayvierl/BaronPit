import { createHash } from "node:crypto";
import { clientIp, isSameOriginWrite, readObject } from "@/lib/auth-http";
import { consumeWindow } from "@/lib/rate-window";

export async function POST(req: Request) {
  if (!isSameOriginWrite(req)) return new Response(null, { status: 403 });
  const ip = clientIp(req);
  const bucket = "client-error:" + createHash("sha256").update(ip).digest("hex");
  const allowed = await consumeWindow(bucket, 30, 1).catch(() => false);
  if (!allowed) return new Response(null, { status: 429 });
  const { message, digest, path } = await readObject(req);
  console.error(JSON.stringify({
    source: "client-error",
    message: typeof message === "string" ? message.slice(0, 500) : "",
    digest: typeof digest === "string" ? digest.slice(0, 128) : "",
    path: typeof path === "string" ? path.slice(0, 256) : "",
  }));
  return new Response(null, { status: 204 });
}
