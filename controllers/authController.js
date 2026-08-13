import pool from "../config/db.js";
import { serverError } from "../utils/httpError.js";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";

const MIN_PASSWORD_LENGTH = 6;

export const register = async (req, res) => {
  const { name, phone, password } = req.body;

  try {
    if (typeof name !== "string" || !name.trim()) {
      return res.status(400).json({ error: "Name is required" });
    }
    if (typeof phone !== "string" || !/^\+?[0-9]{6,20}$/.test(phone.trim())) {
      return res.status(400).json({ error: "Valid phone number is required" });
    }
    if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({
        error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters`,
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    // Self-signup is always a customer. Privileged roles (driver,
    // restaurant_owner, admin) can only be created by an admin.
    const user = await pool.query(
      `INSERT INTO users (name, phone, password, role)
       VALUES ($1,$2,$3,'customer')
       RETURNING id, name, phone, role`,
      [name.trim(), phone.trim(), hashedPassword]
    );

    res.json(user.rows[0]);
  } catch (err) {
    if (err.code === "23505" || err.code === "23514") {
      return res.status(400).json({ error: "Phone number already in use" });
    }
    serverError(res, err);
  }
};

export const login = async (req, res) => {
  const { phone, password } = req.body;

  try {
    if (typeof phone !== "string" || typeof password !== "string") {
      return res.status(400).json("Phone and password are required");
    }

    const user = await pool.query(
      "SELECT * FROM users WHERE phone=$1",
      [phone.trim()]
    );

    if (user.rows.length === 0) {
      return res.status(400).json("Invalid phone number or password");
    }

    const valid = await bcrypt.compare(password, user.rows[0].password);

    if (!valid) {
      return res.status(400).json("Invalid phone number or password");
    }

    if (user.rows[0].blocked === true) {
      return res
        .status(403)
        .json("Your account has been blocked. Contact support.");
    }

   const token = jwt.sign(
  { id: user.rows[0].id, role: user.rows[0].role },
  process.env.JWT_SECRET,
{ expiresIn: "7d" }
);

    res.json({
  token,
  role: user.rows[0].role,
  name: user.rows[0].name,  // ✅ add name
  phone: user.rows[0].phone // ✅ add phone
});
  } catch (err) {
  serverError(res, err);
}
};
export const saveFcmToken = async (req, res) => {
  try {
    const userId = req.user.id;
    const { fcm_token } = req.body;

    if (typeof fcm_token !== "string" || !fcm_token.trim()) {
      return res.status(400).json({ error: "fcm_token is required" });
    }

    await pool.query(
      "UPDATE users SET fcm_token = $1 WHERE id = $2",
      [fcm_token.trim(), userId]
    );

    res.json({ message: "FCM token saved" });
  } catch (err) {
    serverError(res, err);
  }
};
// Update profile
export const updateProfile = async (req, res) => {
  try {
    const userId = req.user.id;
    const { name, phone } = req.body;

    if (typeof name !== "string" || !name.trim()) {
      return res.status(400).json({ error: "Name is required" });
    }
    if (typeof phone !== "string" || !/^\+?[0-9]{6,20}$/.test(phone.trim())) {
      return res.status(400).json({ error: "Valid phone number is required" });
    }

    const result = await pool.query(
      "UPDATE users SET name = $1, phone = $2 WHERE id = $3 RETURNING id, name, phone, role",
      [name.trim(), phone.trim(), userId]
    );

    res.json({ message: "Profile updated", user: result.rows[0] });
  } catch (err) {
    serverError(res, err);
  }
};

// Change password
export const changePassword = async (req, res) => {
  try {
    const userId = req.user.id;
    const { current_password, new_password } = req.body;

    if (
      typeof new_password !== "string" ||
      new_password.length < MIN_PASSWORD_LENGTH
    ) {
      return res.status(400).json({
        error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters`,
      });
    }

    const user = await pool.query(
      "SELECT * FROM users WHERE id = $1",
      [userId]
    );

    if (user.rows.length === 0) {
      return res.status(404).json({ error: "User not found" });
    }

    const valid = await bcrypt.compare(
      current_password,
      user.rows[0].password
    );

    if (!valid) {
      return res.status(400).json({ error: "Current password is wrong" });
    }

    const hashedPassword = await bcrypt.hash(new_password, 10);

    await pool.query(
      "UPDATE users SET password = $1 WHERE id = $2",
      [hashedPassword, userId]
    );

    res.json({ message: "Password changed successfully" });
  } catch (err) {
    serverError(res, err);
  }
};

// Get order statistics for customer

export const getMyStats = async (req, res) => {
  try {
    const userId = req.user.id;

    const result = await pool.query(
      `SELECT 
        COUNT(*) AS total_orders,
        COUNT(*) FILTER (WHERE status = 'delivered') AS delivered_orders,
        COALESCE(SUM(total) FILTER (WHERE status = 'delivered'), 0) AS total_spent
       FROM orders
       WHERE user_id = $1`,
      [userId]
    );

    // get loyalty points
    const user = await pool.query(
      "SELECT loyalty_points FROM users WHERE id = $1",
      [userId]
    );

    res.json({
      ...result.rows[0],
      loyalty_points: user.rows[0]?.loyalty_points || 0,
    });
  } catch (err) {
    serverError(res, err);
  }
};