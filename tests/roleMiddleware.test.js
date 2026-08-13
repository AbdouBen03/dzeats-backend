import { jest } from "@jest/globals";
import { mockReq, mockRes } from "./helpers.js";
import { checkRole } from "../middleware/roleMiddleware.js";

describe("checkRole", () => {
  it("lets an allowed role through", () => {
    const req = mockReq({ user: { role: "admin" } });
    const res = mockRes();
    const next = jest.fn();

    checkRole(["admin", "restaurant"])(req, res, next);

    expect(next).toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });

  it("denies a role that is not in the allow list", () => {
    const req = mockReq({ user: { role: "customer" } });
    const res = mockRes();
    const next = jest.fn();

    checkRole(["admin"])(req, res, next);

    expect(res.statusCode).toBe(403);
    expect(res.body).toBe("Access denied: insufficient permissions");
    expect(next).not.toHaveBeenCalled();
  });

  it("denies when the user has no role at all", () => {
    const req = mockReq({ user: {} });
    const res = mockRes();
    const next = jest.fn();

    checkRole(["admin"])(req, res, next);

    expect(res.statusCode).toBe(403);
    expect(next).not.toHaveBeenCalled();
  });
});
