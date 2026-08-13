import pool from "../config/db.js";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";

export const register = async (req, res, next) => {
  const { name, phone, password, role } = req.body;

  try {
    // bcrypt.hash / the INSERT would otherwise fail with an opaque 500.
    if (!name || !phone || !password) {
      return res
        .status(400)
        .json({ error: "name, phone and password are required" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const user = await pool.query(
      "INSERT INTO users (name, phone, password, role) VALUES ($1,$2,$3,$4) RETURNING *",
      [name, phone, hashedPassword, role || "customer"]
    );

    res.json(user.rows[0]);
  } catch (err) {
    next(err);
  }
};

export const login = async (req, res, next) => {
  const { phone, password } = req.body;

  try {
    if (!phone || !password) {
      return res.status(400).json({ error: "phone and password are required" });
    }

    const user = await pool.query(
      "SELECT * FROM users WHERE phone=$1",
      [phone]
    );

    if (user.rows.length === 0) {
      return res.status(400).json("User not found");
    }

    const valid = await bcrypt.compare(password, user.rows[0].password);

    if (!valid) {
      return res.status(400).json("Wrong password");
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
    next(err);
  }
};
export const saveFcmToken = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { fcm_token } = req.body;

    if (!fcm_token) {
      return res.status(400).json({ error: "fcm_token is required" });
    }

    const result = await pool.query(
      "UPDATE users SET fcm_token = $1 WHERE id = $2",
      [fcm_token, userId]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: "User not found" });
    }

    res.json({ message: "FCM token saved" });
  } catch (err) {
    next(err);
  }
};
// Update profile
export const updateProfile = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { name, phone } = req.body;

    if (!name || !phone) {
      return res.status(400).json({ error: "name and phone are required" });
    }

    const result = await pool.query(
      "UPDATE users SET name = $1, phone = $2 WHERE id = $3 RETURNING id, name, phone, role",
      [name, phone, userId]
    );

    // Nothing updated means the token points at a deleted user; reporting
    // "Profile updated" with an empty user would hide that.
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "User not found" });
    }

    res.json({ message: "Profile updated", user: result.rows[0] });
  } catch (err) {
    next(err);
  }
};

// Change password
export const changePassword = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { current_password, new_password } = req.body;

    if (!current_password || !new_password) {
      return res
        .status(400)
        .json({ error: "current_password and new_password are required" });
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
    next(err);
  }
};

// Get order statistics for customer

export const getMyStats = async (req, res, next) => {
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
    next(err);
  }
};