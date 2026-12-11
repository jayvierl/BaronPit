import assert from "node:assert/strict";

const guideLink = /href="(\/builds\?champ=[A-Za-z][A-Za-z0-9]*#guide-[a-z0-9-]+)"/;
const guideAnchor = /\bid="guide-[a-z0-9-]+"/;
const buildOfTheDay = /Build of the day/i;

function dailyDestination(html, page) {
  const section = html.match(/<section\b[^>]*aria-label="Build of the day"[^>]*>([\s\S]*?)<\/section>/)?.[1];
  assert.ok(section, `${page} renders the daily-build section`);
  assert.equal([...section.matchAll(new RegExp(guideLink, "g"))].length, 1, "One link opens the featured guide");
  assert.match(section, /aria-label="Featured item order"/);
  const href = section.match(guideLink)?.[1];
  assert.ok(href, `${page} links to the daily build's champion and stable guide anchor`);
  const guide = new URL(href, "https://baronpit.example");
  const compare = new URL("/builds/compare", guide);
  compare.searchParams.set("champ", guide.searchParams.get("champ"));
  compare.searchParams.set("guide", guide.hash.slice("#guide-".length));
  assert.ok(section.includes(compare.pathname + compare.search.replaceAll("&", "&amp;")), "Comparison opens the same champion and guide as Full guide");
  return guide;
}

export async function checkBuildGuides(journey) {
  const home = await journey("/", { html: true });
  const builds = await journey("/builds", { html: true });
  const daily = dailyDestination(home, "Home");
  assert.equal(dailyDestination(builds, "Builds").href, daily.href);
  await journey(daily.pathname + daily.search, { includes: [`id="${daily.hash.slice(1)}"`] });

  const kaynBuilds = await journey("/builds?champ=Kayn", { html: true });
  assert.match(kaynBuilds, /<h1[^>]*>Kayn builds<\/h1>/);
  const guides = [...kaynBuilds.matchAll(/<article\b[^>]*id="(guide-[a-z0-9-]+)"[^>]*>([\s\S]*?)<\/article>/g)];
  assert.ok(kaynBuilds.indexOf('aria-label="Kayn build paths"') < kaynBuilds.indexOf('aria-label="Build tools"'), "Both forms precede publishing and filtering");
  const shared = await journey("/builds?champ=Kayn&guide=kayn-rhaast&choice=3065", {html:true});
  assert.match(shared, /<details[^>]+open[^>]*>\s*<summary>Situational swaps/);
  assert.match(shared, /id="swap-kayn-rhaast-3065"/);
  assert.ok(shared.includes("/builds/card?champ=Kayn") && shared.includes("Core cost"));
  await journey("/builds/card?champ=Kayn&guide=unknown", {status:404});
  const guideIds = [];
  const itemLinks = new Set();
  for (const form of ["Rhaast", "Shadow Assassin"]) {
    const guide = guides.find(([, , body]) => body.match(/<h3[^>]*>([^<]+)<\/h3>/)?.[1].includes(form));
    assert.ok(guide, `${form} has a separately linkable guide`);
    const [, id, body] = guide;
    guideIds.push(id);
    assert.match(body, /aria-label="Core item order"/);
    assert.match(body, /Trade-off/);
    const item = body.match(/href="(\/items\/\d+)"/)?.[1];
    assert.ok(item, `${form} links to item details`);
    itemLinks.add(item);
  }
  assert.equal(new Set(guideIds).size, 2, "Kayn forms have distinct anchors");
  for (const item of itemLinks) await journey(item, { includes: ["See builds with this item"] });
  await journey("/builds/compare?champ=Kayn", { includes: ["Rhaast", "Shadow Assassin"] });

  const champion = await journey("/champions/Kayn", { html: true });
  assert.match(champion, /<h1[^>]*>Kayn<\/h1>/);
  const championLinks = champion.match(/<nav\b[^>]*aria-label="Kayn build paths"[^>]*>([\s\S]*?)<\/nav>/)?.[1];
  assert.ok(championLinks, "The champion page groups the two form paths");
  for (const id of guideIds) assert.ok(championLinks.includes(`href="/builds?champ=Kayn#${id}"`), `Kayn links to ${id}`);

  const trials = "/api/account/build-trials";
  const save = {action:"save",champion:"Kayn",slug:"kayn-rhaast"};
  await journey(trials,{method:"POST",body:save,status:401});
  const trial = await journey(trials,{method:"POST",session:true,body:save});
  assert.ok(Number.isSafeInteger(trial.id));
  const note = "Fixture private Rhaast reflection";
  await journey(trials,{method:"POST",session:true,body:{action:"reflect",id:trial.id,verdict:"change",note,matchId:null,submission:crypto.randomUUID()}});
  await journey("/playbook?tab=builds",{session:true,includes:[note,"Rhaast","Only you can see"]});
  await journey("/playbook?tab=builds",{session:"helper",excludes:[note]});
  await journey("/builds?champ=Kayn",{excludes:[note]});
  await journey(trials,{method:"POST",session:true,body:{action:"remove",id:trial.id}});
  await journey("/playbook?tab=builds",{session:true,excludes:[note],includes:["Save a champion"]});

  const offMetaBoots = "Fixture Kayn: try early movement when crossing the river.";
  const standardBoots = "Fixture Kayn: return to lanes sooner after the first recall.";
  const offMetaSword = "Fixture Kayn: consider a sword when you can clear uninterrupted.";
  const posted = [];
  try {
    for (const [body, itemId, offMeta] of [[offMetaBoots, 1001, true], [standardBoots, 1001, false], [offMetaSword, 1036, true]]) {
      const result = await journey("/api/social/post", {
        method: "POST", session: true, body: { kind: "build", body, data: { champion: "Kayn", items: [itemId], offMeta } },
        includes: ['"status":"visible"'],
      });
      assert.equal(result.ok, true);
      assert.ok(Number.isSafeInteger(result.postId));
      posted.push(result.postId);
    }

    for (const [suffix, includes, excludes] of [
      ["&item=1001", [offMetaBoots, standardBoots], [offMetaSword]],
      ["&offmeta=1", [offMetaBoots, offMetaSword], [standardBoots]],
      ["&compose=1", [offMetaBoots, standardBoots, offMetaSword, "Build reasoning", "Publish build"], []],
      ["&item=1001&offmeta=1&compose=1", [offMetaBoots, "Boots", "Build reasoning"], [standardBoots, offMetaSword]],
    ]) {
      const path = "/builds?champ=Kayn" + suffix;
      const html = await journey(path, { html: true, session: true, includes, excludes });
      assert.doesNotMatch(html, guideAnchor, `${path} stays focused on community builds`);
      assert.doesNotMatch(html, buildOfTheDay, `${path} skips the daily feature`);
    }
  } finally {
    for (const id of posted) {
      await journey("/api/social/withdraw", { method: "POST", session: true, body: { kind: "post", id } });
    }
  }
}
