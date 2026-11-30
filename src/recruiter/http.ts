import { connectContact, ContactActionError } from "./connect.ts";
import { sendFollowup } from "../outreach/drafts.ts";

type Broadcast = (event: unknown) => void;

function positiveId(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : null;
}

function optionalText(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/**
 * POST /api/recruiters/connect {id, note} and POST /api/outreach/send {id, message}:
 * what the user sends to LinkedIn from Contacts. `busy` reports an agent run or
 * diagnostic that drives the same LinkedIn browser, so both wait for it.
 */
export async function handleContactActions(path: string, req: Request, busy: () => boolean, broadcast: Broadcast): Promise<Response> {
  if (req.method !== "POST") return Response.json({ error: "Method not allowed." }, { status: 405 });
  if (busy()) return Response.json({ error: "Wait for your agent to finish before sending from Work Tracker; it uses the same LinkedIn session." }, { status: 409 });
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const id = positiveId(body?.id);
  if (!id) return Response.json({ error: "Expected a positive id." }, { status: 400 });
  try {
    if (path === "/api/recruiters/connect") {
      const result = await connectContact(id, optionalText(body?.note));
      broadcast({ type: "changed", table: "recruiters" });
      broadcast({ type: "changed", table: "outreach_attempts" });
      return Response.json(result);
    }
    const attempt = await sendFollowup(id, optionalText(body?.message));
    broadcast({ type: "changed", table: "outreach_attempts" });
    return Response.json(attempt);
  } catch (error) {
    const status = error instanceof ContactActionError ? error.status : 502;
    return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status });
  }
}
