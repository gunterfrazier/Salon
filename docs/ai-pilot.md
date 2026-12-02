# Chairvana AI pilot

The first release covers the staff tools and daily actions pilot in the complete buildout plan. Open **AI tools** in the staff menu or from **Front desk**. Authorized staff can also draft within an open **Inbox** conversation. The conversation is never included in the API request.

| Workflow | What staff can do |
| --- | --- |
| Front desk replies | Draft answers about weekly hours, online menu prices and durations, or standard booking policies. Hand client-specific questions to staff. |
| Live openings | Look up openings for a published service through the existing guest booking rules. Open the booking page to recheck availability before committing. |
| Staff-assisted Inbox booking | Open an active conversation linked to a client. Review a live opening, the quote and any required deposit with the client, then confirm through Calendar. |
| Staff-set processing reminders | In an active Calendar appointment, set a check or rinse reminder. A due check offers a staff-selected 2-, 4-, or 6-minute recheck. |
| Service stock forecast | Compare recorded supplies and active pickup holds against estimated use for the next seven salon days. Review visits with incomplete history. |
| Daily actions | Review unfinished visits, rebooking, recorded service sales, consented follow-up counts and low or out-of-stock items. The cards link to Calendar, Reports and Inventory. Use AI to summarize the evidence. |
| Marketing | Draft a text announcement from one published service and review it before copying. |
| Activity | Owners can see recent draft attempts, handoffs and recorded review or dismissal. |

## Enable a test location

1. Apply migration `0067_ai_pilot.sql` through the regular migration runner.
2. Set `OPENAI_API_KEY` as a **server runtime secret**. For Workers, set it on the intended worker and environment. For local development, use the shell environment or the ignored `app/.env.local`. Optionally set `OPENAI_MODEL` to a model that supports Responses structured outputs. The default is `gpt-4.1-mini`.
3. As the location owner, open **AI tools** and choose **Enable AI**. Grant **Use AI tools** to individual staff or roles in **Team** as needed. Each task checks the applicable staff permissions and location feature settings. **Pause AI** stops new drafts at that location.

The Responses API receives selected menu and policy facts or approved aggregate metrics. The draft flow has no field for pasted conversations, client contact details, notes, payment data or media. Requests set `store: false` and use structured output with no tools. The audit saves task, staff, location, date, provider request ID and outcome, including review or dismissal. It stores no prompt or draft body. Each location is limited to six attempts per rolling minute and 60 per rolling 24 hours.

The source cards use report definitions and current recorded stock, and label missing direct costs. An unfinished visit needs staff review. It is not proof of an unpaid sale. Availability is read from the booking engine. Staff booking review checks the chosen opening again at confirmation. A required deposit leaves the appointment pending, and retrying the same confirmation returns the original appointment. Model output can be edited and reviewed before copying. It cannot send messages, publish content, make bookings, or change money or staff records.

## Before expanding the pilot

Review real responses against the current menu and policy, verify handoffs for ambiguity, and measure draft quality and staff time saved. Validate cohort maturity and cost coverage before using the pilot to measure retention impact or estimate service profitability. The next rollout covers automated inbound booking and voice channel handoff, consultation and consented media with withdrawal. Each requires its own permissions, provider setup and validation.


Staff-assisted booking works with the existing Inbox and booking permissions. It uses migration `0070_inbox_booking_review.sql` and works with AI drafting paused. Use the open conversation’s **Review booking** action. If the conversation lacks a linked client, verify and select the client through the regular staff workflow. Conversation contents stay in Inbox, and booking notifications follow the location’s existing settings and contact consent.

Processing reminders are saved to the current browser for each appointment. Keep the appointment open to see the countdown and the due reminder. If you reopen it later in the same browser, it shows the saved deadline.
