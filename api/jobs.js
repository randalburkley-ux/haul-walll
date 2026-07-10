// THE HAUL WALL — Vercel function: server-side tender feed (reliable, no CORS).
// Source: CanadaBuys open data (Open Government Licence – Canada).
// Access at /api/jobs

const FEEDS = [
  "https://canadabuys.canada.ca/opendata/pub/newTenderNotice-nouvelAvisAppelOffres.csv",
  "https://canadabuys.canada.ca/opendata/pub/openTenderNotice-ouvertAvisAppelOffres.csv"
];

const GCLASS_TERMS = [
  "courier","parcel","small package","light delivery","delivery service","delivery services","local delivery",
  "messenger","messenger service","document delivery","mail","cartage","less than truckload","ltl","van delivery",
  "cargo van","moving service","moving services","office move","furniture delivery","last mile","last-mile",
  "food delivery","meal delivery","medical courier","specimen transport","pharmacy delivery",
  "distribution of supplies","distribution services","pickup and delivery","pick-up and delivery",
  "transportation services","transportation service","transportation of goods","goods movement",
  "shuttle service","logistics services","supply delivery","transport of goods","delivery of goods","delivery of supplies"
];
const HEAVY_EXCLUDE = [
  "tractor","trailer","flatbed","lowboy","heavy haul","heavy-haul","in bulk","bulk fuel","tanker","tank truck",
  "dump truck","aggregate","gravel","fuel delivery","propane","oversize","over-dimensional",
  "b-train","super b","log haul","livestock","cement","asphalt","crane","roll-off","roll off",
  "container drayage","intermodal","53 foot","53'","full truckload","highway tractor",
  "class 8","reefer trailer","snow removal","garbage","waste collection","refuse"
];

let CACHE = { at: 0, body: null };
const CACHE_MS = 5 * 60 * 1000;

module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (CACHE.body && Date.now() - CACHE.at < CACHE_MS) return res.status(200).json({ ...CACHE.body, cached: true });

  for (const url of FEEDS) {
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 9000);
      const r = await fetch(url, { signal: controller.signal, headers: { "User-Agent": "HaulWall/1.0" } });
      clearTimeout(t);
      if (!r.ok) continue;
      const csv = await r.text();
      if (!csv || csv.length < 100) continue;
      const jobs = parseFeed(csv);
      if (jobs.length) {
        const body = { ok: true, source: "CanadaBuys", licence: "Open Government Licence – Canada", syncedAt: new Date().toISOString(), count: jobs.length, jobs };
        CACHE = { at: Date.now(), body };
        return res.status(200).json(body);
      }
    } catch (e) { /* next feed */ }
  }
  return res.status(200).json({ ok: true, count: 0, jobs: [], syncedAt: new Date().toISOString() });
};

function parseFeed(csv) {
  const rows = csvParse(csv);
  if (rows.length < 2) return [];
  const H = rows[0].map((h) => h.trim());
  const col = (...parts) => { const lp = parts.map((p) => p.toLowerCase()); return H.findIndex((h) => { const hl = h.toLowerCase(); return lp.every((p) => hl.includes(p)); }); };
  const first = (list) => { for (const i of list) if (i >= 0) return i; return -1; };
  const iRef = first([col("referencenumber"), col("reference")]);
  const iTitle = first([col("title", "eng"), col("titre", "eng"), col("title")]);
  const iDesc = first([col("tenderdescription", "eng"), col("description", "eng"), col("description")]);
  const iCat = first([col("procurementcategory")]);
  const iGsin = first([col("gsindescription", "eng"), col("gsin")]);
  const iRegion = first([col("regionsofdelivery", "eng"), col("regionslivraison", "eng"), col("regionsofdelivery")]);
  const iPub = first([col("publicationdate")]);
  const iClose = first([col("tenderclosingdate"), col("closingdate"), col("datecloture")]);
  const iCName = first([col("contactinfoname"), col("contact", "name")]);
  const iCMail = first([col("contactinfoemail"), col("courriel")]);
  const iCPhone = first([col("contactinfophone"), col("telephone")]);
  const iOrg = first([col("contactinfocompanyname"), col("organizationname")]);
  const iUrl = first([col("noticeurl", "eng"), col("url", "eng"), col("noticeurl")]);
  const g = (r, i) => (i >= 0 && i < r.length ? (r[i] || "").trim() : "");
  const out = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r]; if (!row || row.length < 3) continue;
    const title = g(row, iTitle), desc = g(row, iDesc), gsin = g(row, iGsin);
    const hay = (title + " " + desc + " " + gsin).toLowerCase();
    if (!GCLASS_TERMS.some((t) => hay.includes(t))) continue;
    if (HEAVY_EXCLUDE.some((t) => hay.includes(t))) continue;
    const region = g(row, iRegion), rl = region.toLowerCase();
    out.push({
      ref: g(row, iRef) || ("J" + r), title: title || "(untitled)", org: g(row, iOrg), category: g(row, iCat), gsin, region,
      ontario: rl.includes("ontario") || rl.includes("national capital"),
      national: rl.includes("canada") || rl === "" || rl.includes("national"),
      publication: g(row, iPub), closing: g(row, iClose),
      contactName: g(row, iCName), contactEmail: g(row, iCMail), contactPhone: g(row, iCPhone),
      url: g(row, iUrl), desc: desc.slice(0, 600)
    });
  }
  out.sort((a, b) => { if (a.ontario !== b.ontario) return a.ontario ? -1 : 1; return (b.publication || "").localeCompare(a.publication || ""); });
  return out.slice(0, 80);
}

function csvParse(text) {
  const rows = []; let row = [], f = "", q = false;
  const s = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else { if (c === '"') q = true; else if (c === ",") { row.push(f); f = ""; } else if (c === "\n") { row.push(f); rows.push(row); row = []; f = ""; } else f += c; }
  }
  if (f.length || row.length) { row.push(f); rows.push(row); }
  return rows;
}
