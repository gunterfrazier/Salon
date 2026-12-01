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
