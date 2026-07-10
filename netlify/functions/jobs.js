// HAULWALL — legal job feed for a Class G operator.
// Source: CanadaBuys open data (Public Services and Procurement Canada),
// Open Government Licence - Canada (commercial reuse permitted, attribution required).
//
// Filtered to what a full Class G / <=11,000 kg / non-air-brake straight truck
// can legally & physically do: courier, parcel, LTL, light delivery, small moves.
// Heavy-haul / tractor-trailer / bulk work is screened OUT.

const OPEN_URL = "https://canadabuys.canada.ca/opendata/pub/openTenderNotice-ouvertAvisAppelOffres.csv";
const NEW_URL  = "https://canadabuys.canada.ca/opendata/pub/newTenderNotice-nouvelAvisAppelOffres.csv";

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

let CACHE = { at: 0, feed: "", body: null };
const CACHE_MS = 5 * 60 * 1000;

exports.handler = async (event) => {
  const feed = (event.queryStringParameters && event.queryStringParameters.feed) === "new" ? "new" : "open";
  const url = feed === "new" ? NEW_URL : OPEN_URL;
  if (CACHE.body && CACHE.feed === feed && Date.now() - CACHE.at < CACHE_MS) {
    return json(200, { ...CACHE.body, cached: true });
  }
  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 9000);
    const res = await fetch(url, { signal: controller.signal, headers: { "User-Agent": "HaulWall/1.0" } });
    clearTimeout(t);
    if (!res.ok) throw new Error("Feed responded " + res.status);
    const csv = await res.text();
    const rows = parseCSV(csv);
    if (!rows.length) throw new Error("Empty feed");

    const headers = rows[0].map((h) => h.trim());
    const col = (...parts) => {
      const lower = parts.map((p) => p.toLowerCase());
      return headers.findIndex((h) => { const hl = h.toLowerCase(); return lower.every((p) => hl.includes(p)); });
    };
    const firstIdx = (list) => { for (const i of list) if (i >= 0) return i; return -1; };

    const iRef   = firstIdx([col("referencenumber"), col("solicitationnumber"), col("reference")]);
    const iTitle = firstIdx([col("title","eng"), col("titre","eng"), col("title")]);
    const iDesc  = firstIdx([col("tenderdescription","eng"), col("description","eng"), col("description")]);
    const iCat   = firstIdx([col("procurementcategory")]);
    const iGsin  = firstIdx([col("gsindescription","eng"), col("gsin","eng"), col("gsin")]);
    const iRegion= firstIdx([col("regionsofdelivery","eng"), col("regionslivraison","eng"), col("regionsofdelivery")]);
    const iPub   = firstIdx([col("publicationdate")]);
    const iClose = firstIdx([col("tenderclosingdate"), col("closingdate"), col("datecloture")]);
    const iCName = firstIdx([col("contactinfoname"), col("contact","name")]);
    const iCMail = firstIdx([col("contactinfoemail"), col("contact","email"), col("courriel")]);
    const iCPhone= firstIdx([col("contactinfophone"), col("contact","phone"), col("telephone")]);
    const iOrg   = firstIdx([col("contactinfocompanyname"), col("enduserentitiesname"), col("organizationname")]);
    const iUrl   = firstIdx([col("noticeurl","eng"), col("url","eng"), col("noticeurl")]);

    const get = (row, i) => (i >= 0 && i < row.length ? (row[i] || "").trim() : "");
    const out = [];
    for (let r = 1; r < rows.length; r++) {
      const row = rows[r];
      if (!row || row.length < 3) continue;
      const title = get(row, iTitle), desc = get(row, iDesc), gsin = get(row, iGsin);
      const hay = (title + " " + desc + " " + gsin).toLowerCase();
      if (!GCLASS_TERMS.some((x) => hay.includes(x))) continue;
      if (HEAVY_EXCLUDE.some((x) => hay.includes(x))) continue;

      const region = get(row, iRegion);
      const rl = region.toLowerCase();
      const isOntario = rl.includes("ontario") || rl.includes("national capital");
      const isNational = rl.includes("canada") || rl === "" || rl.includes("national");
      out.push({
        ref: get(row, iRef), title: title || "(untitled job)", org: get(row, iOrg),
        category: get(row, iCat), gsin, region, ontario: isOntario, national: isNational,
        publication: get(row, iPub), closing: get(row, iClose),
        contactName: get(row, iCName), contactEmail: get(row, iCMail), contactPhone: get(row, iCPhone),
        url: get(row, iUrl), desc: desc.slice(0, 600)
      });
    }
    out.sort((a, b) => { if (a.ontario !== b.ontario) return a.ontario ? -1 : 1; return (b.publication || "").localeCompare(a.publication || ""); });

    const body = {
      ok: true, source: "CanadaBuys (Public Services and Procurement Canada)",
      licence: "Open Government Licence - Canada",
      note: "Filtered to Class G / light-truck-appropriate work.",
      feed, syncedAt: new Date().toISOString(), count: out.length, jobs: out.slice(0, 80)
    };
    CACHE = { at: Date.now(), feed, body };
    return json(200, body);
  } catch (err) {
    return json(200, { ok: false, error: String(err && err.message ? err.message : err), syncedAt: new Date().toISOString(), jobs: [] });
  }
};

function json(status, obj) {
  return { statusCode: status, headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=120", "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(obj) };
}
function parseCSV(text) {
  const rows = []; let row = [], field = "", inQuotes = false;
  const s = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inQuotes) { if (c === '"') { if (s[i + 1] === '"') { field += '"'; i++; } else inQuotes = false; } else field += c; }
    else { if (c === '"') inQuotes = true; else if (c === ",") { row.push(field); field = ""; } else if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; } else field += c; }
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows;
}
