# Chairvana: everything still to do

_Updated Dec 4, 2026. One list combining [CHECKLIST.md](CHECKLIST.md), [ROADMAP.md](ROADMAP.md), [PLANNED.md](PLANNED.md), open pull requests and the issues we've spotted. Tick items off as you go._

## 1. Do first (security and quick wins)

- [ ] Cloudflare: delete the API token made for Claude (starts with `cfut_`). Dashboard → My Profile → API Tokens.
- [ ] Supabase: delete the personal access token made for Claude (Account → Access Tokens).
- [ ] Sign in once with the email link, then **Account → Set a password**. Have Karissa do the same.
- [x] Review and merge (or close) **PR 85: product variants and configurable pricing** (merged Dec 4).
- [ ] Check the shop logo on a phone after PR 82 (it sat over the model's face and touched the left edge).
- [ ] If your confirmation message was customized, add `{calendar_link}` to it in **Settings → Notifications**.

## 2. Business setup (unblocks texting and payments)

- [ ] Decide which business runs chairvana.app; form the LLC if planned.
- [ ] Get an EIN (free at IRS.gov, "Apply for an EIN online"; never pay a third-party site).
- [ ] Make **hello@chairvana.app** work: Purelymail, or free Cloudflare Email Routing to your Gmail.
- [ ] Twilio: register for business texting (A2P 10DLC, low-volume standard brand) with the EIN; buy a local number. Links and opt-in wording are in [CHECKLIST.md](CHECKLIST.md) → Texting and email.
- [ ] Add the Twilio keys in Cloudflare (Workers → salon → Settings → Variables and Secrets): `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_MESSAGING_SERVICE_SID` (or `TWILIO_FROM`).
- [ ] Twilio webhook: Request URL `https://chairvana.app/api/twilio/inbound` (HTTP POST), so STOP/START update "OK to text".
- [ ] **Messages → Send me a test text.**
- [ ] Email to clients: Cloudflare Workers Paid ($5/month), or a free Brevo account (`BREVO_API_KEY`, `EMAIL_FROM`).
- [ ] **Account → Send me a test email.**
- [ ] Supabase sign-in emails through Cloudflare SMTP (settings in [CHECKLIST.md](CHECKLIST.md)).
- [ ] Stripe: set up the account ([STRIPE_SETUP.md](STRIPE_SETUP.md)).

## 3. Salon setup in the app

- [ ] **Settings → Salon:** address, phone, about, web address (puts you in nearby search).
- [ ] **Settings → Schedule:** confirm the salon time zone; check closed holidays; add days off.
- [ ] **Services:** prices for the 9 services marked "price needs review".
- [ ] **Payments:** turn on the apps you take (Venmo, Cash App, Zelle, PayPal…) and add handles.
- [ ] **Team → Schedule & services** for Karissa: title, bio, calendar color, hours.
- [ ] **Team:** if Gunter doesn't do hair, turn off **Takes appointments**.
- [ ] **Settings → Forms:** add starter forms and read the consent wording.
- [ ] **Account** (each person): alert mobile number, **Turn on alerts on this device**, **Send a test**.
- [ ] **Messages:** read the wording; add the Google review link if you want review requests.
- [ ] **Clients:** tick **OK to text** for clients who agreed.
- [ ] **Inventory:** add the Kenra and Redken shades you stock, sizes, costs and SalonCentric / CosmoProf item numbers; do a first **Count**.
- [ ] Send Claude Karissa's usual **Kenra mixing ratios**.

## 4. Waiting on outside approval

- [ ] Shopify app approval, then add `SHOPIFY_API_KEY`, `SHOPIFY_API_SECRET`, `SHOPIFY_TOKEN_KEY` (product sync is built after).
- [ ] Supplier program contracts (stays off until `FEATURE_SUPPLIER_PROGRAM=1`).
- [ ] SalonInteractive partner inquiry, for automatic SalonCentric ordering.
- [ ] Pick a phone and email provider for the Inbox; before launch test devices, routing, voicemail and emergency calls.

## 5. Decisions (some need legal or tax advice)

- [ ] Does the no-processing-fee policy cover salon items sold in Chairvana's own online shop?
- [ ] Sales tax and merchant handling per order type; marketplace-facilitator obligations.
- [ ] Supplier commission basis, how discounts and refunds affect it, and allowed price floors.
- [ ] Consent rules for promotional texts and email; call-recording notice.
- [ ] Can one cart ever hold items from different sellers?

## 6. To build once Twilio or Stripe is ready

- [ ] Text-message sign-in for clients without an email (Twilio).
- [ ] Card payments and Tap to Pay on Android (Stripe).
- [ ] Card on file with automatic no-show and late-cancel fees (Stripe).
- [ ] Paid online shop orders, shipping and online gift card purchases (Stripe).
- [ ] Memberships with monthly billing (Stripe).
- [ ] Booth rent paid in the app and autopay (Stripe).
- [ ] Photo ID checks with Stripe Identity.
- [ ] Payout matching (Stripe).

## 7. To build (no outside setup needed)

- [ ] Combined reports across locations.
- [ ] Direct QuickBooks Online connection (exports already work).
- [ ] Report: which featured look or stylist profile led to a booking.
- [ ] Report: retail sales tied to visits.
- [ ] Report: profit per chair hour.
- [ ] Configure AI drafts for a test location and measure quality before inbound automation.
- [ ] Book from Instagram, Google and Facebook; Reserve with Google.
- [ ] Shop: product photos for real (non-demo) products as they're added.
- [ ] Later: AI receptionist and missed-call text-back.
- [ ] Later, with a native Android app: flag anyone who leaves during a shift without clocking out.

## 8. Launch (last)

- [ ] Android app packaging for the Play Store.
- [ ] Salon subscriptions (check Google Play's billing rules first).
- [ ] Open self-serve salon sign-up.

## 9. Testing by hand

Step-by-step checks are in [CHECKLIST.md](CHECKLIST.md) Part 2. Tick each area once it's been through:

- [ ] Sign-in
- [ ] Calendar (as the owner)
- [ ] Online booking (pretend client), including booking from another time zone and **Add to calendar**
- [ ] Customer account and portal
- [ ] Waitlist
- [ ] Forms
- [ ] Gift cards and packages
- [ ] Pay
- [ ] Inventory
- [ ] Reviews and marketing
- [ ] Promo codes, loyalty and referrals
- [ ] Booking and team access
- [ ] Check-in kiosk (tablet)
- [ ] Team and roles (pretend employee)
- [ ] Salon sign-up and approval
- [ ] Inventory, sales and reports
- [ ] Alerts and messages
- [ ] Look, studio and extras (Screens, including a non-touch TV)
- [ ] Team, locations and pay
- [ ] Front desk, printing and scanners
- [ ] Setup wizard, features and phone booking
- [ ] Shop (demo boutique on a phone)
