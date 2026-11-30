# Chairvana compact booking visual review

| Screen | Approved mockup | Before | After |
| --- | --- | --- | --- |
| Phone booking · Light | [Light reference][light] | [![Light booking before](phone-light-before.png)](phone-light-before.png) | [![Light booking after](phone-light-after.png)](phone-light-after.png) |
| Phone booking · Dark | [Dark reference][dark] | [![Dark booking before](phone-dark-before.png)](phone-dark-before.png) | [![Dark booking after](phone-dark-after.png)](phone-dark-after.png) |
| Tablet Today · Light | [Light reference][light] | [Light fixture](today-light-baseline.png) · [Below the fold](today-light-baseline-below.png) | Signed-in review pending |
| Tablet Today · Dark | [Dark reference][dark] | [Dark fixture](today-dark-baseline.png) · [Below the fold](today-dark-baseline-below.png) | Signed-in review pending |

[light]: https://chatgpt.com/library?file_id=libfile_f753c81565e081919ca47e48edbc5b31&account_id=personal
[dark]: https://chatgpt.com/library?file_id=libfile_e33d84e05350819189979252810c83f7&account_id=personal

## Capture settings

The baseline came from commit `5d314fb5b5b0e2c3b8084765dcd4e85798ba4c32`. The updated booking captures came from `codex/chairvana-compact-booking`. Both used local Chromium with a device scale factor of 1 and the system Light or Dark preference emulated. The Next.js dev indicator was hidden during capture.

- **Booking** used `/demo/book` at 390 × 844 CSS px with touch and mobile viewport settings. Juniper & Ash Salon starts with All Over Color + Style selected, with three times on December 1. Tap Next, select 10:30 AM and return to the top before capturing. The demo header and notice are specific to this route, which uses the same booking wizard as the guest page.
- **Today** used `/dev/today` at 1024 × 768 CSS px with touch enabled. The development fixture uses the shared rail and Today view with three sample appointments, including a pending deposit. It shows the existing agenda actions, status labels and gaps. The signed-in salon switch and staff permissions still need verification with an authorized test salon.
- **Reflow** was checked at [360 × 800 booking](phone-light-360-reflow.png), [768 × 1024 booking](booking-light-768-reflow.png) and [768 × 1024 Today](today-light-768-reflow.png).

## Review notes

The phone follows the reference order from salon cover to service, date, times and Continue. Back shares the action row. The panel retains the salon time zone and places the stylist, First available and waitlist in a single disclosure beneath Continue. On desktop the estimate and actions remain in the sidebar.

Browser checks covered unselected and selected slots, touch, keyboard disclosure, Continue and Back in both directions, the policy and deposit flow, waitlist, 200% root text size at 360 px and desktop controls. A temporary local fixture exercised loading, an empty date, a failed availability request, a removed slot, a slot taken before submission and a salon-configured teal accent. No customer data or payment details were used.

## Local timing sample

These are medians over seven measured runs per revision at 390 × 844 in one Chromium environment, using the demo’s local data. Slot and selection times end at the relevant DOM update. Typing time ends at the next animation frame after the Notes input event.

| Interaction | Before | After |
| --- | ---: | ---: |
| Next tap to available slots | 124.1 ms | 154.3 ms |
| Slot tap to selected state | 36.2 ms | 27.6 ms |
| Notes typing to next frame | 11.2 ms | 10.5 ms |

The sample includes Next.js development-mode work. Production timing and live availability latency remain open for the performance review.
