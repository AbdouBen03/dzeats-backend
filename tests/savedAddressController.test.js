import { jest } from "@jest/globals";
import { mockReq, mockRes, rows } from "./helpers.js";

const query = jest.fn();
jest.unstable_mockModule("../config/db.js", () => ({ default: { query } }));

const { getSavedAddresses, addSavedAddress, deleteSavedAddress } = await import(
  "../controllers/savedAddressController.js"
);

beforeEach(() => {
  query.mockReset();
});

describe("getSavedAddresses", () => {
  it("returns the addresses of the current user", async () => {
    query.mockResolvedValue(rows({ id: 1, label: "Home" }));
    const res = mockRes();

    await getSavedAddresses(mockReq({ user: { id: 2 } }), res);

    expect(query.mock.calls[0][1]).toEqual([2]);
    expect(res.body).toEqual([{ id: 1, label: "Home" }]);
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await getSavedAddresses(mockReq({ user: { id: 2 } }), res);

    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: "db down" });
  });
});

describe("addSavedAddress", () => {
  it("inserts the address for the current user and returns it", async () => {
    query.mockResolvedValue(rows({ id: 5, label: "Work", address: "Str 1" }));
    const res = mockRes();

    await addSavedAddress(
      mockReq({ user: { id: 2 }, body: { label: "Work", address: "Str 1" } }),
      res
    );

    expect(query.mock.calls[0][1]).toEqual([2, "Work", "Str 1"]);
    expect(res.body).toEqual({ id: 5, label: "Work", address: "Str 1" });
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await addSavedAddress(mockReq({ user: { id: 2 }, body: {} }), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("deleteSavedAddress", () => {
  it("scopes the delete to the owning user", async () => {
    query.mockResolvedValue(rows());
    const res = mockRes();

    await deleteSavedAddress(
      mockReq({ user: { id: 2 }, params: { id: "5" } }),
      res
    );

    expect(query.mock.calls[0][1]).toEqual(["5", 2]);
    expect(res.body).toEqual({ message: "Address deleted" });
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await deleteSavedAddress(
      mockReq({ user: { id: 2 }, params: { id: "5" } }),
      res
    );

    expect(res.statusCode).toBe(500);
  });
});
