import { jest } from "@jest/globals";
import { mockReq, mockRes, rows } from "./helpers.js";

const query = jest.fn();
const hash = jest.fn();
const compare = jest.fn();
const sign = jest.fn();

jest.unstable_mockModule("../config/db.js", () => ({ default: { query } }));
jest.unstable_mockModule("bcrypt", () => ({ default: { hash, compare } }));
jest.unstable_mockModule("jsonwebtoken", () => ({ default: { sign } }));

const {
  register,
  login,
  saveFcmToken,
  updateProfile,
  changePassword,
  getMyStats,
} = await import("../controllers/authController.js");

beforeEach(() => {
  query.mockReset();
  hash.mockReset();
  compare.mockReset();
  sign.mockReset();
  process.env.JWT_SECRET = "test-secret";
  jest.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("register", () => {
  it("hashes the password and defaults the role to customer", async () => {
    hash.mockResolvedValue("hashed");
    query.mockResolvedValue(rows({ id: 1, name: "Ali" }));
    const res = mockRes();

    await register(
      mockReq({ body: { name: "Ali", phone: "0555", password: "pw" } }),
      res
    );

    expect(hash).toHaveBeenCalledWith("pw", 10);
    expect(query.mock.calls[0][1]).toEqual(["Ali", "0555", "hashed", "customer"]);
    expect(res.body).toEqual({ id: 1, name: "Ali" });
  });

  it("keeps an explicitly provided role", async () => {
    hash.mockResolvedValue("hashed");
    query.mockResolvedValue(rows({ id: 2 }));

    await register(
      mockReq({
        body: { name: "R", phone: "0666", password: "pw", role: "restaurant" },
      }),
      mockRes()
    );

    expect(query.mock.calls[0][1][3]).toBe("restaurant");
  });

  it("answers 500 when the insert fails", async () => {
    hash.mockResolvedValue("hashed");
    query.mockRejectedValue(new Error("duplicate phone"));
    const res = mockRes();

    await register(mockReq({ body: { password: "pw" } }), res);

    expect(res.statusCode).toBe(500);
    expect(res.body).toBe("duplicate phone");
  });
});

describe("login", () => {
  it("returns a token plus profile fields on success", async () => {
    query.mockResolvedValue(
      rows({
        id: 5,
        role: "customer",
        name: "Ali",
        phone: "0555",
        password: "hashed",
        blocked: false,
      })
    );
    compare.mockResolvedValue(true);
    sign.mockReturnValue("jwt-token");
    const res = mockRes();

    await login(mockReq({ body: { phone: "0555", password: "pw" } }), res);

    expect(sign).toHaveBeenCalledWith(
      { id: 5, role: "customer" },
      "test-secret",
      { expiresIn: "7d" }
    );
    expect(res.body).toEqual({
      token: "jwt-token",
      role: "customer",
      name: "Ali",
      phone: "0555",
    });
  });

  it("rejects an unknown phone number", async () => {
    query.mockResolvedValue(rows());
    const res = mockRes();

    await login(mockReq({ body: { phone: "0000", password: "pw" } }), res);

    expect(res.statusCode).toBe(400);
    expect(res.body).toBe("User not found");
    expect(compare).not.toHaveBeenCalled();
  });

  it("rejects a wrong password", async () => {
    query.mockResolvedValue(rows({ id: 5, password: "hashed" }));
    compare.mockResolvedValue(false);
    const res = mockRes();

    await login(mockReq({ body: { phone: "0555", password: "bad" } }), res);

    expect(res.statusCode).toBe(400);
    expect(res.body).toBe("Wrong password");
    expect(sign).not.toHaveBeenCalled();
  });

  it("refuses to log in a blocked account", async () => {
    query.mockResolvedValue(rows({ id: 5, password: "hashed", blocked: true }));
    compare.mockResolvedValue(true);
    const res = mockRes();

    await login(mockReq({ body: { phone: "0555", password: "pw" } }), res);

    expect(res.statusCode).toBe(403);
    expect(res.body).toBe(
      "Your account has been blocked. Contact support."
    );
    expect(sign).not.toHaveBeenCalled();
  });

  it("answers 500 when the lookup fails", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await login(mockReq({ body: { phone: "0555", password: "pw" } }), res);

    expect(res.statusCode).toBe(500);
    expect(res.body).toBe("db down");
  });
});

describe("saveFcmToken", () => {
  it("stores the token against the authenticated user", async () => {
    query.mockResolvedValue(rows());
    const res = mockRes();

    await saveFcmToken(
      mockReq({ user: { id: 4 }, body: { fcm_token: "tok" } }),
      res
    );

    expect(query.mock.calls[0][1]).toEqual(["tok", 4]);
    expect(res.body).toEqual({ message: "FCM token saved" });
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await saveFcmToken(mockReq({ user: { id: 4 }, body: {} }), res);

    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: "db down" });
  });
});

describe("updateProfile", () => {
  it("returns the updated user", async () => {
    query.mockResolvedValue(rows({ id: 4, name: "New", phone: "0777" }));
    const res = mockRes();

    await updateProfile(
      mockReq({ user: { id: 4 }, body: { name: "New", phone: "0777" } }),
      res
    );

    expect(query.mock.calls[0][1]).toEqual(["New", "0777", 4]);
    expect(res.body).toEqual({
      message: "Profile updated",
      user: { id: 4, name: "New", phone: "0777" },
    });
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await updateProfile(mockReq({ user: { id: 4 }, body: {} }), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("changePassword", () => {
  const req = () =>
    mockReq({
      user: { id: 4 },
      body: { current_password: "old", new_password: "new" },
    });

  it("hashes and stores the new password when the current one matches", async () => {
    query
      .mockResolvedValueOnce(rows({ id: 4, password: "hashed-old" }))
      .mockResolvedValueOnce(rows());
    compare.mockResolvedValue(true);
    hash.mockResolvedValue("hashed-new");
    const res = mockRes();

    await changePassword(req(), res);

    expect(compare).toHaveBeenCalledWith("old", "hashed-old");
    expect(hash).toHaveBeenCalledWith("new", 10);
    expect(query.mock.calls[1][1]).toEqual(["hashed-new", 4]);
    expect(res.body).toEqual({ message: "Password changed successfully" });
  });

  it("404s when the user no longer exists", async () => {
    query.mockResolvedValueOnce(rows());
    const res = mockRes();

    await changePassword(req(), res);

    expect(res.statusCode).toBe(404);
    expect(res.body).toEqual({ error: "User not found" });
  });

  it("400s when the current password is wrong", async () => {
    query.mockResolvedValueOnce(rows({ id: 4, password: "hashed-old" }));
    compare.mockResolvedValue(false);
    const res = mockRes();

    await changePassword(req(), res);

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ error: "Current password is wrong" });
    expect(hash).not.toHaveBeenCalled();
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await changePassword(req(), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("getMyStats", () => {
  it("merges order stats with the loyalty points", async () => {
    query
      .mockResolvedValueOnce(
        rows({ total_orders: "3", delivered_orders: "2", total_spent: "900" })
      )
      .mockResolvedValueOnce(rows({ loyalty_points: 40 }));
    const res = mockRes();

    await getMyStats(mockReq({ user: { id: 4 } }), res);

    expect(res.body).toEqual({
      total_orders: "3",
      delivered_orders: "2",
      total_spent: "900",
      loyalty_points: 40,
    });
  });

  it("falls back to zero points when the user row is missing", async () => {
    query
      .mockResolvedValueOnce(rows({ total_orders: "0" }))
      .mockResolvedValueOnce(rows());
    const res = mockRes();

    await getMyStats(mockReq({ user: { id: 4 } }), res);

    expect(res.body.loyalty_points).toBe(0);
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await getMyStats(mockReq({ user: { id: 4 } }), res);

    expect(res.statusCode).toBe(500);
  });
});
