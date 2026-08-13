import pool from "../config/db.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { badRequest } from "../utils/httpError.js";
import { requireRow } from "../utils/rows.js";
import { refreshRestaurantRating } from "../utils/restaurants.js";

export const submitRating = asyncHandler(async (req, res) => {
  const userId = req.user.id;
  const { order_id, rating, comment } = req.body;

  // get restaurant_id from order
  const order = requireRow(
    await pool.query("SELECT * FROM orders WHERE id = $1 AND user_id = $2", [
      order_id,
      userId,
    ]),
    "Order not found"
  );

  if (order.status !== "delivered") {
    throw badRequest("Can only rate delivered orders");
  }

  // check if already rated
  const existing = await pool.query(
    "SELECT * FROM ratings WHERE order_id = $1 AND user_id = $2",
    [order_id, userId]
  );

  if (existing.rows.length > 0) {
    throw badRequest("Already rated this order");
  }

  await pool.query(
    "INSERT INTO ratings (order_id, user_id, restaurant_id, rating, comment) VALUES ($1,$2,$3,$4,$5)",
    [order_id, userId, order.restaurant_id, rating, comment]
  );

  await refreshRestaurantRating(order.restaurant_id);

  res.json({ message: "Rating submitted ⭐" });
});

// Rate a restaurant directly from its page (one rating per customer per
// restaurant — updates the existing one). Not tied to a specific order.
export const rateRestaurant = asyncHandler(async (req, res) => {
  const userId = req.user.id;
  const { restaurant_id, rating, comment } = req.body;
  if (!restaurant_id || !rating) {
    throw badRequest("restaurant_id and rating required");
  }

  // upsert the customer's standalone (order-less) rating for this restaurant
  const existing = await pool.query(
    "SELECT id FROM ratings WHERE user_id = $1 AND restaurant_id = $2 AND order_id IS NULL",
    [userId, restaurant_id]
  );

  if (existing.rows.length > 0) {
    await pool.query(
      "UPDATE ratings SET rating = $1, comment = $2, created_at = NOW() WHERE id = $3",
      [rating, comment || null, existing.rows[0].id]
    );
  } else {
    await pool.query(
      "INSERT INTO ratings (order_id, user_id, restaurant_id, rating, comment) VALUES (NULL, $1, $2, $3, $4)",
      [userId, restaurant_id, rating, comment || null]
    );
  }

  const avg = await refreshRestaurantRating(restaurant_id);

  res.json({ message: "Rating submitted ⭐", avg });
});

// The current customer's standalone rating for a restaurant (to prefill stars).
export const getMyRestaurantRating = asyncHandler(async (req, res) => {
  const userId = req.user.id;
  const { restaurant_id } = req.params;
  const result = await pool.query(
    "SELECT rating, comment FROM ratings WHERE user_id = $1 AND restaurant_id = $2 AND order_id IS NULL",
    [userId, restaurant_id]
  );
  res.json(result.rows[0] || {});
});

export const getRestaurantRatings = asyncHandler(async (req, res) => {
  const { restaurant_id } = req.params;

  const result = await pool.query(
    `SELECT r.*, u.name AS customer_name
     FROM ratings r
     LEFT JOIN users u ON r.user_id = u.id
     WHERE r.restaurant_id = $1
     ORDER BY r.id DESC`,
    [restaurant_id]
  );

  res.json(result.rows);
});
