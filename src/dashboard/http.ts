import { db } from "../db/index.ts";
import { saveGoals } from "./goals.ts";
import { dashboard, dismissAction } from "./dashboard.ts";
import { DashboardError } from "./types.ts";

type Broadcast = (event: unknown) => void;

const notFound = () => Response.json({ error: "Not found." }, { status: 404 });
const notAllowed = () => Response.json({ error: "Method not allowed." }, { status: 405 });

async function body(req: Request): Promise<Record<string, unknown>> {
  const value = (await req.json().catch(() => null)) as unknown;
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new DashboardError("Expected a JSON object.");
  return value as Record<string, unknown>;
}

/**
 * GET /api/dashboard: the whole dashboard, derived on every read.
 * POST /api/dashboard/goals with `{ applications, connections, follow_ups }`: save the weekly targets.
 * POST /api/dashboard/dismiss with `{ key }`: hide one action until tomorrow.
 */
export async function handleDashboard(path: string, req: Request, broadcast: Broadcast): Promise<Response> {
  const rest = path.slice("/api/dashboard".length);
  try {
    if (rest === "") return req.method === "GET" ? Response.json(dashboard(db())) : notAllowed();
    if (rest !== "/goals" && rest !== "/dismiss") return notFound();
    if (req.method !== "POST") return notAllowed();
    const input = await body(req);
    if (rest === "/goals") {
      const goals = saveGoals(db(), input);
      broadcast({ type: "changed", table: "dashboard" });
      return Response.json(goals);
    }
    const result = dismissAction(db(), input.key, new Date());
    if (result.changed) broadcast({ type: "changed", table: "dashboard" });
    return Response.json(result);
  } catch (error) {
    if (error instanceof DashboardError) return Response.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
