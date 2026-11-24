import type { Pool } from "pg";
import type { PushConfig } from "./push.js";

export const reminderDays = [3, 7, 14, 30] as const;
const dayInMs = 24 * 60 * 60 * 1000;

export function reminderThreshold(elapsed: number) {
  return [...reminderDays].reverse().find((days) => elapsed >= days * dayInMs);
}

export async function deliverReminders(pool: Pool, send: PushConfig["send"], now = new Date()) {
  const candidates = await pool.query<{
    user_id: string; cycle: string; last_visit: Date; visit_at: string; endpoint: string; p256dh: string; auth_key: string;
  }>(`SELECT v.user_id, v.cycle, v.last_visit, v.last_visit::text AS visit_at, s.endpoint, s.p256dh, s.auth_key
    FROM visits v JOIN push_subscriptions s ON s.user_id = v.user_id
    WHERE v.last_visit <= $1::timestamptz - interval '72 hours'
    AND (s.expires_at IS NULL OR s.expires_at > $1)`, [now]);
  let delivered = 0;
  let failed = 0;
  for (const item of candidates.rows) {
    const threshold = reminderThreshold(now.getTime() - item.last_visit.getTime());
    if (!threshold) continue;
    const claimed = await pool.query(`INSERT INTO reminder_deliveries (user_id, cycle, endpoint, threshold)
      SELECT v.user_id, v.cycle, s.endpoint, $4
      FROM visits v JOIN push_subscriptions s ON s.user_id = v.user_id
      WHERE v.user_id = $1 AND v.cycle = $2 AND s.endpoint = $3 AND v.last_visit = $6::timestamptz
        AND (s.expires_at IS NULL OR s.expires_at > $5::timestamptz)
      ON CONFLICT DO NOTHING`, [item.user_id, item.cycle, item.endpoint, threshold, now, item.visit_at]);
    if (!claimed.rowCount) continue;
    try {
      await send({ endpoint: item.endpoint, keys: { p256dh: item.p256dh, auth: item.auth_key } }, {
        title: "북끄북끄", body: "오늘은 어떤 책을 읽었나요? 북카페에 이야기를 남겨 봐요.", path: "/record",
      });
      delivered++;
    } catch (error) {
      failed++;
      const status = (error as { statusCode?: number })?.statusCode;
      if (status === 404 || status === 410) {
        await pool.query("DELETE FROM push_subscriptions WHERE endpoint = $1 AND user_id = $2 AND p256dh = $3 AND auth_key = $4",
          [item.endpoint, item.user_id, item.p256dh, item.auth_key]);
      }
    }
  }
  return { delivered, failed };
}
