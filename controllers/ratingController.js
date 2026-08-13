import pool, { withTransaction } from "../config/db.js";

const parseRating = (raw) => {
  const value = Number(raw);
  return Number.isFinite(value) && value >= 1 && value <= 5 ? value : null;
};

export const submitRating = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { order_id, rating, comment } = req.body;

    const score = parseRating(rating);
    if (!order_id || score === null) {
      return res
        .status(400)
        .json({ error: "order_id and a rating between 1 and 5 are required" });
    }

    // get restaurant_id from order
    const order = await pool.query(
      "SELECT * FROM orders WHERE id = $1 AND user_id = $2",
      [order_id, userId]
    );

    if (order.rows.length === 0) {
      return res.status(404).json({ error: "Order not found" });
    }

    if (order.rows[0].status !== "delivered") {
      return res.status(400).json({ error: "Can only rate delivered orders" });
    }

    const restaurantId = order.rows[0].restaurant_id;

    // check if already rated
    const existing = await pool.query(
      "SELECT * FROM ratings WHERE order_id = $1 AND user_id = $2",
      [order_id, userId]
    );

    if (existing.rows.length > 0) {
      return res.status(400).json({ error: "Already rated this order" });
    }

    // The rating and the average it feeds must land together, otherwise a
    // failure halfway leaves the restaurant showing a stale average.
    await withTransaction(async (client) => {
      await client.query(
        "INSERT INTO ratings (order_id, user_id, restaurant_id, rating, comment) VALUES ($1,$2,$3,$4,$5)",
        [order_id, userId, restaurantId, score, comment || null]
      );

      const avg = await client.query(
        "SELECT ROUND(AVG(rating), 1) as avg FROM ratings WHERE restaurant_id = $1",
        [restaurantId]
      );

      await client.query("UPDATE restaurants SET avg_rating = $1 WHERE id = $2", [
        avg.rows[0].avg,
        restaurantId,
      ]);
    });

    res.json({ message: "Rating submitted ⭐" });
  } catch (err) {
    next(err);
  }
};

// Rate a restaurant directly from its page (one rating per customer per
// restaurant — updates the existing one). Not tied to a specific order.
export const rateRestaurant = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { restaurant_id, rating, comment } = req.body;
    const score = parseRating(rating);
    if (!restaurant_id || score === null) {
      return res.status(400).json({
        error: "restaurant_id and a rating between 1 and 5 are required",
      });
    }

    const restaurant = await pool.query(
      "SELECT 1 FROM restaurants WHERE id = $1",
      [restaurant_id]
    );

    if (restaurant.rows.length === 0) {
      return res.status(404).json({ error: "Restaurant not found" });
    }

    const average = await withTransaction(async (client) => {
      // upsert the customer's standalone (order-less) rating for this restaurant
      const existing = await client.query(
        "SELECT id FROM ratings WHERE user_id = $1 AND restaurant_id = $2 AND order_id IS NULL",
        [userId, restaurant_id]
      );

      if (existing.rows.length > 0) {
        await client.query(
          "UPDATE ratings SET rating = $1, comment = $2, created_at = NOW() WHERE id = $3",
          [score, comment || null, existing.rows[0].id]
        );
      } else {
        await client.query(
          "INSERT INTO ratings (order_id, user_id, restaurant_id, rating, comment) VALUES (NULL, $1, $2, $3, $4)",
          [userId, restaurant_id, score, comment || null]
        );
      }

      const avg = await client.query(
        "SELECT ROUND(AVG(rating), 1) AS avg FROM ratings WHERE restaurant_id = $1",
        [restaurant_id]
      );
      await client.query("UPDATE restaurants SET avg_rating = $1 WHERE id = $2", [
        avg.rows[0].avg,
        restaurant_id,
      ]);

      return avg.rows[0].avg;
    });

    res.json({ message: "Rating submitted ⭐", avg: average });
  } catch (err) {
    next(err);
  }
};

// The current customer's standalone rating for a restaurant (to prefill stars).
export const getMyRestaurantRating = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { restaurant_id } = req.params;
    const result = await pool.query(
      "SELECT rating, comment FROM ratings WHERE user_id = $1 AND restaurant_id = $2 AND order_id IS NULL",
      [userId, restaurant_id]
    );
    res.json(result.rows[0] || {});
  } catch (err) {
    next(err);
  }
};

export const getRestaurantRatings = async (req, res, next) => {
  try {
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
  } catch (err) {
    next(err);
  }
};