// THE HAUL WALL — AI job matching + smart search.
// Ranks the (Class-G-filtered) jobs against YOUR truck AND an optional plain-
// language search query, returning a fit score + one-line reason for each.
// Uses the Anthropic API when ANTHROPIC_API_KEY is set; otherwise a transparent
// rule-based score (which also understands the search query).

exports.handler = async (event) => {
  let payload;
  try { payload = JSON.parse(event.body || "{}"); } catch (e) { return json({ ok: false, error: "bad body" }); }
  const truck = payload.truck || {};
  const query = String(payload.query || "").trim();
  const jobs = Array.isArray(payload.jobs) ? payload.jobs.slice(0, 40) : [];
  if (!jobs.length) return json({ ok: true, matches: [] });

  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return json({ ok: true, ai: false, matches: ruleScore(truck, jobs, query) });

  const compact = jobs.map((j, i) => ({ i, title: j.title, desc: (j.desc || "").slice(0, 240), region: j.region, org: j.org }));

  const sys = "You rank public delivery/freight jobs for ONE truck. The truck is a Class G (Ontario) operator: capped at 11,000 kg, no air brakes — only light courier/parcel/LTL/small-move work fits. Strongly prefer jobs picking up in or near the truck's 'from' city. If the user gives a SEARCH request, prioritise jobs matching it. For each job return a fit score 0-100 and a short reason (max 12 words). Score 0 for anything needing heavy/tractor-trailer/tanker/bulk gear. Respond with ONLY a JSON array like [{\"i\":0,\"score\":87,\"reason\":\"...\"}], no prose.";
  const usr = "TRUCK: " + JSON.stringify(truck) + (query ? "\n\nSEARCH REQUEST: " + query : "") + "\n\nJOBS: " + JSON.stringify(compact);

  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 20000);
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: "claude-sonnet-4-6", max_tokens: 1500, system: sys, messages: [{ role: "user", content: usr }] }),
      signal: controller.signal
    });
    clearTimeout(t);
    if (!res.ok) throw new Error("API " + res.status);
    const data = await res.json();
    const text = (data.content || []).map((c) => c.text || "").join("").trim();
    const clean = text.replace(/```json|```/g, "").trim();
    const scores = JSON.parse(clean);
    const byIdx = {};
    scores.forEach((s) => { if (typeof s.i === "number") byIdx[s.i] = s; });
    const matches = jobs.map((j, i) => ({
      ...j,
      score: byIdx[i] ? clamp(byIdx[i].score) : 0,
      reason: byIdx[i] ? String(byIdx[i].reason || "").slice(0, 90) : "No match"
    })).sort((a, b) => b.score - a.score);
    return json({ ok: true, ai: true, matches });
  } catch (err) {
    return json({ ok: true, ai: false, error: String(err && err.message ? err.message : err), matches: ruleScore(truck, jobs, query) });
  }
};

// Transparent fallback — factors in the truck AND the search query.
function ruleScore(truck, jobs, query) {
  const eq = (truck.equipment || "").toLowerCase();
  const from = (truck.from || "").toLowerCase();
  const base = (truck.base || "").toLowerCase();
  const lanes = (truck.lanes || "").toLowerCase();
  const qWords = (query || "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);
  return jobs.map((j) => {
    let s = 45;
    const hay = (j.title + " " + (j.desc || "") + " " + (j.region || "")).toLowerCase();
    if (from && hay.includes(from.split(",")[0])) s += 25;
    if (j.ontario) s += 18; else if (j.national) s += 8;
    if (base && hay.includes(base.split(",")[0])) s += 8;
    if (lanes && lanes.split(/[,;]/).some((l) => l.trim() && hay.includes(l.trim()))) s += 10;
    if (/van|cube|sprinter/.test(eq) && /(courier|parcel|package|document|mail)/.test(hay)) s += 10;
    if (/box/.test(eq) && /(move|furniture|delivery|distribution)/.test(hay)) s += 10;
    if (qWords.length) {
      const hits = qWords.filter((w) => hay.includes(w)).length;
      s += hits * 12;
      if (hits === 0) s -= 20; // searched but no match -> push down
    }
    return { ...j, score: clamp(s), reason: query ? "Matches your search + truck" : "Ranked for your truck & city" };
  }).sort((a, b) => b.score - a.score);
}

function clamp(n) { n = Math.round(Number(n) || 0); return n < 0 ? 0 : n > 100 ? 100 : n; }
function json(obj) {
  return { statusCode: 200, headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(obj) };
}
