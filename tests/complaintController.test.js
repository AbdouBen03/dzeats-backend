import { jest } from "@jest/globals";
import { mockReq, mockRes, rows } from "./helpers.js";

const query = jest.fn();
jest.unstable_mockModule("../config/db.js", () => ({ default: { query } }));

const {
  submitComplaint,
  getMyComplaints,
  getAllComplaints,
  updateComplaintStatus,
} = await import("../controllers/complaintController.js");

beforeEach(() => {
  query.mockReset();
});

describe("submitComplaint", () => {
  it("stores the complaint against the current user", async () => {
    query.mockResolvedValue(rows({ id: 1, type: "late" }));
    const res = mockRes();

    await submitComplaint(
      mockReq({
        user: { id: 6 },
        body: { order_id: 11, type: "late", description: "1h late" },
      }),
      res
    );

    expect(query.mock.calls[0][1]).toEqual([6, 11, "late", "1h late"]);
    expect(res.body).toEqual({
      message: "Complaint submitted",
      complaint: { id: 1, type: "late" },
    });
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await submitComplaint(mockReq({ user: { id: 6 }, body: {} }), res);

    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: "db down" });
  });
});

describe("getMyComplaints", () => {
  it("returns only the current user's complaints", async () => {
    query.mockResolvedValue(rows({ id: 2 }));
    const res = mockRes();

    await getMyComplaints(mockReq({ user: { id: 6 } }), res);

    expect(query.mock.calls[0][1]).toEqual([6]);
    expect(res.body).toEqual([{ id: 2 }]);
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await getMyComplaints(mockReq({ user: { id: 6 } }), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("getAllComplaints", () => {
  it("returns the joined admin view", async () => {
    query.mockResolvedValue(rows({ id: 2, reporter_name: "Ali" }));
    const res = mockRes();

    await getAllComplaints(mockReq(), res);

    expect(query.mock.calls[0][0]).toContain("reporter_name");
    expect(res.body).toEqual([{ id: 2, reporter_name: "Ali" }]);
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await getAllComplaints(mockReq(), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("updateComplaintStatus", () => {
  it("updates the status and returns the updated row", async () => {
    query.mockResolvedValue(rows({ id: 2, status: "resolved" }));
    const res = mockRes();

    await updateComplaintStatus(
      mockReq({ params: { id: "2" }, body: { status: "resolved" } }),
      res
    );

    expect(query.mock.calls[0][1]).toEqual(["resolved", "2"]);
    expect(res.body).toEqual({
      message: "Status updated",
      complaint: { id: 2, status: "resolved" },
    });
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await updateComplaintStatus(
      mockReq({ params: { id: "2" }, body: { status: "resolved" } }),
      res
    );

    expect(res.statusCode).toBe(500);
  });
});
