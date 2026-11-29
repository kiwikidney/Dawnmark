import { connection } from "next/server";
import { vapidConfigured, vapidPublicKey } from "@/lib/push/send";

export async function GET() {
  await connection();
  const publicKey = vapidPublicKey();
  if (!publicKey || !vapidConfigured()) {
    return Response.json({ error: "Push is not configured" }, { status: 503 });
  }
  return Response.json({ publicKey });
}
