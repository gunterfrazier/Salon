# Chairvana Complete Buildout: implementation status

Tracks the build plan for buildout sections 01–05 and the first AI pilot.
Plan doc: "Chairvana Complete Buildout – Build Plan (Sections 01–05)".

Much of the buildout was already in place before this plan (staffing coverage, scheduling matrix,
time off and hours, kiosk, time clock, catalog variants and markup, front desk, gift cards, reports,
QuickBooks journal export). Each release below fills the gaps.

## Release 0 · Foundations
- **Business entities** (Locations page): the legal business that owns each location's money
  (`legal_entities`, `businesses.legal_entity_id`). Shared across a group of locations.
- **Approvals** (`/app/approvals`, permission `approvals.decide`): one queue for refunds, voids, big
  discounts, time clock fixes, shift overrides and price changes. One open request per thing; nobody
  but an owner approves their own request; decided requests are locked.
- **Activity log** (`/app/activity`): append-only `audit_events`. Records role and access changes,
  catalog price publishes and undos, entity changes and every approval decision.
- **KPI catalog** (`lib/reports/kpis.ts`): one definition per metric (numerator, denominator, date
  basis, better direction, minimum volume, maturity) for Overview, scorecard and reports.
- Tests: `foundations.db.test.ts` checks the one-open-request rule, decision locking, the audit trail
  can't be edited, entity constraints, and that signed-in staff only see their own location's rows.

## Release 1 · Front desk, inbox, kiosk and workforce gaps
- **Inbox** (`/app/inbox`, permission `inbox.use`, on for front desk, managers and owners): client
  texts to the salon number land in a thread (the Twilio webhook routes each text to the salon that
  last texted that client, then the one they last visited). Assign, close/reopen, per-person unread,
  and replies sent through the outbox with delivery status. Clients who replied STOP can't be texted.
  "Message in Inbox" on a client's profile starts a conversation. Email threads and phone calls
  wait on the provider decision.
- **Team chat**: a tab in the Inbox, kept apart from client threads.
- **Locked kiosk tablets** (`/app/devices`, linked from Front desk): lock a tablet to client check-in
  or the staff time clock. The tablet gets its own device key, the staff session on it is signed out,
  it opens `/k`, and only the exit PIN unlocks it. Lost tablets are turned off remotely. Wrong PINs
  pause the tablet (5 tries, then 5 minutes, doubling to an hour).
- **Staff time clock with PINs and breaks**: each person sets a PIN on Account; on the clock tablet
  they clock in, out, and start/end unpaid breaks (break minutes don't count as worked). Punches are
  never refused for staffing limits.
- **Ask to fix** on timesheets: staff without timesheet access request a correction; a manager
  approves it on the Approvals page, which applies it and keeps the original punch in the history.
- **Front desk "needs attention"**: approvals waiting, unread client messages, time off to review.

## Release 2 · Website and native store
- **Stylist profiles** (`/s/<salon>/stylists/<id>`): name, title, specialties, bio, typical hours,
  selected looks and photos, services, and a "Book with" button. Team → Schedule & services adds
  specialties and a switch to keep someone off the website (they stay bookable).
- **Featured looks** (Marketing → Featured looks; public `/s/<salon>/looks/<slug>`): before/after,
  goal, approach, aftercare, stylist, service to book, products used, "Book a consultation" and
  "Shop the routine". A look publishes only with the client's written OK recorded (enforced in the
  database). "Client withdrew OK" takes it down for good and deletes its photos, gallery copies too.
- **Product photos** (Inventory → Photos): up to five per product, first one leads.
- **Online shop** (`/s/<salon>/shop`): listed retail and merchandise with photos and stock ("Only 2
  left"). Orders are reserved for pickup and paid at the salon; stock is held for 3 days. The
  database locks each product while placing an order, so two buyers can't take the last unit, and
  prices always come from the catalog. **Sell → Online orders**: mark ready, "Picked up & paid"
  (records the retail sale, stock and payment in one step), or cancel (items go back on the shelf).
- Salon page: "Featured looks", "Shop" and "Profile" links.

Native checkout supports configurable unpaid pickup holds, per-product delivery, prepaid
pickup and U.S. shipping with a base plus per-extra-unit charge. Prepaid orders require the
salon's connected Stripe account. See [store checkout setup](STRIPE_SETUP.md#native-online-store-checkout).
Online gift card purchase and booking attribution from a look or stylist profile remain open.

## Release 3 · Reporting and close
Reports now has tabs: Overview, Scorecard, Clients, Build a report, Daily close. Every page uses the
same definitions as the Overview (the KPI catalog was aligned to them), so numbers agree.
- **Scorecard**: net sales, completed visits, average service ticket, chair utilization, rebooked at
  the visit, no-show rate and booked online, each with its counts (e.g. "10 of 210"), target and
  status. Rates hide until there's enough data. Owners and managers set targets (logged).
- **Daily close**: money taken by payment method for a salon day; count the drawer against starting
  cash plus net cash. Over or short by more than $1 needs a note. The server works out the expected
  cash itself, and a closed day is locked (database trigger) and logged.
- **Client insights**: active clients, first visits, a 60-day return rate counted only for clients old
  enough to tell, and follow-up lists (first visit with no next booking, lapsed, top clients), each
  showing texting consent and next visit.
- **Build a report**: service sales, visits or average ticket by week, month, weekday, category,
  service or stylist; a visit is counted once per group; CSV download; save views privately or shared.

Still to come: retail attachment and contribution per bookable hour (need retail sales tied to visits
and cost data), processor payout matching (needs Stripe), direct QuickBooks Online sync.

## Release 4 · Connected commerce (switched on separately)
Settings → **Online store** gathers every way to sell online.
- **Links to other shops (live now)**: up to three https links to the salon's own merch sites, shown on
  its page and shop, opened through `/s/<salon>/go/<key>`, which counts clicks (30-day count shown).
- **Shopify (off until configured)**: needs `SHOPIFY_API_KEY`, `SHOPIFY_API_SECRET` and
  `SHOPIFY_TOKEN_KEY` (32 random bytes, base64). Owner types their `.myshopify.com` store; install
  uses a one-time state and Shopify's signature; the access token is stored AES-GCM encrypted.
  Webhooks are verified, recorded once each (`webhook_events`), and `app/uninstalled` marks the
  connection. `external_id_map` names one inventory writer per item. Product sync comes after the app
  is approved by Shopify.
- **Supplier program (off until approved)**: `FEATURE_SUPPLIER_PROGRAM=1` plus
  `store_settings.supplierProgram = true` per salon. Programs, items with price floors and a
  consumer-resale flag, versioned commissions (base share of the minimum plus a share above it; the
  plan's $30/$36 → $12 example is a test), and an append-only payout ledger where reversals are new
  rows. Selling these items needs online payment and the approved seller, tax and fee policy.

Before switching either on: approve merchant accounts, tax mapping, fee policy and price-floor scope
(see the build plan's open decisions).


## AI staff pilot

The location owner can enable staff-reviewed drafts through the OpenAI Responses API.
Daily actions link to Calendar, Reports, Client insights and Inventory. Inbox can draft
from approved salon facts while keeping the thread out of the API request.
[Setup and rollout details](ai-pilot.md).

Staff can also open a linked conversation in Calendar, confirm an available appointment after reviewing the quote and deposit, and return to Inbox. Retries reuse the original appointment.
