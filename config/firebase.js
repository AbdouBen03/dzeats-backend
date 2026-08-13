import admin from "firebase-admin";

// Fail with a readable message instead of dumping a parse error that can
// include fragments of the credential blob.
if (!process.env.FIREBASE_SERVICE_ACCOUNT) {
  throw new Error("FIREBASE_SERVICE_ACCOUNT is not set");
}

let serviceAccount;
try {
  serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
} catch {
  throw new Error("FIREBASE_SERVICE_ACCOUNT is not valid JSON");
}

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
});

export default admin;