import { jest } from "@jest/globals";
import { mockReq, mockRes, rows } from "./helpers.js";

const query = jest.fn();
jest.unstable_mockModule("../config/db.js", () => ({ default: { query } }));

const {
  validatePromoCode,
  getAllPromoCodes,
  createPromoCode,
  deletePromoCode,
} = await import("../controllers/promoController.js");

beforeEach(() => {
  query.mockReset();
});

describe("validatePromoCode", () => {
  it("uppercases the code and returns the computed discount", async () => {
    query.mockResolvedValue(rows({ code: "SAVE10", discount_percent: 10 }));
    const res = mockRes();

    await validatePromoCode(
      mockReq({ body: { code: "save10", total: 250 } }),
      res
    );

    expect(query.mock.calls[0][1]).toEqual(["SAVE10"]);
    expect(res.body).toEqual({
      valid: true,
      code: "SAVE10",
      discount_percent: 10,
      discount_amount: "25.00",
    });
  });

  it("rejects a code that matched nothing", async () => {
    query.mockResolvedValue(rows());
    const res = mockRes();

    await validatePromoCode(mockReq({ body: { code: "nope", total: 100 } }), res);

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ error: "Invalid or expired promo code" });
  });

  it("answers 500 when the code is missing from the body", async () => {
    const res = mockRes();

    await validatePromoCode(mockReq({ body: { total: 100 } }), res);

    expect(res.statusCode).toBe(500);
    expect(query).not.toHaveBeenCalled();
  });
});

describe("getAllPromoCodes", () => {
  it("returns every promo code", async () => {
    query.mockResolvedValue(rows({ id: 2 }, { id: 1 }));
    const res = mockRes();

    await getAllPromoCodes(mockReq(), res);

    expect(res.body).toEqual([{ id: 2 }, { id: 1 }]);
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await getAllPromoCodes(mockReq(), res);

    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: "db down" });
  });
});

describe("createPromoCode", () => {
  it("stores the code uppercased", async () => {
    query.mockResolvedValue(rows({ id: 9, code: "NEW5" }));
    const res = mockRes();

    await createPromoCode(
      mockReq({
        body: {
          code: "new5",
          discount_percent: 5,
          max_uses: 100,
          expires_at: null,
        },
      }),
      res
    );

    expect(query.mock.calls[0][1]).toEqual(["NEW5", 5, 100, null]);
    expect(res.body).toEqual({ id: 9, code: "NEW5" });
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("duplicate code"));
    const res = mockRes();

    await createPromoCode(mockReq({ body: { code: "a" } }), res);

    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: "duplicate code" });
  });
});

describe("deletePromoCode", () => {
  it("deletes by id", async () => {
    query.mockResolvedValue(rows());
    const res = mockRes();

    await deletePromoCode(mockReq({ params: { id: "3" } }), res);

    expect(query.mock.calls[0][1]).toEqual(["3"]);
    expect(res.body).toEqual({ message: "Promo code deleted" });
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await deletePromoCode(mockReq({ params: { id: "3" } }), res);

    expect(res.statusCode).toBe(500);
  });
});
