# Owner setup, features and phone booking

Built Dec 1, 2026 from the onboarding and mobile booking build plan, in four parts:

| Part | PR | What it adds |
| --- | --- | --- |
| 1. Feature settings | #45 | Settings → Features, one shared feature policy for menus, pages, actions and public links |
| 2. Owner setup | #47 | The six-step setup at `/app/setup`, saved per salon and resumable |
| 3. Phone booking | #48 | Full-photo phone booking, phone crop, shared phone preview |
| 4. Pilot and rollout | this | Rollout controls and pilot numbers on the Platform page |

## Rollout (Platform page)

Each experience has its own setting, so either can be paused on its own:

- **Owner setup** (`onboarding_wizard`): setup for owners, and holding a new salon's online booking until the owner publishes it.
- **Phone booking design** (`guest_booking_layout`): the full-photo booking screen on phones.

Each can be:
- **Off:** nobody gets it.
- **Pilot salons:** only salons on the list, plus new salons when "New salons join the pilot" is on.
- **Everyone.**

Pausing keeps everything salons set up and every booking. Salons that finished setup keep their features. A salon held for publishing can still turn on online booking in Settings → Features.

## Pilot numbers

- **Owner setup:** started, finished, booking published, and the middle time from starting setup to publishing. It also shows which step unfinished setups are on.
- **Guest booking, last 30 days:** guests who opened booking, reached day and time, reached their details, and booked. It also shows the share who continued from the step before, split by layout and for pilot salons.

These are counts only, with nothing about the guest. Each step is counted once per visit. The demo and the owner's preview aren't counted.

## Suggested pilot

1. Put a test salon in both pilots and run the checks in CHECKLIST.md ("Setup wizard, features and phone booking").
2. Turn on "New salons join the pilot" for Owner setup, so newly approved salons get it.
3. When pilot owners finish setup on their own and the photo design keeps or improves the booking numbers, switch each to Everyone.

## Demo salon (Intensity Salon)

Intensity Salon is the test salon. Migration `0067_demo_salon.sql` fills it with sample data for every feature and puts it in both pilots.

**What's in it**
- **Team:** Jordan Reyes (stylist, commission), Maya Chen (booth renter), Alex Rivera (manager who takes clients) and Tasha Brooks (front desk, hourly).
- **Clients and calendar:** 40 clients. Appointments run from six weeks ago to two weeks ahead, across every bookable team member, including Karissa.
- **Visit history:** checkouts with tips and retail, online deposits, no-shows and cancellations, color formulas and published reviews.
- **Selling:** 18 products (a few low or out of stock, all with barcodes), gift cards, packages, promo codes (WELCOME15, HOLIDAY10, GLOSS20), loyalty and referral rewards, and an open balance.
- **Front desk:** the waitlist, today's walk-in line, Maya's time off next week, and front desk shifts and time clock.
- **Messages:** inbox conversations, team chat and scorecard targets.
- **Settings:** every feature is on.

**No messages go out:** sample clients have no email, haven't agreed to texts, and use 555-01xx numbers.

**Platform page:** each salon has three buttons.
- **Refresh demo data** rebuilds it around today, so the calendar stays current.
- **Remove demo data** takes it all out.
- **Load demo data** fills another test salon.

A refresh also removes anything testers made for sample clients, sample team members or sample appointments. The salon's own records always stay.
