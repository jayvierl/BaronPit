import { readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { ImageResponse } from "next/og";
import { championBuildGuides, GUIDE_VERSION } from "@/lib/champion-build-guides";
import { AVATAR_PATCH } from "@/lib/avatar";
import { APP_NAME } from "@/lib/brand";
import roster from "@/lib/champion-catalog.json";
import { publicPatch } from "@/lib/patch-notes";
import art from "./item-art.json";

const icons: Readonly<Record<string,string>> = art;

// Only published editorial guides have share cards; no private identity, network, or DB reads.
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const champion = roster.list.find(c => c.id === params.get("champ"));
  const guide = champion && championBuildGuides(champion.id).find(g => g.slug === params.get("guide"));
  if (!champion || !guide) return new Response(null, {status:404});
  const portrait = await readFile(join(process.cwd(), "public/champions", AVATAR_PATCH, champion.id + ".webp"));
  const portraitUrl = "data:image/png;base64," + (await sharp(portrait).png().toBuffer()).toString("base64");
  const title = guide.title.replace(champion.name + " · ", "");
  return new ImageResponse(
    <div style={{display:"flex",flexDirection:"column",justifyContent:"space-between",background:"#101012",color:"white",width:"100%",height:"100%",padding:60}}>
      <div style={{display:"flex",justifyContent:"space-between",fontSize:30,color:"#c4b5fd"}}><span>{APP_NAME}</span><span>Patch {publicPatch(GUIDE_VERSION)}</span></div>
      <div style={{display:"flex",alignItems:"center",gap:32}}>
        {/* ImageResponse embeds the data URLs in the generated PNG. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img width={120} height={120} alt="" src={portraitUrl}/>
        <div style={{display:"flex",flexDirection:"column"}}><span style={{fontSize:34,color:"#d6d6d6"}}>{champion.name}</span><strong style={{fontSize:56}}>{title}</strong></div>
      </div>
      <div style={{display:"flex",alignItems:"center",gap:20}}>
        {guide.items.map(id => icons[id] &&
          // eslint-disable-next-line @next/next/no-img-element
          <img key={id} width={96} height={96} alt="" src={"data:image/jpeg;base64," + icons[id]}/>)}
      </div>
    </div>, { width:1200, height:630, headers:{"Cache-Control":"public, max-age=900, s-maxage=86400"} });
}
