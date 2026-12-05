import { describe, expect, it } from "vitest";
import { cleanArticle, cleanNewTicket, firstReplyDue, queueOrder, searchArticles, slugify } from "./tickets";

describe("support tickets", () => {
  it("cleans a new ticket and picks a priority from the topic", () => {
    expect(cleanNewTicket({ topic: "bug", subject: "  Calendar   blank ", body: "It shows nothing today", pageUrl: "/app/calendar?d=1" })).toMatchObject({ ok: true, value: { topic: "bug", subject: "Calendar blank", priority: "high", pageUrl: "/app/calendar?d=1" } });
    expect(cleanNewTicket({ topic: "idea", subject: "x", body: "please add" }).ok && cleanNewTicket({ topic: "idea", subject: "x", body: "please add" })).toMatchObject({ value: { priority: "low" } });
    expect(cleanNewTicket({ topic: "booking", subject: "x", body: "can't book", urgent: true })).toMatchObject({ value: { priority: "urgent" } });
    expect(cleanNewTicket({ topic: "nope", subject: "x", body: "hello there", pageUrl: "https://evil.com" })).toMatchObject({ value: { topic: "other", pageUrl: null } });
    expect(cleanNewTicket({ subject: "", body: "hello" })).toMatchObject({ ok: false });
  });

  it("knows when a first reply is late, and puts late tickets first", () => {
    const now = new Date("2026-12-05T12:00:00Z");
    const t = (priority: string, created: string, first: string | null = null) => ({ priority, created_at: created, first_response_at: first });
    expect(firstReplyDue(t("urgent", "2026-12-05T10:30:00Z"), now).late).toBe(true);
    expect(firstReplyDue(t("urgent", "2026-12-05T10:30:00Z", "2026-12-05T10:40:00Z"), now).late).toBe(false);
    expect(firstReplyDue(t("normal", "2026-12-05T10:00:00Z"), now)).toMatchObject({ late: false, minutesLeft: 1320 });
    const list = [t("low", "2026-12-01T00:00:00Z"), t("high", "2026-12-05T11:00:00Z"), t("urgent", "2026-12-05T11:30:00Z"), t("normal", "2026-12-05T11:00:00Z")];
    expect(queueOrder(list, now).map((x) => x.priority)).toEqual(["low", "urgent", "high", "normal"]);
  });

  it("makes article addresses and searches articles", () => {
    expect(slugify("How do I print receipts?")).toBe("how-do-i-print-receipts");
    expect(cleanArticle({ title: "Print receipts", body: "x", published: true })).toMatchObject({ ok: true, value: { slug: "print-receipts", published: true } });
    const arts = [{ title: "Set up a printer", summary: "", body: "receipt printer bluetooth" }, { title: "Deposits", summary: "", body: "card on file printer" }];
    expect(searchArticles(arts, "printer").map((a) => a.title)).toEqual(["Set up a printer", "Deposits"]);
    expect(searchArticles(arts, "bluetooth printer").map((a) => a.title)).toEqual(["Set up a printer"]);
  });
});
