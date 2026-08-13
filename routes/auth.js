import express from "express";
import { register, login,saveFcmToken,updateProfile,changePassword,getMyStats } from "../controllers/authController.js";
import { verifyToken } from "../middleware/authMiddleware.js";
import { rateLimit } from "../middleware/rateLimit.js";

const router = express.Router();

// Brute-force protection: keyed on IP + phone so a shared hosting proxy IP
// cannot lock every user out at once.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: "Too many login attempts. Try again in a few minutes.",
  keyGenerator: (req) => `${req.ip}:${req.body?.phone ?? ""}`,
  skipSuccessfulRequests: true,
});

const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  message: "Too many accounts created. Try again later.",
});

router.post("/fcm-token", verifyToken, saveFcmToken);

router.post("/register", registerLimiter, register);
router.post("/login", loginLimiter, login);
router.put("/profile", verifyToken, updateProfile);
router.put("/change-password", verifyToken, changePassword);
router.get("/my-stats", verifyToken, getMyStats);

export default router;
