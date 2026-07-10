// THE HAUL WALL — Vercel function: Stripe Connect onboarding (optional).
// Access at /api/stripe-connect. Set STRIPE_SECRET_KEY in Vercel env vars.
// Your SIN/ID/bank go to Stripe's own secure page — never to this site.

module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return res.status(200).json({ ok: false, needKey: true });

  const auth = "Bearer " + key;
  const form = (obj) => Object.entries(obj).map(([k, v]) => encodeURIComponent(k) + "=" + encodeURIComponent(v)).join("&");

  try {
    const acctRes = await fetch("https://api.stripe.com/v1/accounts", {
      method: "POST",
      headers: { Authorization: auth, "Content-Type": "application/x-www-form-urlencoded" },
      body: form({ type: "express", "capabilities[transfers][requested]": "true", country: "CA" })
    });
    const acct = await acctRes.json();
    if (!acct.id) throw new Error(acct.error ? acct.error.message : "account create failed");

    const base = (req.headers && req.headers.origin) || ("https://" + (req.headers && req.headers.host) || "");
    const linkRes = await fetch("https://api.stripe.com/v1/account_links", {
      method: "POST",
      headers: { Authorization: auth, "Content-Type": "application/x-www-form-urlencoded" },
      body: form({ account: acct.id, refresh_url: base, return_url: base, type: "account_onboarding" })
    });
    const link = await linkRes.json();
    if (!link.url) throw new Error(link.error ? link.error.message : "link failed");
    return res.status(200).json({ ok: true, url: link.url, account: acct.id });
  } catch (e) {
    return res.status(200).json({ ok: false, error: String(e && e.message ? e.message : e) });
  }
};
