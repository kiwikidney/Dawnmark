import { emptySent, locationChanged, pruneSent } from "@/lib/push/alerts";
import { getPushStore } from "@/lib/push/store";
import type { PushKeys, PushPrefs } from "@/lib/push/types";
import { isoDateInZone } from "@/lib/time";

export async function savePushSubscription(input: { endpoint: string; keys: PushKeys; prefs: PushPrefs }): Promise<void> {
  const store = getPushStore();
  const existing = await store.get(input.endpoint);
  const timeZone = input.prefs.location.timezone;
  const today = isoDateInZone(new Date(), timeZone);
  const reset = !existing || locationChanged(existing.prefs.location, input.prefs.location);
  const sent = reset ? emptySent() : existing.sent;
  await store.upsert({
    endpoint: input.endpoint,
    keys: input.keys,
    prefs: input.prefs,
    sent: {
      days: pruneSent(sent.days, today, timeZone),
      fronts: pruneSent(sent.fronts, today, timeZone),
    },
    updatedAt: new Date().toISOString(),
  });
}
