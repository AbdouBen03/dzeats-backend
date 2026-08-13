import { jest } from "@jest/globals";
import { mockReq, mockRes, rows } from "./helpers.js";

const query = jest.fn();
const hash = jest.fn();
jest.unstable_mockModule("../config/db.js", () => ({ default: { query } }));
jest.unstable_mockModule("bcrypt", () => ({ default: { hash } }));

const {
  createUser,
  createRestaurantForOwner,
  getAllUsers,
  setUserBlocked,
  adjustUserPoints,
  getDriversWithStats,
  getUserOrders,
  updateUser,
  deleteUser,
  updateRestaurant,
  updateRestaurantFlags,
  sponsorRestaurant,
  deleteRestaurant,
  getAllRestaurants,
  getAllOrders,
  getAdminStats,
  adminSetOrderStatus,
  adminAssignDriver,
  adminRefundOrder,
  updateRestaurantBanner,
} = await import("../controllers/adminController.js");

beforeEach(() => {
  query.mockReset();
  hash.mockReset();
  jest.spyOn(console, "log").mockImplementation(() => {});
  jest.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("createUser", () => {
  it("creates a staff user with a hashed password", async () => {
    hash.mockResolvedValue("hashed");
    query.mockResolvedValue(rows({ id: 1, role: "driver" }));
    const res = mockRes();

    await createUser(
      mockReq({
        user: { id: 1, role: "admin" },
        body: { name: "D", phone: "0555", password: "pw", role: "driver" },
      }),
      res
    );

    expect(query.mock.calls[0][1]).toEqual(["D", "0555", "hashed", "driver"]);
    expect(res.body).toEqual({
      message: "User created",
      user: { id: 1, role: "driver" },
    });
  });

  it("rejects a role outside the allow list", async () => {
    const res = mockRes();

    await createUser(mockReq({ body: { role: "customer" } }), res);

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ error: "Invalid role" });
    expect(query).not.toHaveBeenCalled();
  });

  it("answers 500 on failure", async () => {
    hash.mockResolvedValue("hashed");
    query.mockRejectedValue(new Error("duplicate phone"));
    const res = mockRes();

    await createUser(mockReq({ body: { role: "admin", password: "pw" } }), res);

    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: "duplicate phone" });
  });
});

describe("createRestaurantForOwner", () => {
  it("stores the uploaded banner", async () => {
    query.mockResolvedValue(rows({ id: 9 }));
    const req = mockReq({ body: { name: "R", location: "Alger", owner_id: 3 } });
    req.file = { path: "https://cdn/b.png" };
    const res = mockRes();

    await createRestaurantForOwner(req, res);

    expect(query.mock.calls[0][1]).toEqual([
      "R",
      "Alger",
      3,
      "https://cdn/b.png",
    ]);
    expect(res.body).toEqual({
      message: "Restaurant created",
      restaurant: { id: 9 },
    });
  });

  it("stores a null banner when no file was uploaded", async () => {
    query.mockResolvedValue(rows({ id: 9 }));
    const res = mockRes();

    await createRestaurantForOwner(mockReq({ body: { name: "R" } }), res);

    expect(query.mock.calls[0][1][3]).toBeNull();
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await createRestaurantForOwner(mockReq({ body: {} }), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("simple list endpoints", () => {
  it.each([
    ["getAllUsers", getAllUsers, mockReq()],
    ["getAllRestaurants", getAllRestaurants, mockReq()],
    ["getAllOrders", getAllOrders, mockReq()],
    ["getUserOrders", getUserOrders, mockReq({ params: { id: "4" } })],
  ])("%s returns the rows", async (_name, handler, req) => {
    query.mockResolvedValue(rows({ id: 1 }));
    const res = mockRes();

    await handler(req, res);

    expect(res.body).toEqual([{ id: 1 }]);
  });

  it.each([
    ["getAllUsers", getAllUsers, mockReq()],
    ["getAllRestaurants", getAllRestaurants, mockReq()],
    ["getAllOrders", getAllOrders, mockReq()],
    ["getUserOrders", getUserOrders, mockReq({ params: { id: "4" } })],
  ])("%s answers 500 on failure", async (_name, handler, req) => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await handler(req, res);

    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: "db down" });
  });

  it("getUserOrders scopes the query to the user", async () => {
    query.mockResolvedValue(rows());
    await getUserOrders(mockReq({ params: { id: "4" } }), mockRes());
    expect(query.mock.calls[0][1]).toEqual(["4"]);
  });
});

describe("setUserBlocked", () => {
  it("coerces the flag to a strict boolean", async () => {
    query.mockResolvedValue(rows({ id: 4, blocked: true }));
    const res = mockRes();

    await setUserBlocked(
      mockReq({ params: { id: "4" }, body: { blocked: "yes" } }),
      res
    );

    expect(query.mock.calls[0][1]).toEqual([false, "4"]);
  });

  it("blocks the user and returns the updated row", async () => {
    query.mockResolvedValue(rows({ id: 4, blocked: true }));
    const res = mockRes();

    await setUserBlocked(
      mockReq({ params: { id: "4" }, body: { blocked: true } }),
      res
    );

    expect(query.mock.calls[0][1]).toEqual([true, "4"]);
    expect(res.body).toEqual({
      message: "User updated",
      user: { id: 4, blocked: true },
    });
  });

  it("404s for an unknown user", async () => {
    query.mockResolvedValue(rows());
    const res = mockRes();

    await setUserBlocked(
      mockReq({ params: { id: "4" }, body: { blocked: true } }),
      res
    );

    expect(res.statusCode).toBe(404);
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await setUserBlocked(mockReq({ params: { id: "4" }, body: {} }), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("adjustUserPoints", () => {
  it("passes the numeric delta through", async () => {
    query.mockResolvedValue(rows({ id: 4, loyalty_points: 30 }));
    const res = mockRes();

    await adjustUserPoints(
      mockReq({ params: { id: "4" }, body: { amount: "-10" } }),
      res
    );

    expect(query.mock.calls[0][1]).toEqual([-10, "4"]);
    expect(res.body.user).toEqual({ id: 4, loyalty_points: 30 });
  });

  it("defaults a missing amount to zero", async () => {
    query.mockResolvedValue(rows({ id: 4 }));

    await adjustUserPoints(mockReq({ params: { id: "4" }, body: {} }), mockRes());

    expect(query.mock.calls[0][1]).toEqual([0, "4"]);
  });

  it("404s for an unknown user", async () => {
    query.mockResolvedValue(rows());
    const res = mockRes();

    await adjustUserPoints(
      mockReq({ params: { id: "4" }, body: { amount: 5 } }),
      res
    );

    expect(res.statusCode).toBe(404);
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await adjustUserPoints(mockReq({ params: { id: "4" }, body: {} }), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("getDriversWithStats", () => {
  it("normalises the aggregate strings into numbers", async () => {
    query.mockResolvedValue(
      rows({
        id: 5,
        name: "D",
        deliveries: "12",
        cancelled: "1",
        earnings: "3600",
        loyalty_points: "0",
        rating: "4.5",
        active: true,
      })
    );
    const res = mockRes();

    await getDriversWithStats(mockReq(), res);

    expect(res.body[0]).toEqual({
      id: 5,
      name: "D",
      deliveries: 12,
      cancelled: 1,
      earnings: 3600,
      loyalty_points: 0,
      rating: 4.5,
      active: true,
    });
  });

  it("keeps a null rating null and defaults active to false", async () => {
    query.mockResolvedValue(
      rows({
        id: 5,
        deliveries: "0",
        cancelled: "0",
        earnings: "0",
        loyalty_points: "0",
        rating: null,
        active: null,
      })
    );
    const res = mockRes();

    await getDriversWithStats(mockReq(), res);

    expect(res.body[0].rating).toBeNull();
    expect(res.body[0].active).toBe(false);
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await getDriversWithStats(mockReq(), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("updateUser", () => {
  it("updates name and phone", async () => {
    query.mockResolvedValue(rows({ id: 4, name: "New" }));
    const res = mockRes();

    await updateUser(
      mockReq({ params: { id: "4" }, body: { name: "New", phone: "0555" } }),
      res
    );

    expect(query.mock.calls[0][1]).toEqual(["New", "0555", "4"]);
    expect(res.body.message).toBe("User updated");
  });

  it("404s for an unknown user", async () => {
    query.mockResolvedValue(rows());
    const res = mockRes();

    await updateUser(mockReq({ params: { id: "4" }, body: {} }), res);

    expect(res.statusCode).toBe(404);
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await updateUser(mockReq({ params: { id: "4" }, body: {} }), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("deleteUser", () => {
  it("deletes by id", async () => {
    query.mockResolvedValue(rows());
    const res = mockRes();

    await deleteUser(mockReq({ params: { id: "4" } }), res);

    expect(query.mock.calls[0][1]).toEqual(["4"]);
    expect(res.body).toEqual({ message: "User deleted" });
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("fk violation"));
    const res = mockRes();

    await deleteUser(mockReq({ params: { id: "4" } }), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("updateRestaurant", () => {
  it("updates name and location", async () => {
    query.mockResolvedValue(rows({ id: 9 }));
    const res = mockRes();

    await updateRestaurant(
      mockReq({ params: { id: "9" }, body: { name: "R", location: "Oran" } }),
      res
    );

    expect(query.mock.calls[0][1]).toEqual(["R", "Oran", "9"]);
    expect(res.body.message).toBe("Restaurant updated");
  });

  it("404s for an unknown restaurant", async () => {
    query.mockResolvedValue(rows());
    const res = mockRes();

    await updateRestaurant(mockReq({ params: { id: "9" }, body: {} }), res);

    expect(res.statusCode).toBe(404);
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await updateRestaurant(mockReq({ params: { id: "9" }, body: {} }), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("updateRestaurantFlags", () => {
  it("builds the SET clause from the provided flags only", async () => {
    query.mockResolvedValue(rows({ id: 9 }));
    const res = mockRes();

    await updateRestaurantFlags(
      mockReq({
        params: { id: "9" },
        body: { verified: true, blocked: false, unknown_flag: true },
      }),
      res
    );

    expect(query.mock.calls[0][0]).toContain("verified = $1, blocked = $2");
    expect(query.mock.calls[0][0]).toContain("WHERE id = $3");
    expect(query.mock.calls[0][1]).toEqual([true, false, "9"]);
    expect(res.body.message).toBe("Restaurant updated");
  });

  it("coerces non-boolean flag values to false", async () => {
    query.mockResolvedValue(rows({ id: 9 }));

    await updateRestaurantFlags(
      mockReq({ params: { id: "9" }, body: { approved: "true" } }),
      mockRes()
    );

    expect(query.mock.calls[0][1]).toEqual([false, "9"]);
  });

  it("400s when no known flag was provided", async () => {
    const res = mockRes();

    await updateRestaurantFlags(
      mockReq({ params: { id: "9" }, body: { nope: true } }),
      res
    );

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ error: "No flags provided" });
    expect(query).not.toHaveBeenCalled();
  });

  it("404s for an unknown restaurant", async () => {
    query.mockResolvedValue(rows());
    const res = mockRes();

    await updateRestaurantFlags(
      mockReq({ params: { id: "9" }, body: { is_open: true } }),
      res
    );

    expect(res.statusCode).toBe(404);
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await updateRestaurantFlags(
      mockReq({ params: { id: "9" }, body: { is_open: true } }),
      res
    );

    expect(res.statusCode).toBe(500);
  });
});

describe("sponsorRestaurant", () => {
  it("sponsors for the given number of days", async () => {
    query.mockResolvedValue(rows({ id: 9, sponsored: true }));
    const res = mockRes();

    await sponsorRestaurant(
      mockReq({ params: { id: "9" }, body: { days: "7" } }),
      res
    );

    expect(query.mock.calls[0][0]).toContain("sponsored = true");
    expect(query.mock.calls[0][1]).toEqual([7, "9"]);
    expect(res.body.message).toBe("Sponsorship updated");
  });

  it("clears the sponsorship when days is zero or missing", async () => {
    query.mockResolvedValue(rows({ id: 9, sponsored: false }));
    const res = mockRes();

    await sponsorRestaurant(mockReq({ params: { id: "9" }, body: {} }), res);

    expect(query.mock.calls[0][0]).toContain("sponsored = false");
    expect(query.mock.calls[0][1]).toEqual(["9"]);
  });

  it("404s for an unknown restaurant", async () => {
    query.mockResolvedValue(rows());
    const res = mockRes();

    await sponsorRestaurant(
      mockReq({ params: { id: "9" }, body: { days: 7 } }),
      res
    );

    expect(res.statusCode).toBe(404);
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await sponsorRestaurant(mockReq({ params: { id: "9" }, body: {} }), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("deleteRestaurant", () => {
  it("removes the menu items before the restaurant", async () => {
    query.mockResolvedValue(rows());
    const res = mockRes();

    await deleteRestaurant(mockReq({ params: { id: "9" } }), res);

    expect(query.mock.calls[0][0]).toContain("menu_items");
    expect(query.mock.calls[1][0]).toContain("restaurants");
    expect(res.body).toEqual({ message: "Restaurant deleted" });
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await deleteRestaurant(mockReq({ params: { id: "9" } }), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("getAdminStats", () => {
  const stubStats = () => {
    query
      .mockResolvedValueOnce(
        rows({
          total_customers: "10",
          total_drivers: "3",
          total_restaurants: "4",
          total_orders: "50",
          today_orders: "5",
          today_revenue: "2500",
          total_revenue: "40000",
          pending_orders: "2",
          cancelled_orders: "1",
          active_drivers: "1",
          new_users_week: "6",
          open_complaints: "0",
        })
      )
      .mockResolvedValueOnce(
        rows({ id: 9, name: "R", rating: "4.5", orders: "20", revenue: "9000" })
      )
      .mockResolvedValueOnce(rows({ id: 4, name: "C", orders: "8", spent: "3000" }))
      .mockResolvedValueOnce(rows({ id: 5, name: "D", deliveries: "12" }))
      .mockResolvedValueOnce(rows({ label: "Mon", orders: "3", revenue: "1200" }));
  };

  it("returns fully numeric dashboard stats", async () => {
    stubStats();
    const res = mockRes();

    await getAdminStats(mockReq(), res);

    expect(res.body).toEqual({
      total_customers: 10,
      total_drivers: 3,
      total_restaurants: 4,
      total_orders: 50,
      today_orders: 5,
      today_revenue: 2500,
      total_revenue: 40000,
      pending_orders: 2,
      cancelled_orders: 1,
      active_drivers: 1,
      new_users_week: 6,
      open_complaints: 0,
      top_restaurants: [
        { id: 9, name: "R", orders: 20, revenue: 9000, rating: 4.5 },
      ],
      top_customers: [{ id: 4, name: "C", orders: 8, spent: 3000 }],
      top_drivers: [{ id: 5, name: "D", deliveries: 12 }],
      daily: [{ label: "Mon", orders: 3, revenue: 1200 }],
    });
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await getAdminStats(mockReq(), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("adminSetOrderStatus", () => {
  it("updates a valid status", async () => {
    query.mockResolvedValue(rows({ id: 20, status: "delivered" }));
    const res = mockRes();

    await adminSetOrderStatus(
      mockReq({ params: { id: "20" }, body: { status: "delivered" } }),
      res
    );

    expect(query.mock.calls[0][1]).toEqual(["delivered", "20"]);
    expect(res.body).toEqual({
      message: "Status updated",
      order: { id: 20, status: "delivered" },
    });
  });

  it("rejects an unknown status", async () => {
    const res = mockRes();

    await adminSetOrderStatus(
      mockReq({ params: { id: "20" }, body: { status: "teleported" } }),
      res
    );

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ error: "Invalid status" });
    expect(query).not.toHaveBeenCalled();
  });

  it("404s for an unknown order", async () => {
    query.mockResolvedValue(rows());
    const res = mockRes();

    await adminSetOrderStatus(
      mockReq({ params: { id: "20" }, body: { status: "pending" } }),
      res
    );

    expect(res.statusCode).toBe(404);
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await adminSetOrderStatus(
      mockReq({ params: { id: "20" }, body: { status: "pending" } }),
      res
    );

    expect(res.statusCode).toBe(500);
  });
});

describe("adminAssignDriver", () => {
  it("assigns a numeric driver id", async () => {
    query.mockResolvedValue(rows({ id: 20, driver_id: 5 }));
    const res = mockRes();

    await adminAssignDriver(
      mockReq({ params: { id: "20" }, body: { driver_id: "5" } }),
      res
    );

    expect(query.mock.calls[0][1]).toEqual([5, "20"]);
    expect(res.body.message).toBe("Driver assigned");
  });

  it("unassigns when no driver id is given", async () => {
    query.mockResolvedValue(rows({ id: 20, driver_id: null }));

    await adminAssignDriver(
      mockReq({ params: { id: "20" }, body: {} }),
      mockRes()
    );

    expect(query.mock.calls[0][1]).toEqual([null, "20"]);
  });

  it("404s for an unknown order", async () => {
    query.mockResolvedValue(rows());
    const res = mockRes();

    await adminAssignDriver(mockReq({ params: { id: "20" }, body: {} }), res);

    expect(res.statusCode).toBe(404);
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await adminAssignDriver(mockReq({ params: { id: "20" }, body: {} }), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("adminRefundOrder", () => {
  it("marks the order refunded and cancelled", async () => {
    query.mockResolvedValue(rows({ id: 20, refunded: true, status: "cancelled" }));
    const res = mockRes();

    await adminRefundOrder(mockReq({ params: { id: "20" } }), res);

    expect(query.mock.calls[0][1]).toEqual(["20"]);
    expect(res.body.message).toBe("Order refunded");
  });

  it("404s for an unknown order", async () => {
    query.mockResolvedValue(rows());
    const res = mockRes();

    await adminRefundOrder(mockReq({ params: { id: "20" } }), res);

    expect(res.statusCode).toBe(404);
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await adminRefundOrder(mockReq({ params: { id: "20" } }), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("updateRestaurantBanner", () => {
  it("stores the uploaded banner url", async () => {
    query.mockResolvedValue(rows({ id: 9, banner_url: "https://cdn/b.png" }));
    const req = mockReq({ params: { id: "9" } });
    req.file = { path: "https://cdn/b.png" };
    const res = mockRes();

    await updateRestaurantBanner(req, res);

    expect(query.mock.calls[0][1]).toEqual(["https://cdn/b.png", "9"]);
    expect(res.body.message).toBe("Banner updated");
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await updateRestaurantBanner(mockReq({ params: { id: "9" } }), res);

    expect(res.statusCode).toBe(500);
  });
});
