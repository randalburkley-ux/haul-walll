// The Balshe Haul Wall — Stripe Connect onboarding (optional card payments).
// Set STRIPE_SECRET_KEY in Netlify env vars to enable. Your SIN/ID/bank are
// entered on STRIPE'S secure onboarding page — never on this site.
//
// This creates a Stripe Express account + an onboarding link and returns the URL.
// No Stripe SDK dependency needed — uses the REST API directly.

exports.handler = async () => {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return json({ ok: false, needKey: true });

  const auth = "Bearer " + key;
  const form = (obj) => Object.entries(obj).map(([k, v]) => encodeURIComponent(k) + "=" + encodeURIComponent(v)).join("&");

  try {
    // 1) create (or you could look up a stored) Express account
    const acctRes = await fetch("https://api.stripe.com/v1/accounts", {
      method: "POST",
      headers: { Authorization: auth, "Content-Type": "application/x-www-form-urlencoded" },
      body: form({ type: "express", "capabilities[transfers][requested]": "true", country: "CA" })
    });
    const acct = await acctRes.json();
    if (!acct.id) throw new Error(acct.error ? acct.error.message : "account create failed");

    // 2) create an onboarding link
    const base = process.env.URL || "https://example.netlify.app";
    const linkRes = await fetch("https://api.stripe.com/v1/account_links", {
      method: "POST",
      headers: { Authorization: auth, "Content-Type": "application/x-www-form-urlencoded" },
      body: form({ account: acct.id, refresh_url: base, return_url: base, type: "account_onboarding" })
    });
    const link = await linkRes.json();
    if (!link.url) throw new Error(link.error ? link.error.message : "link failed");

    return json({ ok: true, url: link.url, account: acct.id });
  } catch (e) {
    return json({ ok: false, error: String(e && e.message ? e.message : e) });
  }
};

function json(obj) {
  return { statusCode: 200, headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(obj) };
}
