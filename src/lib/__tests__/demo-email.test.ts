import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const send = vi.fn();
vi.mock("@/lib/resend", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/resend")>();
  return { ...actual, getResendClient: () => ({ emails: { send } }) };
});
vi.mock("@react-email/render", () => ({
  render: async (_node: unknown, options?: { plainText?: boolean }) => (options?.plainText ? "text" : "<p>html</p>"),
}));

import { shouldSkipEmailInDemo } from "@/lib/demo";
import { sendEmail } from "@/lib/send-email";

const base = { to: "customer@gmail.com", subject: "Hi", react: {} as never };

describe("demo mode email guard", () => {
  beforeEach(() => {
    send.mockReset();
    send.mockResolvedValue({ data: { id: "real-id" }, error: null });
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("does nothing when DEMO_MODE is not set", async () => {
    expect(shouldSkipEmailInDemo("order-status:DELIVERED")).toBe(false);
    await expect(sendEmail({ ...base, tag: "order-status:DELIVERED" })).resolves.toEqual({ ok: true, id: "real-id" });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("skips emails to other people, but answers ok so callers carry on", async () => {
    vi.stubEnv("DEMO_MODE", "true");
    for (const tag of ["order-status:OUT_FOR_DELIVERY", "order-status:DELIVERED", "order-status:CANCELLED", "supplier-order", "rider-earnings-summary"]) {
      await expect(sendEmail({ ...base, tag })).resolves.toEqual({ ok: true, id: "demo-skipped" });
    }
    expect(send).not.toHaveBeenCalled();
  });

  it("still sends emails that go to the person acting", async () => {
    vi.stubEnv("DEMO_MODE", "true");
    for (const tag of ["password-reset", "login-code", "order-confirmation"]) {
      await expect(sendEmail({ ...base, tag })).resolves.toEqual({ ok: true, id: "real-id" });
    }
    expect(send).toHaveBeenCalledTimes(3);
  });

  it("matches by exact tag or ':' prefix only", () => {
    vi.stubEnv("DEMO_MODE", "true");
    expect(shouldSkipEmailInDemo("order-status")).toBe(true);
    expect(shouldSkipEmailInDemo("order-statusX")).toBe(false);
    expect(shouldSkipEmailInDemo("order-confirmation")).toBe(false);
  });

  it("only the exact value \"true\" turns it on", () => {
    vi.stubEnv("DEMO_MODE", "false");
    expect(shouldSkipEmailInDemo("supplier-order")).toBe(false);
    vi.stubEnv("DEMO_MODE", "1");
    expect(shouldSkipEmailInDemo("supplier-order")).toBe(false);
  });
});