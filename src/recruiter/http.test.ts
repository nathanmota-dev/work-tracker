import { beforeEach, expect, test, vi } from "vitest";
import { handleContactActions } from "./http.ts";
import { connectContact, ContactActionError } from "./connect.ts";
import { sendFollowup } from "../outreach/drafts.ts";

vi.mock("./connect.ts", async (original) => ({ ...(await original<typeof import("./connect.ts")>()), connectContact: vi.fn() }));
vi.mock("../outreach/drafts.ts", () => ({ sendFollowup: vi.fn() }));

const broadcast = vi.fn();
const post = (body: unknown, method = "POST") => new Request("http://local/api", { method, ...(method === "POST" && { body: JSON.stringify(body) }) });
beforeEach(() => {
  broadcast.mockReset();
  vi.mocked(connectContact).mockReset().mockResolvedValue({ status: "pending", message: "Connection request sent.", noteSent: true });
  vi.mocked(sendFollowup).mockReset().mockResolvedValue({ id: 4, state: "followed_up" } as never);
});

test("connects a contact with its note and announces both changed tables", async () => {
  const response = await handleContactActions("/api/recruiters/connect", post({ id: 3, note: "Hi" }), () => false, broadcast);
  expect(await response.json()).toEqual({ status: "pending", message: "Connection request sent.", noteSent: true });
  expect(connectContact).toHaveBeenCalledWith(3, "Hi");
  expect(broadcast.mock.calls.map(([event]) => event.table)).toEqual(["recruiters", "outreach_attempts"]);
});

test("sends a follow-up with its edited message", async () => {
  const response = await handleContactActions("/api/outreach/send", post({ id: 4, message: "Hello", note: 1 }), () => false, broadcast);
  expect(await response.json()).toEqual({ id: 4, state: "followed_up" });
  expect(sendFollowup).toHaveBeenCalledWith(4, "Hello");
  expect(broadcast).toHaveBeenCalledWith({ type: "changed", table: "outreach_attempts" });
});

test("rejects other methods, a busy LinkedIn session and invalid ids before acting", async () => {
  const statuses = await Promise.all([
    handleContactActions("/api/recruiters/connect", post({}, "GET"), () => false, broadcast),
    handleContactActions("/api/recruiters/connect", post({ id: 1 }), () => true, broadcast),
    handleContactActions("/api/recruiters/connect", post({ id: "1" }), () => false, broadcast),
    handleContactActions("/api/outreach/send", new Request("http://local/api", { method: "POST", body: "{" }), () => false, broadcast),
  ].map(async response => (await response).status));
  expect(statuses).toEqual([405, 409, 400, 400]);
  expect(connectContact).not.toHaveBeenCalled();
  expect(sendFollowup).not.toHaveBeenCalled();
});

test("returns the action's own status, or 502 for an unexpected failure", async () => {
  vi.mocked(connectContact).mockRejectedValueOnce(new ContactActionError("Contact not found.", 404));
  const missing = await handleContactActions("/api/recruiters/connect", post({ id: 9 }), () => false, broadcast);
  expect([missing.status, await missing.json()]).toEqual([404, { error: "Contact not found." }]);
  vi.mocked(sendFollowup).mockRejectedValueOnce("MCP down");
  const failed = await handleContactActions("/api/outreach/send", post({ id: 9 }), () => false, broadcast);
  expect([failed.status, await failed.json()]).toEqual([502, { error: "MCP down" }]);
  expect(broadcast).not.toHaveBeenCalled();
});
