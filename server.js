import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import authRoutes from "./routes/auth.js";
import restaurantRoutes from "./routes/restaurants.js";
import menuRoutes from "./routes/menu.js";
import orderRoutes from "./routes/orders.js";
import adminRoutes from "./routes/admin.js"; 
import ratingRoutes from "./routes/ratings.js";
import addressRoutes from "./routes/addresses.js";
import favoriteRoutes from "./routes/favorites.js";
import promoRoutes from "./routes/promo.js";
import complaintRoutes from "./routes/complaints.js";
import communityRoutes from "./routes/community.js";

dotenv.config();

if (!process.env.JWT_SECRET) {
  console.error(
    "FATAL: JWT_SECRET is not set. Without it every token check fails " +
      "at runtime, so refuse to start."
  );
  process.exit(1);
}

if (process.env.JWT_SECRET.length < 32) {
  console.warn(
    "WARNING: JWT_SECRET is shorter than 32 characters and is brute-forceable."
  );
}

const app = express();

app.disable("x-powered-by");

// Behind a hosting proxy (Render, Railway, nginx) req.ip is the proxy unless
// we trust the forwarding headers — set TRUST_PROXY=1 there so rate limiting
// keys on the real client IP.
const trustProxy = Number(process.env.TRUST_PROXY);
if (Number.isFinite(trustProxy) && trustProxy > 0) {
  app.set("trust proxy", trustProxy);
}

// Browser clients must be allowlisted via CORS_ORIGINS (comma separated).
// The mobile app sends no Origin header, so it is unaffected either way.
const allowedOrigins = (process.env.CORS_ORIGINS || "")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

// With no allowlist, dev reflects any origin for convenience but production
// rejects every browser origin instead of falling back to "allow all".
const isProduction = process.env.NODE_ENV === "production";

if (allowedOrigins.length === 0) {
  console.warn(
    isProduction
      ? "WARNING: CORS_ORIGINS is not set — all browser origins are blocked. " +
          "Set CORS_ORIGINS to your dashboard URL(s)."
      : "WARNING: CORS_ORIGINS is not set — allowing any origin (dev only)."
  );
}

app.use(
  cors({
    origin: (origin, callback) => {
      // No Origin header means a non-browser client (the mobile app, curl),
      // which CORS does not protect anyway.
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin)) return callback(null, true);
      if (allowedOrigins.length === 0 && !isProduction) {
        return callback(null, true);
      }
      return callback(null, false);
    },
  })
);
app.use(express.json({ limit: "100kb" }));

// ✅ All routes BEFORE app.listen
app.use("/api/auth", authRoutes);
app.use("/api/restaurants", restaurantRoutes);
app.use("/api/menu", menuRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/admin", adminRoutes); 
app.use("/api/ratings", ratingRoutes);
app.use("/api/addresses", addressRoutes);
app.use("/api/favorites", favoriteRoutes);
app.use("/api/promo", promoRoutes);
app.use("/api/complaints", complaintRoutes);
app.use("/api/community", communityRoutes);

app.get("/", (req, res) => {
  res.send("DZeats API is working 🚀");
});

// Catch-all error handler: log the detail, never leak it to the client.
app.use((err, req, res, next) => {
  console.error("UNHANDLED ERROR:", err);
  if (res.headersSent) return next(err);
  res.status(err.status || 500).json({ error: "Internal server error" });
});

const PORT = Number(process.env.PORT) || 5000;

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Server running on port ${PORT}`);
});