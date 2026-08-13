import { jest } from "@jest/globals";
import { mockReq, mockRes, rows } from "./helpers.js";

const query = jest.fn();
jest.unstable_mockModule("../config/db.js", () => ({ default: { query } }));

const { getFavorites, getFavoriteIds, toggleFavorite } = await import(
  "../controllers/favoriteController.js"
);

beforeEach(() => {
  query.mockReset();
});

describe("getFavorites", () => {
  it("returns the favourited restaurants of the current user", async () => {
    query.mockResolvedValue(rows({ id: 1, name: "Pizza" }));
    const res = mockRes();

    await getFavorites(mockReq({ user: { id: 8 } }), res);

    expect(query.mock.calls[0][1]).toEqual([8]);
    expect(res.body).toEqual([{ id: 1, name: "Pizza" }]);
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await getFavorites(mockReq({ user: { id: 8 } }), res);

    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: "db down" });
  });
});

describe("getFavoriteIds", () => {
  it("flattens the rows into a list of restaurant ids", async () => {
    query.mockResolvedValue(rows({ restaurant_id: 3 }, { restaurant_id: 7 }));
    const res = mockRes();

    await getFavoriteIds(mockReq({ user: { id: 8 } }), res);

    expect(res.body).toEqual([3, 7]);
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await getFavoriteIds(mockReq({ user: { id: 8 } }), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("toggleFavorite", () => {
  it("removes the favourite when it already exists", async () => {
    query
      .mockResolvedValueOnce(rows({ user_id: 8, restaurant_id: 3 }))
      .mockResolvedValueOnce(rows());
    const res = mockRes();

    await toggleFavorite(
      mockReq({ user: { id: 8 }, body: { restaurant_id: 3 } }),
      res
    );

    expect(query.mock.calls[1][0]).toContain("DELETE");
    expect(res.body).toEqual({
      message: "Removed from favorites",
      isFavorite: false,
    });
  });

  it("inserts the favourite when it does not exist yet", async () => {
    query.mockResolvedValueOnce(rows()).mockResolvedValueOnce(rows());
    const res = mockRes();

    await toggleFavorite(
      mockReq({ user: { id: 8 }, body: { restaurant_id: 3 } }),
      res
    );

    expect(query.mock.calls[1][0]).toContain("INSERT");
    expect(query.mock.calls[1][1]).toEqual([8, 3]);
    expect(res.body).toEqual({
      message: "Added to favorites",
      isFavorite: true,
    });
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await toggleFavorite(
      mockReq({ user: { id: 8 }, body: { restaurant_id: 3 } }),
      res
    );

    expect(res.statusCode).toBe(500);
  });
});
