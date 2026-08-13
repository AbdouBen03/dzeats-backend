import pool from "../config/db.js";

export const getSavedAddresses = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const result = await pool.query(
      "SELECT * FROM saved_addresses WHERE user_id = $1 ORDER BY id DESC",
      [userId]
    );
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
};

export const addSavedAddress = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { label, address } = req.body;

    if (!address || !address.trim()) {
      return res.status(400).json({ error: "address is required" });
    }

    const result = await pool.query(
      "INSERT INTO saved_addresses (user_id, label, address) VALUES ($1,$2,$3) RETURNING *",
      [userId, label, address]
    );
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
};

export const deleteSavedAddress = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { id } = req.params;

    const result = await pool.query(
      "DELETE FROM saved_addresses WHERE id = $1 AND user_id = $2",
      [id, userId]
    );

    // Deleting nothing means the id is unknown or belongs to someone else.
    if (result.rowCount === 0) {
      return res.status(404).json({ error: "Address not found" });
    }

    res.json({ message: "Address deleted" });
  } catch (err) {
    next(err);
  }
};