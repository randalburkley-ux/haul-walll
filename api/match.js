// THE HAUL WALL — Vercel function: AI ranking + smart search.
// Access at /api/match. Set ANTHROPIC_API_KEY in Vercel env vars for AI.

module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  body = body || {};
  const truck = body.truck || {};
  const query = String(body.query || "").trim();
  const jobs = Array.isArray(body.jobs) ? body.jobs.slice(0, 40) : [];
  if (!jobs.length) return res.status(200).json({ ok: true, matches: [] });

  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return res.status(200).json({ ok: true, ai: false, matches: ruleScore(truck, jobs, query) });

  const compact = jobs.map((j, i) => ({ i, title: j.title, desc: (j.desc || "").slice(0, 240), region: j.region, org: j.org }));
  const sys = "You rank public delivery/freight jobs for ONE truck. The truck is a Class G (Ontario) operator: capped at 11,000 kg, no air brakes — only light courier/parcel/LTL/small-move work fits. Strongly prefer jobs picking up in or near the truck's 'from' city. If the user gives a SEARCH request, prioritise jobs matching it. For each job return a fit score 0-100 and a short reason (max 12 words). Score 0 for anything needing heavy/tractor-trailer/tanker/bulk gear. Respond with ONLY a JSON array like [{\"i\":0,\"score\":87,\"reason\":\"...\"}], no prose.";
  const usr = "TRUCK: " + JSON.stringify(truck) + (query ? "\n\nSEARCH REQUEST: " + query : "") + "\n\nJOBS: " + JSON.stringify(compact);

  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 20000);
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: "claude-sonnet-4-6", max_tokens: 1500, system: sys, messages: [{ role: "user", content: usr }] }),
      signal: controller.signal
    });
    clearTimeout(t);
    if (!r.ok) throw new Error("API " + r.status);
    const data = await r.json();
    const text = (data.content || []).map((c) => c.text || "").join("").replace(/```json|```/g, "").trim();
    const scores = JSON.parse(text);
    const byIdx = {};
    scores.forEach((s) => { if (typeof s.i === "number") byIdx[s.i] = s; });
    const matches = jobs.map((j, i) => ({ ...j, score: byIdx[i] ? clamp(byIdx[i].score) : 0, reason: byIdx[i] ? String(byIdx[i].reason || "").slice(0, 90) : "No match" })).sort((a, b) => b.score - a.score);
    return res.status(200).json({ ok: true, ai: true, matches });
  } catch (e) {
    return res.status(200).json({ ok: true, ai: false, matches: ruleScore(truck, jobs, query) });
  }
};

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
    if (qWords.length) { const hits = qWords.filter((w) => hay.includes(w)).length; s += hits * 12; if (hits === 0) s -= 20; }
    return { ...j, score: clamp(s), reason: query ? "Matches your search + truck" : "Ranked for your truck & city" };
  }).sort((a, b) => b.score - a.score);
}
function clamp(n) { n = Math.round(Number(n) || 0); return n < 0 ? 0 : n > 100 ? 100 : n; }
