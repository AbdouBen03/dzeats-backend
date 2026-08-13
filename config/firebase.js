import admin from "firebase-admin";
import dotenv from "dotenv";

// This module reads env vars while it is being imported, i.e. before server.js
// runs, so load .env here rather than relying on import order.
dotenv.config();

// Push notifications are optional: a missing or malformed service account must
// not stop the API from serving orders. Report the reason loudly once at boot
// and export null so callers can skip messaging explicitly.
const initMessaging = () => {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;

  if (!raw) {
    console.error(
      "FIREBASE_SERVICE_ACCOUNT is not set — push notifications are disabled."
    );
    return null;
  }

  let serviceAccount;
  try {
    serviceAccount = JSON.parse(raw);
  } catch (err) {
    console.error(
      "FIREBASE_SERVICE_ACCOUNT is not valid JSON — push notifications are disabled:",
      err.message
    );
    return null;
  }

  try {
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
    });
    return admin;
  } catch (err) {
    console.error(
      "Firebase init failed — push notifications are disabled:",
      err
    );
    return null;
  }
};

export default initMessaging();
