import { buildForecast } from "@/lib/scoring/model";
import { fetchOpenMeteo } from "@/lib/weather/open-meteo";
import { pruneSent, selectDayAlerts, selectFrontAlerts } from "@/lib/push/alerts";
import { sendPush } from "@/lib/push/send";
import { getPushStore } from "@/lib/push/store";
import type { PushSubscriptionRecord, SentAlerts } from "@/lib/push/types";
import { isoDateInZone } from "@/lib/time";

export type AlertRunResult = {
  subscribers: number;
  sent: number;
  removed: number;
  failed: number;
};

export async function deliverDailyAlerts(now = new Date()): Promise<AlertRunResult> {
  const store = getPushStore();
  const subscribers = await store.list();
  const result: AlertRunResult = { subscribers: subscribers.length, sent: 0, removed: 0, failed: 0 };

  for (const record of subscribers) {
    try {
      const outcome = await deliverOne(record, now);
      if (outcome === "gone") {
        await store.remove(record.endpoint);
        result.removed += 1;
        continue;
      }
      result.sent += outcome.sent;
      if (outcome.changed) {
        await store.upsert({ ...record, sent: outcome.sentState, updatedAt: new Date().toISOString() });
      }
    } catch (error) {
      result.failed += 1;
      console.error("alert delivery failed", error instanceof Error ? error.message : "unknown");
    }
  }

  return result;
}

async function deliverOne(
  record: PushSubscriptionRecord,
  now: Date,
): Promise<"gone" | { sent: number; changed: boolean; sentState: SentAlerts }> {
  const { prefs } = record;
  const weather = await fetchOpenMeteo(prefs.location);
  const timeZone = prefs.location.timezone;
  const days = buildForecast({
    now,
    timeZone,
    latitude: prefs.location.latitude,
    longitude: prefs.location.longitude,
    minutesBeforeSunrise: prefs.minutesBeforeSunrise,
    minutesAfterSunset: prefs.minutesAfterSunset,
    rut: prefs.rut,
    hours: weather.hours,
  });
  const today = isoDateInZone(now, timeZone);
  const sentState: SentAlerts = {
    days: pruneSent(record.sent.days, today, timeZone),
    fronts: pruneSent(record.sent.fronts, today, timeZone),
  };

  const messages = [
    ...selectDayAlerts({
      days,
      timeZone,
      huntingDays: prefs.huntingDays,
      includeGoodDays: prefs.includeGoodDays,
      previously: sentState.days,
      now,
    }),
    ...(prefs.coldFronts
      ? selectFrontAlerts({
          days,
          hours: weather.hours,
          timeZone,
          huntingDays: prefs.huntingDays,
          previously: sentState.fronts,
          now,
        })
      : []),
  ];

  let sent = 0;
  for (const message of messages) {
    const status = await sendPush({
      endpoint: record.endpoint,
      keys: record.keys,
      payload: { title: message.title, body: message.body, url: message.url, tag: message.tag },
    });
    if (status === "gone") return "gone";
    sent += 1;
    if (message.kind === "day") sentState.days[message.date] = message.level;
    else sentState.fronts[message.date] = message.rank;
  }

  const changed = JSON.stringify(sentState) !== JSON.stringify(record.sent);
  return { sent, changed, sentState };
}
