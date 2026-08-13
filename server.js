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
import {
  errorHandler,
  notFoundHandler,
  installProcessErrorHandlers,
} from "./utils/errors.js";

dotenv.config();

installProcessErrorHandlers();

// Fail at boot instead of throwing on every signed/verified token later.
if (!process.env.JWT_SECRET) {
  console.error("FATAL: JWT_SECRET is not set — refusing to start.");
  process.exit(1);
}

const app = express();

app.use(cors());
app.use(express.json());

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

// Unknown routes and every error funnel through JSON handlers so clients never
// receive Express' default HTML error page.
app.use(notFoundHandler);
app.use(errorHandler);

const PORT = Number(process.env.PORT || 5000);

const server = app.listen(PORT, "0.0.0.0", () => {
  console.log(`Server running on port ${PORT}`);
});

server.on("error", (err) => {
  console.error(`FATAL: could not listen on port ${PORT}:`, err);
  process.exit(1);
});