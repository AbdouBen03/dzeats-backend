import pool, { withTransaction } from "../config/db.js";
import bcrypt from "bcrypt";

// Create any user (driver or restaurant_owner)
export const createUser = async (req, res, next) => {
  const { name, phone, password, role } = req.body;
 console.log("Admin creating user, req.user:", req.user);

  try {
    if (!name || !phone || !password) {
      return res
        .status(400)
        .json({ error: "name, phone and password are required" });
    }

    if (!["driver", "restaurant_owner", "admin"].includes(role)) {
      return res.status(400).json({ error: "Invalid role" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const result = await pool.query(
      "INSERT INTO users (name, phone, password, role) VALUES ($1,$2,$3,$4) RETURNING id, name, phone, role",
      [name, phone, hashedPassword, role]
    );

    res.json({ message: "User created", user: result.rows[0] });
  } catch (err) {
    next(err);
  }
};

// Create restaurant and assign to owner
export const createRestaurantForOwner = async (req, res, next) => {
  const { name, location, owner_id } = req.body;
  const bannerUrl = req.file ? req.file.path : null;

  try {
    if (!name || !owner_id) {
      return res.status(400).json({ error: "name and owner_id are required" });
    }

    const result = await pool.query(
      "INSERT INTO restaurants (name, location, owner_id, banner_url) VALUES ($1,$2,$3,$4) RETURNING *",
      [name, location, owner_id, bannerUrl]
    );

    res.json({ message: "Restaurant created", restaurant: result.rows[0] });
  } catch (err) {
    next(err);
  }
};

// Get all users
export const getAllUsers = async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT id, name, phone, role,
              COALESCE(loyalty_points, 0) AS loyalty_points,
              COALESCE(blocked, false) AS blocked,
              created_at
       FROM users ORDER BY id DESC`
    );
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
};

// Block / unblock a user
export const setUserBlocked = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { blocked } = req.body;
    const result = await pool.query(
      "UPDATE users SET blocked = $1 WHERE id = $2 RETURNING id, name, blocked",
      [blocked === true, id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "User not found" });
    }
    res.json({ message: "User updated", user: result.rows[0] });
  } catch (err) {
    next(err);
  }
};

// Add or remove loyalty points (amount can be negative). Never goes below 0.
export const adjustUserPoints = async (req, res, next) => {
  try {
    const { id } = req.params;
    const amount = Number(req.body.amount || 0);
    const result = await pool.query(
      `UPDATE users
       SET loyalty_points = GREATEST(0, COALESCE(loyalty_points, 0) + $1)
       WHERE id = $2 RETURNING id, name, loyalty_points`,
      [amount, id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "User not found" });
    }
    res.json({ message: "Points updated", user: result.rows[0] });
  } catch (err) {
    next(err);
  }
};

// Drivers with their performance stats (admin view)
export const getDriversWithStats = async (req, res, next) => {
  try {
    const result = await pool.query(`
      SELECT u.id, u.name, u.phone, u.role,
             COALESCE(u.blocked, false) AS blocked,
             COALESCE(u.loyalty_points, 0) AS loyalty_points,
             COUNT(o.id) FILTER (WHERE o.status = 'delivered') AS deliveries,
             COUNT(o.id) FILTER (WHERE o.status = 'cancelled') AS cancelled,
             COALESCE(SUM(o.driver_fee) FILTER (WHERE o.status = 'delivered'), 0)
               AS earnings,
             BOOL_OR(o.status = 'on_the_way') AS active,
             (SELECT ROUND(AVG(rt.rating), 1)
              FROM ratings rt
              JOIN orders o2 ON rt.order_id = o2.id
              WHERE o2.driver_id = u.id) AS rating
      FROM users u
      LEFT JOIN orders o ON o.driver_id = u.id
      WHERE u.role = 'driver'
      GROUP BY u.id
      ORDER BY deliveries DESC, u.id DESC
    `);
    res.json(result.rows.map((d) => ({
      ...d,
      deliveries: Number(d.deliveries),
      cancelled: Number(d.cancelled),
      earnings: Number(d.earnings),
      loyalty_points: Number(d.loyalty_points),
      rating: d.rating != null ? Number(d.rating) : null,
      active: d.active === true,
    })));
  } catch (err) {
    next(err);
  }
};

// A user's order history (admin view)
export const getUserOrders = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await pool.query(
      `SELECT o.id, o.status, o.total, o.created_at,
              r.name AS restaurant_name
       FROM orders o
       LEFT JOIN restaurants r ON o.restaurant_id = r.id
       WHERE o.user_id = $1
       ORDER BY o.id DESC`,
      [id]
    );
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
};
// Update user
export const updateUser = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, phone } = req.body;

    const result = await pool.query(
      "UPDATE users SET name = $1, phone = $2 WHERE id = $3 RETURNING id, name, phone, role",
      [name, phone, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "User not found" });
    }

    res.json({ message: "User updated", user: result.rows[0] });
  } catch (err) {
    next(err);
  }
};

// Delete user
export const deleteUser = async (req, res, next) => {
  try {
    const { id } = req.params;

    const result = await pool.query("DELETE FROM users WHERE id = $1", [id]);

    if (result.rowCount === 0) {
      return res.status(404).json({ error: "User not found" });
    }

    res.json({ message: "User deleted" });
  } catch (err) {
    next(err);
  }
};
// Update restaurant
export const updateRestaurant = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, location } = req.body;

    const result = await pool.query(
      "UPDATE restaurants SET name = $1, location = $2 WHERE id = $3 RETURNING *",
      [name, location, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Restaurant not found" });
    }

    res.json({ message: "Restaurant updated", restaurant: result.rows[0] });
  } catch (err) {
    next(err);
  }
};

// Toggle restaurant admin flags (approved / verified / blocked / is_open).
// Send any subset, e.g. { verified: true } or { blocked: true }.
export const updateRestaurantFlags = async (req, res, next) => {
  try {
    const { id } = req.params;
    const allowed = ["approved", "verified", "blocked", "is_open"];
    const sets = [];
    const vals = [];
    let i = 1;
    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        sets.push(`${key} = $${i++}`);
        vals.push(req.body[key] === true);
      }
    }
    if (sets.length === 0) {
      return res.status(400).json({ error: "No flags provided" });
    }
    vals.push(id);
    const result = await pool.query(
      `UPDATE restaurants SET ${sets.join(", ")} WHERE id = $${i} RETURNING *`,
      vals
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Restaurant not found" });
    }
    res.json({ message: "Restaurant updated", restaurant: result.rows[0] });
  } catch (err) {
    next(err);
  }
};

// Sponsor a restaurant for N days (0 days = stop sponsoring).
export const sponsorRestaurant = async (req, res, next) => {
  try {
    const { id } = req.params;
    const days = Number(req.body.days || 0);
    const result = days > 0
      ? await pool.query(
          `UPDATE restaurants
           SET sponsored = true, sponsored_until = NOW() + ($1 || ' days')::interval
           WHERE id = $2 RETURNING *`,
          [days, id]
        )
      : await pool.query(
          `UPDATE restaurants SET sponsored = false, sponsored_until = NULL
           WHERE id = $1 RETURNING *`,
          [id]
        );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Restaurant not found" });
    }
    res.json({ message: "Sponsorship updated", restaurant: result.rows[0] });
  } catch (err) {
    next(err);
  }
};

// Delete restaurant
export const deleteRestaurant = async (req, res, next) => {
  try {
    const { id } = req.params;

    // Both deletes must succeed or neither: a failure on the second one used to
    // leave the restaurant in place with its whole menu already gone.
    const deleted = await withTransaction(async (client) => {
      await client.query("DELETE FROM menu_items WHERE restaurant_id = $1", [id]);
      const result = await client.query(
        "DELETE FROM restaurants WHERE id = $1",
        [id]
      );
      return result.rowCount;
    });

    if (deleted === 0) {
      return res.status(404).json({ error: "Restaurant not found" });
    }

    res.json({ message: "Restaurant deleted" });
  } catch (err) {
    next(err);
  }
};

// Get all restaurants
export const getAllRestaurants = async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT r.*, u.name AS owner_name, u.phone AS owner_phone
       FROM restaurants r
       LEFT JOIN users u ON r.owner_id = u.id
       ORDER BY r.id DESC`
    );
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
};

// Get all orders (admin view)
export const getAllOrders = async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT o.*, 
        u.name AS customer_name,
        d.name AS driver_name,
        r.name AS restaurant_name
       FROM orders o
       LEFT JOIN users u ON o.user_id = u.id
       LEFT JOIN users d ON o.driver_id = d.id
       LEFT JOIN restaurants r ON o.restaurant_id = r.id
       ORDER BY o.id DESC`
    );
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
};


// ─── Admin dashboard stats ───────────────────────────────────────────────────
export const getAdminStats = async (req, res, next) => {
  try {
    const totals = await pool.query(`
      SELECT
        (SELECT COUNT(*) FROM users WHERE role = 'customer') AS total_customers,
        (SELECT COUNT(*) FROM users WHERE role = 'driver') AS total_drivers,
        (SELECT COUNT(*) FROM restaurants) AS total_restaurants,
        (SELECT COUNT(*) FROM orders) AS total_orders,
        (SELECT COUNT(*) FROM orders WHERE created_at::date = CURRENT_DATE)
          AS today_orders,
        (SELECT COALESCE(SUM(total), 0) FROM orders
          WHERE status = 'delivered' AND created_at::date = CURRENT_DATE)
          AS today_revenue,
        (SELECT COALESCE(SUM(total), 0) FROM orders WHERE status = 'delivered')
          AS total_revenue,
        (SELECT COUNT(*) FROM orders WHERE status = 'pending') AS pending_orders,
        (SELECT COUNT(*) FROM orders WHERE status = 'cancelled')
          AS cancelled_orders,
        (SELECT COUNT(DISTINCT driver_id) FROM orders
          WHERE status = 'on_the_way' AND driver_id IS NOT NULL)
          AS active_drivers,
        (SELECT COUNT(*) FROM users WHERE created_at >= date_trunc('week', NOW()))
          AS new_users_week,
        (SELECT COUNT(*) FROM complaints WHERE status = 'pending')
          AS open_complaints
    `);

    const topRestaurants = await pool.query(`
      SELECT r.id, r.name,
             COALESCE(r.avg_rating, 0) AS rating,
             COUNT(o.id) AS orders,
             COALESCE(SUM(o.total) FILTER (WHERE o.status = 'delivered'), 0) AS revenue
      FROM restaurants r
      LEFT JOIN orders o ON o.restaurant_id = r.id
      GROUP BY r.id, r.name, r.avg_rating
      ORDER BY orders DESC, revenue DESC
      LIMIT 5
    `);

    const topCustomers = await pool.query(`
      SELECT u.id, u.name,
             COUNT(o.id) AS orders,
             COALESCE(SUM(o.total), 0) AS spent
      FROM users u
      JOIN orders o ON o.user_id = u.id
      WHERE u.role = 'customer'
      GROUP BY u.id, u.name
      ORDER BY orders DESC
      LIMIT 5
    `);

    const topDrivers = await pool.query(`
      SELECT u.id, u.name,
             COUNT(o.id) FILTER (WHERE o.status = 'delivered') AS deliveries
      FROM users u
      JOIN orders o ON o.driver_id = u.id
      WHERE u.role = 'driver'
      GROUP BY u.id, u.name
      ORDER BY deliveries DESC
      LIMIT 5
    `);

    const daily = await pool.query(`
      SELECT to_char(d.day, 'Dy') AS label,
             COALESCE(COUNT(o.id), 0)::int AS orders,
             COALESCE(SUM(o.total) FILTER (WHERE o.status = 'delivered'), 0) AS revenue
      FROM generate_series(
             (NOW() - INTERVAL '6 days')::date, NOW()::date, INTERVAL '1 day'
           ) AS d(day)
      LEFT JOIN orders o ON o.created_at::date = d.day
      GROUP BY d.day
      ORDER BY d.day ASC
    `);

    const t = totals.rows[0];
    res.json({
      total_customers: Number(t.total_customers),
      total_drivers: Number(t.total_drivers),
      total_restaurants: Number(t.total_restaurants),
      total_orders: Number(t.total_orders),
      today_orders: Number(t.today_orders),
      today_revenue: Number(t.today_revenue),
      total_revenue: Number(t.total_revenue),
      pending_orders: Number(t.pending_orders),
      cancelled_orders: Number(t.cancelled_orders),
      active_drivers: Number(t.active_drivers),
      new_users_week: Number(t.new_users_week),
      open_complaints: Number(t.open_complaints),
      top_restaurants: topRestaurants.rows.map((r) => ({
        id: r.id, name: r.name,
        orders: Number(r.orders), revenue: Number(r.revenue),
        rating: Number(r.rating),
      })),
      top_customers: topCustomers.rows.map((r) => ({
        id: r.id, name: r.name,
        orders: Number(r.orders), spent: Number(r.spent),
      })),
      top_drivers: topDrivers.rows.map((r) => ({
        id: r.id, name: r.name, deliveries: Number(r.deliveries),
      })),
      daily: daily.rows.map((r) => ({
        label: r.label, orders: Number(r.orders), revenue: Number(r.revenue),
      })),
    });
  } catch (err) {
    next(err);
  }
};

// ─── Admin order management ──────────────────────────────────────────────────
const ORDER_STATUSES = [
  "pending", "confirmed", "on_the_way", "delivered", "cancelled",
];

// Change an order's status to any valid value.
export const adminSetOrderStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    if (!ORDER_STATUSES.includes(status)) {
      return res.status(400).json({ error: "Invalid status" });
    }
    // stamp delivered_at when moving to delivered
    const result = await pool.query(
      `UPDATE orders
       SET status = $1,
           delivered_at = CASE WHEN $1 = 'delivered' THEN NOW() ELSE delivered_at END
       WHERE id = $2 RETURNING *`,
      [status, id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Order not found" });
    }
    res.json({ message: "Status updated", order: result.rows[0] });
  } catch (err) {
    next(err);
  }
};

// Assign / reassign a driver to an order.
export const adminAssignDriver = async (req, res, next) => {
  try {
    const { id } = req.params;
    const driverId = req.body.driver_id ? Number(req.body.driver_id) : null;

    if (driverId !== null) {
      const driver = await pool.query(
        "SELECT 1 FROM users WHERE id = $1 AND role = 'driver'",
        [driverId]
      );
      if (driver.rows.length === 0) {
        return res.status(400).json({ error: "Driver not found" });
      }
    }

    const result = await pool.query(
      "UPDATE orders SET driver_id = $1 WHERE id = $2 RETURNING *",
      [driverId, id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Order not found" });
    }
    res.json({ message: "Driver assigned", order: result.rows[0] });
  } catch (err) {
    next(err);
  }
};

// Refund an order: mark refunded and cancel it.
export const adminRefundOrder = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await pool.query(
      `UPDATE orders SET refunded = true, status = 'cancelled'
       WHERE id = $1 RETURNING *`,
      [id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Order not found" });
    }
    res.json({ message: "Order refunded", order: result.rows[0] });
  } catch (err) {
    next(err);
  }
};

// also add update restaurant banner
export const updateRestaurantBanner = async (req, res, next) => {
  const { id } = req.params;
  const bannerUrl = req.file ? req.file.path : null;

  try {
    // A failed / missing upload used to silently blank the existing banner.
    if (!bannerUrl) {
      return res.status(400).json({ error: "No banner image uploaded" });
    }

    const result = await pool.query(
      "UPDATE restaurants SET banner_url = $1 WHERE id = $2 RETURNING *",
      [bannerUrl, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Restaurant not found" });
    }

    res.json({ message: "Banner updated", restaurant: result.rows[0] });
  } catch (err) {
    next(err);
  }
};