import { connection } from "next/server";
import { cronAuthorized } from "@/lib/push/cron";
import { deliverDailyAlerts } from "@/lib/push/run";
import { PushConfigError } from "@/lib/push/store";

export async function GET(request: Request) {
  await connection();
  if (!cronAuthorized(request.headers.get("authorization"))) {
    return new Response("Unauthorized", { status: 401 });
  }
  try {
    const result = await deliverDailyAlerts();
    return Response.json({ ok: true, ...result });
  } catch (error) {
    if (error instanceof PushConfigError) {
      return Response.json({ error: error.message }, { status: 503 });
    }
    console.error("daily alerts failed", error instanceof Error ? error.message : "unknown");
    return Response.json({ error: "Alert run failed" }, { status: 500 });
  }
}
