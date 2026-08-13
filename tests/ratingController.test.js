import { jest } from "@jest/globals";
import { mockReq, mockRes, rows } from "./helpers.js";

const query = jest.fn();
jest.unstable_mockModule("../config/db.js", () => ({ default: { query } }));

const {
  submitRating,
  rateRestaurant,
  getMyRestaurantRating,
  getRestaurantRatings,
} = await import("../controllers/ratingController.js");

beforeEach(() => {
  query.mockReset();
  jest.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("submitRating", () => {
  const req = () =>
    mockReq({
      user: { id: 4 },
      body: { order_id: 20, rating: 5, comment: "great" },
    });

  it("inserts the rating and refreshes the restaurant average", async () => {
    query
      .mockResolvedValueOnce(rows({ id: 20, status: "delivered", restaurant_id: 9 }))
      .mockResolvedValueOnce(rows()) // no existing rating
      .mockResolvedValueOnce(rows()) // insert
      .mockResolvedValueOnce(rows({ avg: "4.5" }))
      .mockResolvedValueOnce(rows()); // update restaurant
    const res = mockRes();

    await submitRating(req(), res);

    expect(query.mock.calls[2][1]).toEqual([20, 4, 9, 5, "great"]);
    expect(query.mock.calls[4][1]).toEqual(["4.5", 9]);
    expect(res.body).toEqual({ message: "Rating submitted ⭐" });
  });

  it("404s when the order does not belong to the user", async () => {
    query.mockResolvedValueOnce(rows());
    const res = mockRes();

    await submitRating(req(), res);

    expect(res.statusCode).toBe(404);
    expect(res.body).toEqual({ error: "Order not found" });
  });

  it("400s when the order is not delivered yet", async () => {
    query.mockResolvedValueOnce(rows({ id: 20, status: "preparing" }));
    const res = mockRes();

    await submitRating(req(), res);

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ error: "Can only rate delivered orders" });
  });

  it("400s when the order was already rated", async () => {
    query
      .mockResolvedValueOnce(rows({ id: 20, status: "delivered", restaurant_id: 9 }))
      .mockResolvedValueOnce(rows({ id: 1 }));
    const res = mockRes();

    await submitRating(req(), res);

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ error: "Already rated this order" });
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await submitRating(req(), res);

    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: "db down" });
  });
});

describe("rateRestaurant", () => {
  it("requires both restaurant_id and rating", async () => {
    const res = mockRes();

    await rateRestaurant(mockReq({ user: { id: 4 }, body: { rating: 5 } }), res);

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ error: "restaurant_id and rating required" });
    expect(query).not.toHaveBeenCalled();
  });

  it("updates the existing standalone rating", async () => {
    query
      .mockResolvedValueOnce(rows({ id: 77 }))
      .mockResolvedValueOnce(rows())
      .mockResolvedValueOnce(rows({ avg: "4.0" }))
      .mockResolvedValueOnce(rows());
    const res = mockRes();

    await rateRestaurant(
      mockReq({ user: { id: 4 }, body: { restaurant_id: 9, rating: 4 } }),
      res
    );

    expect(query.mock.calls[1][0]).toContain("UPDATE ratings");
    expect(query.mock.calls[1][1]).toEqual([4, null, 77]);
    expect(res.body).toEqual({ message: "Rating submitted ⭐", avg: "4.0" });
  });

  it("inserts a new standalone rating when none exists", async () => {
    query
      .mockResolvedValueOnce(rows())
      .mockResolvedValueOnce(rows())
      .mockResolvedValueOnce(rows({ avg: "5.0" }))
      .mockResolvedValueOnce(rows());
    const res = mockRes();

    await rateRestaurant(
      mockReq({
        user: { id: 4 },
        body: { restaurant_id: 9, rating: 5, comment: "top" },
      }),
      res
    );

    expect(query.mock.calls[1][0]).toContain("INSERT INTO ratings");
    expect(query.mock.calls[1][1]).toEqual([4, 9, 5, "top"]);
    expect(res.body.avg).toBe("5.0");
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await rateRestaurant(
      mockReq({ user: { id: 4 }, body: { restaurant_id: 9, rating: 5 } }),
      res
    );

    expect(res.statusCode).toBe(500);
  });
});

describe("getMyRestaurantRating", () => {
  it("returns the stored rating", async () => {
    query.mockResolvedValue(rows({ rating: 4, comment: "ok" }));
    const res = mockRes();

    await getMyRestaurantRating(
      mockReq({ user: { id: 4 }, params: { restaurant_id: "9" } }),
      res
    );

    expect(query.mock.calls[0][1]).toEqual([4, "9"]);
    expect(res.body).toEqual({ rating: 4, comment: "ok" });
  });

  it("returns an empty object when the user has not rated yet", async () => {
    query.mockResolvedValue(rows());
    const res = mockRes();

    await getMyRestaurantRating(
      mockReq({ user: { id: 4 }, params: { restaurant_id: "9" } }),
      res
    );

    expect(res.body).toEqual({});
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await getMyRestaurantRating(
      mockReq({ user: { id: 4 }, params: { restaurant_id: "9" } }),
      res
    );

    expect(res.statusCode).toBe(500);
  });
});

describe("getRestaurantRatings", () => {
  it("returns the ratings with the customer name", async () => {
    query.mockResolvedValue(rows({ id: 1, customer_name: "Ali" }));
    const res = mockRes();

    await getRestaurantRatings(mockReq({ params: { restaurant_id: "9" } }), res);

    expect(query.mock.calls[0][1]).toEqual(["9"]);
    expect(res.body).toEqual([{ id: 1, customer_name: "Ali" }]);
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await getRestaurantRatings(mockReq({ params: { restaurant_id: "9" } }), res);

    expect(res.statusCode).toBe(500);
  });
});
