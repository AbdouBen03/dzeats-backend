import pool from "../config/db.js";
import { serverError } from "../utils/httpError.js";

export const validatePromoCode = async (req, res) => {
  try {
    const { code, total } = req.body;

    if (typeof code !== "string" || !code.trim()) {
      return res.status(400).json({ error: "Promo code is required" });
    }

    const result = await pool.query(
      `SELECT * FROM promo_codes 
       WHERE code = $1 
       AND is_active = TRUE 
       AND used_count < max_uses
       AND (expires_at IS NULL OR expires_at > NOW())`,
      [code.toUpperCase()]
    );

    if (result.rows.length === 0) {
      return res.status(400).json({ error: "Invalid or expired promo code" });
    }

    const promo = result.rows[0];
    const discount = (Number(total) * promo.discount_percent) / 100;

    res.json({
      valid: true,
      code: promo.code,
      discount_percent: promo.discount_percent,
      discount_amount: discount.toFixed(2),
    });
  } catch (err) {
    serverError(res, err);
  }
};

export const getAllPromoCodes = async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM promo_codes ORDER BY id DESC"
    );
    res.json(result.rows);
  } catch (err) {
    serverError(res, err);
  }
};

export const createPromoCode = async (req, res) => {
  try {
    const { code, expires_at } = req.body;
    const discountPercent = Number(req.body.discount_percent);
    const maxUses = Number(req.body.max_uses);

    if (typeof code !== "string" || !/^[A-Za-z0-9_-]{3,32}$/.test(code.trim())) {
      return res.status(400).json({ error: "Invalid promo code" });
    }
    if (!(discountPercent > 0 && discountPercent <= 100)) {
      return res
        .status(400)
        .json({ error: "discount_percent must be between 1 and 100" });
    }
    if (!Number.isInteger(maxUses) || maxUses < 1) {
      return res.status(400).json({ error: "max_uses must be a positive integer" });
    }

    const result = await pool.query(
      `INSERT INTO promo_codes
         (code, discount_percent, max_uses, expires_at, is_active, used_count)
       VALUES ($1, $2, $3, $4, TRUE, 0) RETURNING *`,
      [code.trim().toUpperCase(), discountPercent, maxUses, expires_at || null]
    );

    res.json(result.rows[0]);
  } catch (err) {
    serverError(res, err);
  }
};

export const deletePromoCode = async (req, res) => {
  try {
    const { id } = req.params;
    await pool.query("DELETE FROM promo_codes WHERE id = $1", [id]);
    res.json({ message: "Promo code deleted" });
  } catch (err) {
    serverError(res, err);
  }
};