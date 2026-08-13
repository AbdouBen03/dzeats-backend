import { jest } from "@jest/globals";
import { mockReq, mockRes, rows } from "./helpers.js";

const query = jest.fn();
jest.unstable_mockModule("../config/db.js", () => ({ default: { query } }));

const {
  getMenu,
  getOwnerMenu,
  addMenuItem,
  editMenuItem,
  deleteMenuItem,
  toggleHideMenuItem,
} = await import("../controllers/menuController.js");

const dbItem = (overrides = {}) => ({
  id: 1,
  restaurant_id: 9,
  name: "Pizza",
  price: "450.50",
  is_hidden: false,
  image_url: null,
  category: "Main",
  ...overrides,
});

beforeEach(() => {
  query.mockReset();
});

describe("getMenu", () => {
  it("returns visible items with a numeric price", async () => {
    query.mockResolvedValue(rows(dbItem()));
    const res = mockRes();

    await getMenu(mockReq({ params: { restaurant_id: "9" } }), res);

    expect(query.mock.calls[0][1]).toEqual(["9"]);
    expect(res.body).toEqual([
      {
        id: 1,
        restaurant_id: 9,
        name: "Pizza",
        price: 450.5,
        is_hidden: false,
        image_url: null,
        category: "Main",
      },
    ]);
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await getMenu(mockReq({ params: { restaurant_id: "9" } }), res);

    expect(res.statusCode).toBe(500);
    expect(res.body).toBe("db down");
  });
});

describe("getOwnerMenu", () => {
  it("returns the owner's restaurant with its full menu", async () => {
    query
      .mockResolvedValueOnce(rows({ id: 9, owner_id: 3 }))
      .mockResolvedValueOnce(rows(dbItem({ is_hidden: true })));
    const res = mockRes();

    await getOwnerMenu(mockReq({ user: { id: 3 } }), res);

    expect(query.mock.calls[1][1]).toEqual([9]);
    expect(res.body.restaurant).toEqual({ id: 9, owner_id: 3 });
    expect(res.body.menu[0].price).toBe(450.5);
    expect(res.body.menu[0].is_hidden).toBe(true);
  });

  it("404s when the owner has no restaurant", async () => {
    query.mockResolvedValueOnce(rows());
    const res = mockRes();

    await getOwnerMenu(mockReq({ user: { id: 3 } }), res);

    expect(res.statusCode).toBe(404);
    expect(res.body).toEqual({ error: "No restaurant found" });
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await getOwnerMenu(mockReq({ user: { id: 3 } }), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("addMenuItem", () => {
  it("stores the uploaded image path and defaults the category", async () => {
    query
      .mockResolvedValueOnce(rows({ id: 9 }))
      .mockResolvedValueOnce(rows(dbItem()));
    const req = mockReq({ user: { id: 3 }, body: { name: "Pizza", price: "450.5" } });
    req.file = { path: "https://cdn/img.png" };
    const res = mockRes();

    await addMenuItem(req, res);

    expect(query.mock.calls[1][1]).toEqual([
      9,
      "Pizza",
      450.5,
      "https://cdn/img.png",
      "Main",
    ]);
    expect(res.body).toEqual(dbItem());
  });

  it("stores a null image when no file was uploaded", async () => {
    query
      .mockResolvedValueOnce(rows({ id: 9 }))
      .mockResolvedValueOnce(rows(dbItem()));
    const res = mockRes();

    await addMenuItem(
      mockReq({
        user: { id: 3 },
        body: { name: "Salad", price: "200", category: "Sides" },
      }),
      res
    );

    expect(query.mock.calls[1][1]).toEqual([9, "Salad", 200, null, "Sides"]);
  });

  it("403s when the user owns no restaurant", async () => {
    query.mockResolvedValueOnce(rows());
    const res = mockRes();

    await addMenuItem(mockReq({ user: { id: 3 }, body: {} }), res);

    expect(res.statusCode).toBe(403);
    expect(res.body).toEqual({ error: "Not your restaurant" });
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await addMenuItem(mockReq({ user: { id: 3 }, body: {} }), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("editMenuItem", () => {
  it("updates the image only when a new file was uploaded", async () => {
    query
      .mockResolvedValueOnce(rows(dbItem()))
      .mockResolvedValueOnce(rows(dbItem({ name: "New" })));
    const req = mockReq({
      user: { id: 3 },
      params: { id: "1" },
      body: { name: "New", price: "500" },
    });
    req.file = { path: "https://cdn/new.png" };
    const res = mockRes();

    await editMenuItem(req, res);

    expect(query.mock.calls[1][0]).toContain("image_url");
    expect(query.mock.calls[1][1]).toEqual([
      "New",
      500,
      "https://cdn/new.png",
      "Main",
      "1",
    ]);
  });

  it("keeps the existing image when no file was uploaded", async () => {
    query
      .mockResolvedValueOnce(rows(dbItem()))
      .mockResolvedValueOnce(rows(dbItem({ name: "New" })));
    const res = mockRes();

    await editMenuItem(
      mockReq({
        user: { id: 3 },
        params: { id: "1" },
        body: { name: "New", price: "500", category: "Drinks" },
      }),
      res
    );

    expect(query.mock.calls[1][0]).not.toContain("image_url");
    expect(query.mock.calls[1][1]).toEqual(["New", 500, "Drinks", "1"]);
  });

  it("403s when the item belongs to another owner", async () => {
    query.mockResolvedValueOnce(rows());
    const res = mockRes();

    await editMenuItem(
      mockReq({ user: { id: 3 }, params: { id: "1" }, body: {} }),
      res
    );

    expect(res.statusCode).toBe(403);
    expect(res.body).toEqual({ error: "Not authorized" });
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await editMenuItem(
      mockReq({ user: { id: 3 }, params: { id: "1" }, body: {} }),
      res
    );

    expect(res.statusCode).toBe(500);
  });
});

describe("deleteMenuItem", () => {
  it("deletes the item after the ownership check", async () => {
    query.mockResolvedValueOnce(rows(dbItem())).mockResolvedValueOnce(rows());
    const res = mockRes();

    await deleteMenuItem(mockReq({ user: { id: 3 }, params: { id: "1" } }), res);

    expect(query.mock.calls[1][1]).toEqual(["1"]);
    expect(res.body).toEqual({ message: "Item deleted" });
  });

  it("403s when the item belongs to another owner", async () => {
    query.mockResolvedValueOnce(rows());
    const res = mockRes();

    await deleteMenuItem(mockReq({ user: { id: 3 }, params: { id: "1" } }), res);

    expect(res.statusCode).toBe(403);
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await deleteMenuItem(mockReq({ user: { id: 3 }, params: { id: "1" } }), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("toggleHideMenuItem", () => {
  it("flips the current is_hidden value", async () => {
    query
      .mockResolvedValueOnce(rows(dbItem({ is_hidden: false })))
      .mockResolvedValueOnce(rows(dbItem({ is_hidden: true })));
    const res = mockRes();

    await toggleHideMenuItem(
      mockReq({ user: { id: 3 }, params: { id: "1" } }),
      res
    );

    expect(query.mock.calls[1][1]).toEqual([true, "1"]);
    expect(res.body).toEqual({
      message: "Item updated",
      item: dbItem({ is_hidden: true }),
    });
  });

  it("403s when the item belongs to another owner", async () => {
    query.mockResolvedValueOnce(rows());
    const res = mockRes();

    await toggleHideMenuItem(
      mockReq({ user: { id: 3 }, params: { id: "1" } }),
      res
    );

    expect(res.statusCode).toBe(403);
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await toggleHideMenuItem(
      mockReq({ user: { id: 3 }, params: { id: "1" } }),
      res
    );

    expect(res.statusCode).toBe(500);
  });
});
