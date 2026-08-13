import pool from "../config/db.js";
import { requireRow } from "./rows.js";

// The restaurant owned by a user. Throws (404/403 depending on caller) when the
// user has no restaurant.
export const getRestaurantByOwner = async (
  ownerId,
  { message = "No restaurant found", status = 404 } = {}
) => {
  const result = await pool.query(
    "SELECT * FROM restaurants WHERE owner_id = $1",
    [ownerId]
  );
  return requireRow(result, message, status);
};

// A menu item together with the ownership check on its restaurant.
export const getOwnedMenuItem = async (itemId, ownerId) => {
  const result = await pool.query(
    `SELECT mi.* FROM menu_items mi
     JOIN restaurants r ON mi.restaurant_id = r.id
     WHERE mi.id = $1 AND r.owner_id = $2`,
    [itemId, ownerId]
  );
  return requireRow(result, "Not authorized", 403);
};

// Recompute and store the restaurant's average rating; returns the new average.
export const refreshRestaurantRating = async (restaurantId) => {
  const avg = await pool.query(
    "SELECT ROUND(AVG(rating), 1) AS avg FROM ratings WHERE restaurant_id = $1",
    [restaurantId]
  );
  await pool.query("UPDATE restaurants SET avg_rating = $1 WHERE id = $2", [
    avg.rows[0].avg,
    restaurantId,
  ]);
  return avg.rows[0].avg;
};
