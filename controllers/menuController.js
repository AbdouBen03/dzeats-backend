import pool from "../config/db.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { formatMenuItem } from "../utils/menuItems.js";
import { uploadedFileUrl } from "../utils/rows.js";
import {
  getOwnedMenuItem,
  getRestaurantByOwner,
} from "../utils/restaurants.js";

export const getMenu = async (req, res) => {
  const { restaurant_id } = req.params;
  try {
    const result = await pool.query(
      "SELECT * FROM menu_items WHERE restaurant_id = $1 AND is_hidden = FALSE",
      [restaurant_id]
    );
    res.json(result.rows.map(formatMenuItem));
  } catch (err) {
    res.status(500).json(err.message);
  }
};

export const getOwnerMenu = asyncHandler(async (req, res) => {
  const restaurant = await getRestaurantByOwner(req.user.id);

  const result = await pool.query(
    "SELECT * FROM menu_items WHERE restaurant_id = $1 ORDER BY id DESC",
    [restaurant.id]
  );

  res.json({ restaurant, menu: result.rows.map(formatMenuItem) });
});

export const addMenuItem = asyncHandler(async (req, res) => {
  const restaurant = await getRestaurantByOwner(req.user.id, {
    message: "Not your restaurant",
    status: 403,
  });

  const { name, price, category } = req.body;

  const result = await pool.query(
    "INSERT INTO menu_items (restaurant_id, name, price, image_url, category) VALUES ($1,$2,$3,$4,$5) RETURNING *",
    [
      restaurant.id,
      name,
      Number(price),
      uploadedFileUrl(req),
      category || "Main",
    ]
  );

  res.json(result.rows[0]);
});

export const editMenuItem = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { name, price, category } = req.body;
  const imageUrl = uploadedFileUrl(req);

  await getOwnedMenuItem(id, req.user.id);

  const result = imageUrl
    ? await pool.query(
        "UPDATE menu_items SET name = $1, price = $2, image_url = $3, category = $4 WHERE id = $5 RETURNING *",
        [name, Number(price), imageUrl, category || "Main", id]
      )
    : await pool.query(
        "UPDATE menu_items SET name = $1, price = $2, category = $3 WHERE id = $4 RETURNING *",
        [name, Number(price), category || "Main", id]
      );

  res.json(result.rows[0]);
});

export const deleteMenuItem = asyncHandler(async (req, res) => {
  const { id } = req.params;

  await getOwnedMenuItem(id, req.user.id);

  await pool.query("DELETE FROM menu_items WHERE id = $1", [id]);
  res.json({ message: "Item deleted" });
});

export const toggleHideMenuItem = asyncHandler(async (req, res) => {
  const { id } = req.params;

  const item = await getOwnedMenuItem(id, req.user.id);

  const result = await pool.query(
    "UPDATE menu_items SET is_hidden = $1 WHERE id = $2 RETURNING *",
    [!item.is_hidden, id]
  );

  res.json({ message: "Item updated", item: result.rows[0] });
});
