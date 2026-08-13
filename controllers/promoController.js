import pool from "../config/db.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { requireRow } from "../utils/rows.js";

export const validatePromoCode = asyncHandler(async (req, res) => {
  const { code, total } = req.body;

  const promo = requireRow(
    await pool.query(
      `SELECT * FROM promo_codes 
       WHERE code = $1 
       AND is_active = TRUE 
       AND used_count < max_uses
       AND (expires_at IS NULL OR expires_at > NOW())`,
      [code.toUpperCase()]
    ),
    "Invalid or expired promo code",
    400
  );

  const discount = (Number(total) * promo.discount_percent) / 100;

  res.json({
    valid: true,
    code: promo.code,
    discount_percent: promo.discount_percent,
    discount_amount: discount.toFixed(2),
  });
});

export const getAllPromoCodes = asyncHandler(async (req, res) => {
  const result = await pool.query(
    "SELECT * FROM promo_codes ORDER BY id DESC"
  );
  res.json(result.rows);
});

export const createPromoCode = asyncHandler(async (req, res) => {
  const { code, discount_percent, max_uses, expires_at } = req.body;

  const result = await pool.query(
    `INSERT INTO promo_codes (code, discount_percent, max_uses, expires_at)
     VALUES ($1, $2, $3, $4) RETURNING *`,
    [code.toUpperCase(), discount_percent, max_uses, expires_at]
  );

  res.json(result.rows[0]);
});

export const deletePromoCode = asyncHandler(async (req, res) => {
  const { id } = req.params;
  await pool.query("DELETE FROM promo_codes WHERE id = $1", [id]);
  res.json({ message: "Promo code deleted" });
});
