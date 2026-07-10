# The Balshe Haul Wall — Class-G Job & Bid Wall

A personal tool for one operator. Enter your truck once; the wall pulls public
delivery/freight tenders, filters to what a Class-G truck can legally do, ranks
each by fit, and helps you decide what's worth bidding and how to get paid.
© Ramzi Balshe — all rights reserved. ✝ ICXC 2026.

## What's on it
- **Fetched & AI-matched:** the CanadaBuys open-data tender feed (Open Government
  Licence – Canada), filtered to Class-G light work (courier/parcel/LTL/small
  moves) and ranked against your truck, pickup city and lanes.
- **Also browse (launch links only, no data pulled):** 123Loadboard (your paid
  login), Ontario Tenders Portal, MERX, and van platforms (GoShare, Curri,
  Roadie, UniUni, uShip, Toolbx). These open on their own sites — nothing is
  republished onto your wall.
- **Firm numbers, no guessing:** you set your firm $/km. Your cost/km is computed
  exactly from *your* fuel price + van economy, with insurance+upkeep auto-added
  as an editable factor of fuel (default ×1.5). No invented market rates.
- **Worth-it calculator** on every job: type the real pay + km from the notice,
  it shows cost, profit and a verdict using your exact cost/km.
- **Get paid:** e-Transfer/invoice, direct EFT/wire to your legal name, or Stripe
  for cards. Built-in printable invoice generator.

## Deploy (get your live link)
1. Push this folder to a GitHub repo.
2. Netlify → **Add new site → Import from Git** → pick the repo → **Deploy**
   (build command blank, publish `.`, functions `netlify/functions`).
3. You get a permanent URL like `https://your-name.netlify.app`.
   Free static sites don't sleep or expire.

*(Drag-and-drop to app.netlify.com/drop gives a link in ~1 min but won't run the
functions — you'll see sample jobs + rule-based fit until you do a Git deploy.)*

## Environment variables (Netlify → Site settings → Environment variables)
| Variable | Turns on | Needed? |
|---|---|---|
| `ANTHROPIC_API_KEY` | AI fit-ranking of jobs | optional (rule-based works without) |
| `STRIPE_SECRET_KEY` | Stripe card-payment onboarding | optional (e-transfer/EFT need nothing) |

Your SIN / ID / bank details are entered on **Stripe's** secure page, never on
this site.

## Confirm it's running
- Home page loads with the blue gradient + "The Balshe Haul Wall" header.
- Truck panel saves; cost/km line shows once you enter fuel price + economy.
- "Find jobs" pulls real tenders (not the `[SAMPLE]` cards) — that confirms the
  `jobs` function + CanadaBuys feed are live.
- A job card's "Is it worth it?" shows profit when you type pay + km.
- "Get paid" opens; "Make an invoice" opens a printable invoice.

## Files
```
index.html
netlify.toml
netlify/functions/
  jobs.js            Class-G-filtered CanadaBuys feed
  match.js           AI fit-ranking (needs ANTHROPIC_API_KEY; falls back to rules)
  stripe-connect.js  Stripe onboarding link (needs STRIPE_SECRET_KEY)
```
