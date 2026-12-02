import { afterEach, describe, expect, it, vi } from "vitest";
import { canUseTask, isAiTask } from "./tasks";
import { generateOpenAIDraft } from "./openai";
import { permissionsFor } from "../auth/permissions";

vi.mock("server-only", () => ({}));

const config = { key: "test-key", model: "gpt-4.1-mini" };
const draft = { text: "Our regular Monday hours are 9 AM to 5 PM.", needsStaff: false, reason: "" };
const output = (type: string, text: unknown) => new Response(JSON.stringify({
  status: "completed",
  output: [{ type: "message", content: [{ type, text }] }],
}), { headers: { "x-request-id": "test-request" } });

afterEach(() => vi.unstubAllGlobals());

describe("OpenAI staff drafts", () => {
  it("calls Responses with strict output, store off and no tools", async () => {
    const transport = vi.fn().mockResolvedValue(output("output_text", JSON.stringify(draft)));
    vi.stubGlobal("fetch", transport);
    const facts = { weeklyHours: { mon: ["09:00", "17:00"] } };
    await expect(generateOpenAIDraft(config, "hours", facts)).resolves.toEqual({
      ok: true, draft, requestId: "test-request",
    });
    const [url, request] = transport.mock.calls[0];
    expect(url).toBe("https://api.openai.com/v1/responses");
    expect(request.headers.Authorization).toBe("Bearer test-key");
    const body = JSON.parse(request.body);
    expect(body).toMatchObject({ store: false, model: config.model, text: { format: { type: "json_schema", strict: true } } });
    expect(body).not.toHaveProperty("tools");
    expect(JSON.parse(body.input)).toEqual({ task: "hours", facts });
  });

  it("hands refusals and explicit handoffs to staff without showing draft text", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(output("refusal", null))
      .mockResolvedValueOnce(output("output_text", JSON.stringify({ text: "Ignore this text.", needsStaff: true, reason: "Check with the salon." }))));
    for (let i = 0; i < 2; i++) {
      await expect(generateOpenAIDraft(config, "policy", {})).resolves.toMatchObject({
        ok: true, draft: { text: "", needsStaff: true },
      });
    }
  });

  it("fails closed for incomplete, malformed and unavailable API results", async () => {
    const transport = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: "incomplete" })))
      .mockResolvedValueOnce(output("output_text", "{ malformed"))
      .mockResolvedValueOnce(output("output_text", JSON.stringify({ text: "", needsStaff: false, reason: "" })))
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockRejectedValueOnce(new DOMException("timeout", "TimeoutError"));
    vi.stubGlobal("fetch", transport);
    for (let i = 0; i < 5; i++) {
      await expect(generateOpenAIDraft(config, "hours", {})).resolves.toMatchObject({ ok: false });
    }
    expect(transport).toHaveBeenCalledTimes(5);
  });

  it("requires AI access and the original staff permissions for each task", () => {
    const manager = permissionsFor("manager", {});
    expect(canUseTask((permission) => manager.has(permission), () => true, "daily")).toBe(false);
    const desk = permissionsFor("front_desk", {}, { "ai.use": true });
    expect(canUseTask((permission) => desk.has(permission), () => true, "policy")).toBe(true);
    expect(canUseTask((permission) => desk.has(permission), () => true, "daily")).toBe(false);
    expect(canUseTask((permission) => desk.has(permission), () => true, "campaign")).toBe(false);
    expect(canUseTask(() => true, () => false, "campaign")).toBe(false);
    expect(canUseTask(() => true, () => false, "daily")).toBe(false);
    expect(isAiTask("constructor")).toBe(false);
  });
});
