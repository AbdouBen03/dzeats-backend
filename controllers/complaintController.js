import pool from "../config/db.js";
import { serverError } from "../utils/httpError.js";

const COMPLAINT_STATUSES = [
  "pending", "in_progress", "in_review", "resolved", "rejected", "closed",
];

export const submitComplaint = async (req, res) => {
  try {
    const userId = req.user.id;
    const { order_id, type } = req.body;
    const description =
      typeof req.body.description === "string"
        ? req.body.description.trim().slice(0, 2000)
        : "";

    if (!description) {
      return res.status(400).json({ error: "Description is required" });
    }

    // A complaint can only be filed against one of the caller's own orders.
    if (order_id != null) {
      const own = await pool.query(
        "SELECT 1 FROM orders WHERE id = $1 AND user_id = $2",
        [order_id, userId]
      );
      if (own.rows.length === 0) {
        return res.status(403).json({ error: "Not your order" });
      }
    }

    const result = await pool.query(
      `INSERT INTO complaints (user_id, order_id, type, description)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [userId, order_id, type, description]
    );

    res.json({ message: "Complaint submitted", complaint: result.rows[0] });
  } catch (err) {
    serverError(res, err);
  }
};

export const getMyComplaints = async (req, res) => {
  try {
    const userId = req.user.id;
    const result = await pool.query(
      `SELECT * FROM complaints WHERE user_id = $1 ORDER BY id DESC`,
      [userId]
    );
    res.json(result.rows);
  } catch (err) {
    serverError(res, err);
  }
};

export const getAllComplaints = async (req, res) => {
  try {
    // Include WHO filed it (name + role) and the related order's context
    // (restaurant + driver) so the admin can read and understand each report.
    const result = await pool.query(
      `SELECT c.*,
              u.name  AS reporter_name,
              u.phone AS reporter_phone,
              u.role  AS reporter_role,
              o.status AS order_status,
              o.total  AS order_total,
              r.name AS restaurant_name,
              d.name AS driver_name,
              -- keep legacy field names for backward compatibility
              u.name  AS customer_name,
              u.phone AS customer_phone
       FROM complaints c
       LEFT JOIN users u ON c.user_id = u.id
       LEFT JOIN orders o ON c.order_id = o.id
       LEFT JOIN restaurants r ON o.restaurant_id = r.id
       LEFT JOIN users d ON o.driver_id = d.id
       ORDER BY (c.status = 'pending') DESC, c.id DESC`
    );
    res.json(result.rows);
  } catch (err) {
    serverError(res, err);
  }
};

export const updateComplaintStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!COMPLAINT_STATUSES.includes(status)) {
      return res.status(400).json({ error: "Invalid status" });
    }

    const result = await pool.query(
      "UPDATE complaints SET status = $1 WHERE id = $2 RETURNING *",
      [status, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Complaint not found" });
    }

    res.json({ message: "Status updated", complaint: result.rows[0] });
  } catch (err) {
    serverError(res, err);
  }
};