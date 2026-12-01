# Chairvana design polish

The Light and Dark booking and Today references guide this pass. The starting point is [main at 1f4af80](https://github.com/gunterfrazier/Salon/tree/1f4af800073f1578ca487222a5425ab1462ac50c), with the existing [before and after captures](media).

| Phase | Deliverable | Verify |
| --- | --- | --- |
| P1 | Share page titles, actions and controls across Calendar and Today | Both themes, keyboard focus, long salon names and phone reflow |
| P2 | Compact Calendar navigation and meaningful day position. Move secondary Today options below the primary action | Busy, empty and closed days, day/week/month views, deep links and position restoration |
| P3 | Front desk arrival and checkout shortcuts, kiosk and displays, and a client preparation summary | Eligible roles, walk-ins, appointment links and recent formula |
| P4 | Stock-first Inventory, a choice of color or general product entry, and Sell totals and payment feedback | Search, stock saves, permission restrictions and checkout in a test salon |
| P5a | Playback-first Screens, optional templates, and a clearer editing and Studio workflow | Add, preview and publish a slide with sample media, then open playback controls |
| P5b | Adopt the shared patterns on reports, Reviews, Team, staff scheduling, Time clock and Settings | Staff route review in both themes, with separate TV and kiosk checks |
| P6 | Bring the compact booking hierarchy to services, guest details, deposit, confirmation and waitlist | Full test booking, validation, stale availability and custom salon branding |

Each PR records the tested role, routes, viewport and theme with its comparisons. Use 390 × 844 for booking, 1024 × 768 for Today, and 360 × 800 and 768 × 1024 for reflow. Use the same sample data and local environment for timing comparisons. Run lint, typecheck, the Postgres-backed test suite and the Cloudflare build before merging. Keep staffing expansion, wholesale and AI in their existing feature backlog.

## Visual review

| Surface | Light | Dark |
| --- | --- | --- |
| Phone booking, 390 × 844 | [Before](media/design-polish/p6/booking-light-before.png) · [After](media/design-polish/p6/booking-light-after.png) | [Before](media/design-polish/p6/booking-dark-before.png) · [After](media/design-polish/p6/booking-dark-after.png) |
| Tablet Today, 1024 × 768 | [Before](media/design-polish/p2/today-light-before.png) · [After](media/design-polish/p2/today-light-after.png) | [Before](media/design-polish/p2/today-dark-before.png) · [After](media/design-polish/p2/today-dark-after.png) |
| Booking details | [Before](media/design-polish/p6/details-light-before.png) · [After](media/design-polish/p6/details-light-after.png) | [Before](media/design-polish/p6/details-dark-before.png) · [After](media/design-polish/p6/details-dark-after.png) |
| Deposit instructions | [Before](media/design-polish/p6/deposit-light-before.png) · [After](media/design-polish/p6/deposit-light-after.png) | [Before](media/design-polish/p6/deposit-dark-before.png) · [After](media/design-polish/p6/deposit-dark-after.png) |
| Booking confirmation | [Before](media/design-polish/p6/confirmation-light-before.png) · [After](media/design-polish/p6/confirmation-light-after.png) | [Before](media/design-polish/p6/confirmation-dark-before.png) · [After](media/design-polish/p6/confirmation-dark-after.png) |

The tall photo remains on service and time selection. Booking details, deposit instructions and confirmation use a compact salon-name header so the guest can see the next action sooner. The demo banner and sample salon name identify the test fixture. The signed-in Today recheck used the active test salon's appointments. [Light](media/design-polish/p6/today-light-after.png) · [Dark](media/design-polish/p6/today-dark-after.png)

At 390 × 844, the first busy Calendar appointment moved from 1,133 px to 416 px from the top of the viewport in both themes. The same local route-to-heading spot check measured 1,390 → 1,142 ms in Light and 1,146 → 931 ms in Dark. The browser review also exercised Calendar position restoration, 200% zoom, the Reports chart at 360 px, kiosk lookup and reset, and signed-out TV playback.

The tenant booking fixture exercised a short mobile number, a server-rejected email, a competing booking, selection of a replacement slot without re-entering contact details, a guest waitlist signup and a staff-confirmed deposit. A promo reduced a $114 service to $2, and the deposit was capped at $2. Demo confirmation used simulated payment. Retail checkout recorded cash in the test salon. The Screens photo was served from a local fixture.

Three warm local production-build runs per branch at 390 × 844 compared P5b with the integrated build. Median route-to-input was 532 → 597 ms on Clients and 546 → 484 ms on Inventory. Typing-to-result was 39 → 39 ms and 69 → 42 ms, respectively. Demo booking reached its first control in 130 → 117 ms and showed slots after a date tap in 63 → 62 ms. These browser spot checks include local request and automation time.
