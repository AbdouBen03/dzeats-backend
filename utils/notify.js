import admin from "../config/firebase.js";
import pool from "../config/db.js";

// FCM codes meaning the stored token is dead: keep sending to it and every
// future notification for that user fails silently, so clear it.
const DEAD_TOKEN_CODES = new Set([
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
  "messaging/invalid-argument",
]);

const clearFcmToken = async (userId) => {
  try {
    await pool.query("UPDATE users SET fcm_token = NULL WHERE id = $1", [
      userId,
    ]);
  } catch (err) {
    console.error(`NOTIFY: failed to clear stale token for user ${userId}:`, err);
  }
};

// Sends a push to one user. Never throws: a notification failure must not fail
// the request that triggered it. Returns why it did not send so callers (and
// the logs) can tell "no device" apart from "delivery failed".
export const sendNotification = async (userId, title, body, data = {}) => {
  if (!admin) {
    return { sent: false, reason: "messaging_disabled" };
  }

  let token;
  try {
    const result = await pool.query(
      "SELECT fcm_token FROM users WHERE id = $1",
      [userId]
    );
    token = result.rows[0]?.fcm_token;
  } catch (err) {
    console.error(`NOTIFY: token lookup failed for user ${userId}:`, err);
    return { sent: false, reason: "token_lookup_failed", error: err };
  }

  if (!token) {
    return { sent: false, reason: "no_token" };
  }

  try {
    await admin.messaging().send({
      token,
      notification: { title, body },
      data: { ...data, click_action: "FLUTTER_NOTIFICATION_CLICK" },
      android: {
        notification: {
          sound: "default",
          priority: "high",
          channel_id: "dzeats_channel",
        },
        priority: "high",
      },
      apns: {
        payload: {
          aps: {
            sound: "default",
            badge: 1,
          },
        },
      },
    });

    return { sent: true };
  } catch (err) {
    console.error(`NOTIFY: send failed for user ${userId} (${err.code}):`, err);
    if (DEAD_TOKEN_CODES.has(err.code)) {
      await clearFcmToken(userId);
      return { sent: false, reason: "stale_token", error: err };
    }
    return { sent: false, reason: "send_failed", error: err };
  }
};

// Sends to every user of a role. One failing recipient does not stop the rest;
// the summary is logged so partial delivery is visible.
export const sendNotificationToRole = async (role, title, body, data = {}) => {
  let recipients;
  try {
    const result = await pool.query(
      "SELECT id FROM users WHERE role = $1 AND fcm_token IS NOT NULL",
      [role]
    );
    recipients = result.rows;
  } catch (err) {
    console.error(`NOTIFY: recipient lookup failed for role ${role}:`, err);
    return { sent: 0, failed: 0, reason: "recipient_lookup_failed", error: err };
  }

  let sent = 0;
  let failed = 0;
  for (const user of recipients) {
    const result = await sendNotification(user.id, title, body, data);
    if (result.sent) sent += 1;
    else failed += 1;
  }

  if (failed > 0) {
    console.warn(
      `NOTIFY: role ${role} — ${sent} delivered, ${failed} failed out of ${recipients.length}`
    );
  }

  return { sent, failed };
};
