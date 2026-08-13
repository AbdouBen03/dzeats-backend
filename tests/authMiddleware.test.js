import { jest } from "@jest/globals";
import { mockReq, mockRes } from "./helpers.js";

const verify = jest.fn();
jest.unstable_mockModule("jsonwebtoken", () => ({
  default: { verify },
}));

const { verifyToken } = await import("../middleware/authMiddleware.js");

describe("verifyToken", () => {
  beforeEach(() => {
    verify.mockReset();
    process.env.JWT_SECRET = "test-secret";
  });

  it("rejects requests without an authorization header", () => {
    const req = mockReq();
    const res = mockRes();
    const next = jest.fn();

    verifyToken(req, res, next);

    expect(res.statusCode).toBe(401);
    expect(res.body).toBe("No token provided");
    expect(next).not.toHaveBeenCalled();
  });

  it("attaches the decoded payload to req.user and calls next", () => {
    verify.mockReturnValue({ id: 7, role: "admin" });
    const req = mockReq({ headers: { authorization: "Bearer abc.def.ghi" } });
    const res = mockRes();
    const next = jest.fn();

    verifyToken(req, res, next);

    expect(verify).toHaveBeenCalledWith("abc.def.ghi", "test-secret");
    expect(req.user).toEqual({ id: 7, role: "admin" });
    expect(next).toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });

  it("answers 403 when the token cannot be verified", () => {
    verify.mockImplementation(() => {
      throw new Error("jwt malformed");
    });
    const req = mockReq({ headers: { authorization: "Bearer bad" } });
    const res = mockRes();
    const next = jest.fn();

    verifyToken(req, res, next);

    expect(res.statusCode).toBe(403);
    expect(res.body).toBe("Invalid token");
    expect(next).not.toHaveBeenCalled();
  });
});
