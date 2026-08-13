import pool from "../config/db.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const getSavedAddresses = asyncHandler(async (req, res) => {
  const result = await pool.query(
    "SELECT * FROM saved_addresses WHERE user_id = $1 ORDER BY id DESC",
    [req.user.id]
  );
  res.json(result.rows);
});

export const addSavedAddress = asyncHandler(async (req, res) => {
  const { label, address } = req.body;

  const result = await pool.query(
    "INSERT INTO saved_addresses (user_id, label, address) VALUES ($1,$2,$3) RETURNING *",
    [req.user.id, label, address]
  );
  res.json(result.rows[0]);
});

export const deleteSavedAddress = asyncHandler(async (req, res) => {
  const { id } = req.params;

  await pool.query(
    "DELETE FROM saved_addresses WHERE id = $1 AND user_id = $2",
    [id, req.user.id]
  );
  res.json({ message: "Address deleted" });
});
