import { jest } from "@jest/globals";
import { mockReq, mockRes, rows } from "./helpers.js";

const query = jest.fn();
jest.unstable_mockModule("../config/db.js", () => ({ default: { query } }));

const {
  getRestaurants,
  createRestaurant,
  updateRestaurantSettings,
  getRestaurantAnalytics,
  updateMyRestaurant,
} = await import("../controllers/restaurantController.js");

beforeEach(() => {
  query.mockReset();
});

describe("getRestaurants", () => {
  it("returns the listing rows", async () => {
    query.mockResolvedValue(rows({ id: 2 }, { id: 1 }));
    const res = mockRes();

    await getRestaurants(mockReq(), res);

    expect(res.body).toEqual([{ id: 2 }, { id: 1 }]);
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await getRestaurants(mockReq(), res);

    expect(res.statusCode).toBe(500);
    expect(res.body).toBe("db down");
  });
});

describe("createRestaurant", () => {
  it("inserts name and location", async () => {
    query.mockResolvedValue(rows({ id: 3, name: "Pizzeria" }));
    const res = mockRes();

    await createRestaurant(
      mockReq({ body: { name: "Pizzeria", location: "Alger" } }),
      res
    );

    expect(query.mock.calls[0][1]).toEqual(["Pizzeria", "Alger"]);
    expect(res.body).toEqual({ id: 3, name: "Pizzeria" });
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await createRestaurant(mockReq({ body: {} }), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("updateRestaurantSettings", () => {
  it("coerces numeric fields and scopes the update to the owner", async () => {
    query.mockResolvedValue(rows({ id: 9 }));
    const res = mockRes();

    await updateRestaurantSettings(
      mockReq({
        user: { id: 3 },
        body: {
          is_open: true,
          opening_time: "09:00",
          closing_time: "23:00",
          min_order: "500",
          delivery_time_min: "20",
          delivery_time_max: "40",
          category: "Pizza",
          delivery_zone: "Centre",
          latitude: "36.7",
          longitude: "3.05",
        },
      }),
      res
    );

    expect(query.mock.calls[0][1]).toEqual([
      true,
      "09:00",
      "23:00",
      500,
      20,
      40,
      "Pizza",
      "Centre",
      36.7,
      3.05,
      3,
    ]);
    expect(res.body).toEqual({ id: 9 });
  });

  it("passes null coordinates through untouched", async () => {
    query.mockResolvedValue(rows({ id: 9 }));
    const res = mockRes();

    await updateRestaurantSettings(
      mockReq({ user: { id: 3 }, body: { is_open: false } }),
      res
    );

    const params = query.mock.calls[0][1];
    expect(params[8]).toBeNull();
    expect(params[9]).toBeNull();
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await updateRestaurantSettings(
      mockReq({ user: { id: 3 }, body: {} }),
      res
    );

    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: "db down" });
  });
});

describe("getRestaurantAnalytics", () => {
  const stubAnalytics = ({ bestSeller = { name: "Pizza", qty: "12" }, avg = "4.5" } = {}) => {
    query
      .mockResolvedValueOnce(rows({ id: 9, name: "Pizzeria" }))
      .mockResolvedValueOnce(
        rows({
          orders_this_week: "5",
          revenue_this_week: "2500",
          revenue_total: "9000",
          delivered_total: "18",
        })
      )
      .mockResolvedValueOnce(bestSeller ? rows(bestSeller) : rows())
      .mockResolvedValueOnce(rows({ total_customers: "7", returning_customers: "2" }))
      .mockResolvedValueOnce(
        rows({ label: "Mon", date: "2026-08-10", orders: "2", revenue: "800" })
      )
      .mockResolvedValueOnce(rows({ avg, cnt: "6" }));
  };

  it("returns the numeric dashboard payload", async () => {
    stubAnalytics();
    const res = mockRes();

    await getRestaurantAnalytics(mockReq({ user: { id: 3 } }), res);

    expect(res.body).toEqual({
      orders_this_week: 5,
      revenue_this_week: 2500,
      revenue_total: 9000,
      delivered_total: 18,
      best_seller: { name: "Pizza", qty: 12 },
      total_customers: 7,
      returning_customers: 2,
      rating: 4.5,
      ratings_count: 6,
      daily: [
        { label: "Mon", date: "2026-08-10", orders: 2, revenue: 800 },
      ],
    });
  });

  it("reports no best seller and a zero rating when there is no data", async () => {
    stubAnalytics({ bestSeller: null, avg: null });
    const res = mockRes();

    await getRestaurantAnalytics(mockReq({ user: { id: 3 } }), res);

    expect(res.body.best_seller).toBeNull();
    expect(res.body.rating).toBe(0);
  });

  it("404s when the owner has no restaurant", async () => {
    query.mockResolvedValueOnce(rows());
    const res = mockRes();

    await getRestaurantAnalytics(mockReq({ user: { id: 3 } }), res);

    expect(res.statusCode).toBe(404);
    expect(res.body).toEqual({ error: "Restaurant not found" });
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await getRestaurantAnalytics(mockReq({ user: { id: 3 } }), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("updateMyRestaurant", () => {
  it("updates the banner when a file was uploaded", async () => {
    query.mockResolvedValue(rows({ id: 9, banner_url: "https://cdn/b.png" }));
    const req = mockReq({
      user: { id: 3 },
      body: { name: "New", location: "Oran" },
    });
    req.file = { path: "https://cdn/b.png" };
    const res = mockRes();

    await updateMyRestaurant(req, res);

    expect(query.mock.calls[0][0]).toContain("banner_url");
    expect(query.mock.calls[0][1]).toEqual([
      "New",
      "Oran",
      "https://cdn/b.png",
      3,
    ]);
    expect(res.body.message).toBe("Restaurant updated");
  });

  it("leaves the banner alone when no file was uploaded", async () => {
    query.mockResolvedValue(rows({ id: 9 }));
    const res = mockRes();

    await updateMyRestaurant(
      mockReq({ user: { id: 3 }, body: { name: "New", location: "Oran" } }),
      res
    );

    expect(query.mock.calls[0][0]).not.toContain("banner_url");
    expect(query.mock.calls[0][1]).toEqual(["New", "Oran", 3]);
  });

  it("404s when the owner has no restaurant to update", async () => {
    query.mockResolvedValue(rows());
    const res = mockRes();

    await updateMyRestaurant(mockReq({ user: { id: 3 }, body: {} }), res);

    expect(res.statusCode).toBe(404);
    expect(res.body).toEqual({ error: "Restaurant not found" });
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await updateMyRestaurant(mockReq({ user: { id: 3 }, body: {} }), res);

    expect(res.statusCode).toBe(500);
  });
});
