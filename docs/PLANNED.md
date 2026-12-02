# Planned features (being refined, not built yet)

**Ground rule:** policy choices belong to each salon. Chairvana offers the options and sensible defaults. It never picks one rule for everyone. Every feature below is optional and off until the salon turns it on.

Suggested build order: 1. Services and groups editor, 2. Account types and joining a salon, 3. Licenses and ID, 4. Sick days (texts need Twilio), 5. Walk-ins.

## 1. Services and groups editor (built)
- Add, edit, reorder and archive services and their groups (Color, Cuts…). Today the menu only comes from the list loaded at setup.
- Per service: price, time, processing time, deposit, bookable online, and **who offers it**.
- The salon shows every service it offers. Each stylist only takes the ones they're set up for. This already applies to online booking. **New appointment** in the app should also warn, the same way it warns for a double-booking.
- Each salon decides whether stylists can have their **own price or time** for a service (for example senior and junior pricing).

## 2. Account types and joining a salon (built, except below)
Who keeps the clients when someone leaves: built (Team → When someone leaves). Still to do: team discounts (with subscriptions/billing). Suspended dates are recorded so billing can skip them once subscriptions exist.
- **Client, stylist, salon owner.** One login can hold more than one of these, with a switcher. Sign-up asks which one you are.
- **Salon owner (primary account holder):** registers the salon and has admin control.
- **Stylist:** gets a solo business right away: clients, booking and payments.
  - **Ask to join a salon:** the owner gets the request and accepts or denies it.
  - While a request is pending, the stylist keeps using their own business. They don't see the salon's name or information, and team discounts don't apply.
- **Join code or QR code from the owner:** signs the stylist up, approves them and links them to the salon automatically. Each code has a role, an expiry, and is one-time or reusable.
- **Suspend** (for example medical leave):
  - the stylist is hidden from booking and can't sign in;
  - next month isn't charged until they're reinstated;
  - their upcoming appointments go through the sick-day steps.
- **Remove:** unlinks the stylist from the salon.
- **Who keeps the clients** when a stylist joins or leaves is set by each salon, and can differ by stylist type (booth renter, commission, hourly).

## 3. Licenses and ID (licenses, confirmation and reminders built; photo ID waits on Stripe)
- Upload the license (photo or PDF) with its number, state and expiry date, stored privately.
- Renewal reminders 90, 60 and 30 days before expiry. The salon can choose to stop expired stylists from being booked.
- **License check:** there's no national service, so each state board's lookup is used. To start, it's confirmed by hand with a link to the board's lookup page. Automatic checks can be added state by state.
- **Photo ID:** Stripe Identity (ID plus selfie, about $1.50 per check). Stripe keeps the ID images; Chairvana doesn't. This waits on the Stripe account.

## 4. Sick days and substitutes (built; texts to clients start once Twilio is approved, email works now)
- "Out sick" for a day or a range of days lists the affected appointments. The salon's settings decide what happens next.
- **Notify and reschedule:** each client gets a link to rebook.
- **Substitutes, if the salon allows them:** the link also shows other stylists at the salon who do that service and have real openings.
- **Credits and discounts:** optional, and the salon or stylist chooses whether to offer them. Each option has its own amount (dollars or percent) and its own **who pays** split (salon, stylist, or shared), set when the option is set up. Example amounts:

  | Client's choice | Example |
  |---|---|
  | Different stylist, same window | $5 credit |
  | Different stylist, different window | $10 credit |
  | Same stylist, different day | 20% off |
  | Different stylist, different day | 5–10% off |
- **Stacking:** each salon decides whether credits, discounts and promo codes can be combined.
- **How offers work:**
  - only times that are really open are offered, checked again at the moment the client picks one;
  - first come, first served, with no holds;
  - an offer disappears when its time is gone or it expires;
  - the credit lands on the client's account and applies automatically at checkout;
  - deposits move to the new appointment.

## 5. Walk-ins (built; "almost up" texts start once Twilio is approved, email works now)
- Off, or on. The salon runs one of three ways: **appointments only**, **both**, or **walk-ins only** (barbershops).
- **Joining the queue:** at the check-in tablet, at the front desk, or online if the salon allows it. The client picks a stylist or **next available**. A walk-in only fits into a gap before that stylist's next appointment.
- **Assignment, a stack of rules the salon sets:**
  1. **Who can take walk-ins:** everyone, commission stylists only, or a chosen list. They must offer the service and be working now.
  2. **How the next person is picked:**
     - fixed order (seniority, or a specific stylist first);
     - rotation, reset daily or weekly or carried over;
     - balanced, so everyone gets about the same over a set period;
     - whoever is free soonest.
  3. **Fallback:** next available.
  4. If the client asks for a specific stylist, that always comes first.
- **How a turn is counted** is the salon's choice: full turn per visit, quick services as a half turn, by minutes, or by dollars.
- **Wait times:**
  - each stylist's estimate is the time left on their current client, plus the people ahead in their queue, plus any appointment coming up;
  - **Anyone** shows the shortest wait;
  - estimates show as ranges ("about 20–30 min") on the booking page and the waiting-area TV;
  - optional "you're almost up" text (needs Twilio).

## 6. Team, locations and pay (decided Nov 28; building in this order)
1. **Display names (built).** Each person sets the name the calendar, booking page and texts show, on their Account page. New accounts no longer use the first part of the email; anyone whose name still looks like an email is asked for one.
2. **Booth renters and policy scope (built: Account → Your calendar; Settings → Policies → Who these policies apply to).**
   - A booth renter decides who at the salon can see their calendar (just them, or the front desk too) and who can book for them (just them, the front desk, or anyone with booking access), and whether clients can book them online.
   - Salon policies that differ by stylist type say which they apply to: **commission**, **booth rent**, or **both**. This covers sick days and substitutes, own prices and times, walk-ins, and who keeps the clients.
3. **Stylists at several salons (built).** One login can now be on several teams (the first schema allowed only one). Booked time at their other salons blocks the same time everywhere, shown as plain busy time. Hours, services and availability are kept per salon. Each salon's calendar and booking page shows that stylist only for the days and hours they work there.
4. **Several locations, one owner (built: Locations page; combined reports still to do).** Locations are linked in a group at the top (switch between them, see them side by side in reports) and stay separate for everyday use: their own calendar, team, clients, hours and settings.
5. **Time clock, schedules and hourly pay (built: Time clock, Staff schedule, Pay).**
   - Clock in and out in the app, allowed only on-site: the phone's location is checked at the moment of clocking in or out (salon address + radius set by the salon), with a manager override and a note.
   - Staff schedule (shifts by week), timesheets with edits logged, overtime.
   - Pay types: commission (existing), hourly, hourly + commission, booth rent. Earnings to date for the salon and the employee.
   - **Later, with the native Android app:** flag anyone who leaves the premises during a shift without clocking out (needs background location, which a web app can't do). Kept on the list for the native app.
6. **Booth rent payments (reminders and balances built; in-app payments wait on Stripe).**
   - Now: due dates, reminders before the due date and when past due (text/email/push), and the salon logs payments received in person (existing).
   - With Stripe: pay rent in the app and set up autopay.
7. **Accounting and payroll (exports built: Reports → QuickBooks journal, Time clock → timesheets, Pay → payroll CSV; direct QuickBooks connection still to do).** Exports ready for QuickBooks (and Gusto/ADP/other payroll) of pay, hours, rent and sales; a direct QuickBooks Online connection after that.

## 7. Screens: themes and branding (decided Nov 28)
Full review and phased plan: the "Chairvana Screens: Signage Review & Build-Out Plan" doc.
- **Chairvana.app badge (built):** "Chairvana.app" and the mark as a thin, quiet strip across the bottom. On phones it sits inside the tab bar, under the buttons; on pages without a tab bar it is the last line of the page. TV screens keep a small corner mark so slides aren't cut into. It never takes taps.
- **Phase 1 built (Nov 28):** Screens → Look: pick one of the five Studio themes, its accent (or your brand color), a theme background or your own photo or video with a darken/lighten slider; the credit shows bottom left. Stock library waits on the Pexels key; transitions and layouts are Phase 2.
- **Phase 2 built (Nov 28):** Screens → Layout and motion: full screen, a side panel (walk-in wait, booking code, open times today, or open/closed), a ticker (your lines plus active specials), or both; slides fade, slide across, zoom or cut; gentle motion (slow photo zoom, headlines rise in) with a switch for less motion. Devices set to reduce motion get none.
- **Chairvana Studio themes:** designed by Chairvana, credited "A Chairvana.app Studio Design" with a studio logo; layout, credit and motion locked; salons adjust colors from the theme's palette, their logo and photos, fonts from the theme's pairings and overlay strength. Paid themes are priced per theme or pack when released and can't be shared to the free library.
- **Free package (decided):** all five themes free with the app: Midnight (default), Linen, Blush, Barber Classic, Sage Spa. Seasonal and holiday themes are paid packs; other options later.
- **Salon-made themes:** private unless the salon agrees to share them in the open library; others can copy, never change, a shared theme.
- **Weather:** a small paid add-on; Open-Meteo for the demo and testing only.
- **Stock media:** Pexels once the API key is approved; a curated set until then.
