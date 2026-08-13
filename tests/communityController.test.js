import { jest } from "@jest/globals";
import { mockReq, mockRes, rows } from "./helpers.js";

const query = jest.fn();
jest.unstable_mockModule("../config/db.js", () => ({ default: { query } }));

const {
  createPost,
  getFeed,
  toggleLike,
  getComments,
  addComment,
  deletePost,
} = await import("../controllers/communityController.js");

beforeEach(() => {
  query.mockReset();
});

describe("createPost", () => {
  it("stores a photo post with coerced rating and restaurant id", async () => {
    query.mockResolvedValue(rows({ id: 1 }));
    const req = mockReq({
      user: { id: 4 },
      body: { rating: "5", caption: "  tasty  ", restaurant_id: "9" },
    });
    req.file = { path: "https://cdn/p.png" };
    const res = mockRes();

    await createPost(req, res);

    expect(query.mock.calls[0][1]).toEqual([
      4,
      9,
      5,
      "tasty",
      "https://cdn/p.png",
    ]);
    expect(res.statusCode).toBe(201);
    expect(res.body).toEqual({ id: 1 });
  });

  it("defaults rating, restaurant and photo for a caption-only post", async () => {
    query.mockResolvedValue(rows({ id: 2 }));
    const res = mockRes();

    await createPost(mockReq({ user: { id: 4 }, body: { caption: "hi" } }), res);

    expect(query.mock.calls[0][1]).toEqual([4, null, 0, "hi", null]);
  });

  it("rejects a post with neither photo nor caption", async () => {
    const res = mockRes();

    await createPost(mockReq({ user: { id: 4 }, body: { caption: "   " } }), res);

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ error: "Add a photo or write something" });
    expect(query).not.toHaveBeenCalled();
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await createPost(mockReq({ user: { id: 4 }, body: { caption: "hi" } }), res);

    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: "db down" });
  });
});

describe("getFeed", () => {
  it("passes the viewer id so the liked flag is per-user", async () => {
    query.mockResolvedValue(rows({ id: 1, liked: true }));
    const res = mockRes();

    await getFeed(mockReq({ user: { id: 4 } }), res);

    expect(query.mock.calls[0][1]).toEqual([4]);
    expect(res.body).toEqual([{ id: 1, liked: true }]);
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await getFeed(mockReq({ user: { id: 4 } }), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("toggleLike", () => {
  it("unlikes an already liked post and returns the fresh count", async () => {
    query
      .mockResolvedValueOnce(rows({ "1": 1 }))
      .mockResolvedValueOnce(rows())
      .mockResolvedValueOnce(rows({ c: "3" }));
    const res = mockRes();

    await toggleLike(mockReq({ user: { id: 4 }, params: { id: "7" } }), res);

    expect(query.mock.calls[1][0]).toContain("DELETE");
    expect(query.mock.calls[1][1]).toEqual([7, 4]);
    expect(res.body).toEqual({ liked: false, like_count: 3 });
  });

  it("likes a post that was not liked yet", async () => {
    query
      .mockResolvedValueOnce(rows())
      .mockResolvedValueOnce(rows())
      .mockResolvedValueOnce(rows({ c: "1" }));
    const res = mockRes();

    await toggleLike(mockReq({ user: { id: 4 }, params: { id: "7" } }), res);

    expect(query.mock.calls[1][0]).toContain("INSERT");
    expect(res.body).toEqual({ liked: true, like_count: 1 });
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await toggleLike(mockReq({ user: { id: 4 }, params: { id: "7" } }), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("getComments", () => {
  it("returns the comments of the post", async () => {
    query.mockResolvedValue(rows({ id: 1, comment: "nice" }));
    const res = mockRes();

    await getComments(mockReq({ params: { id: "7" } }), res);

    expect(query.mock.calls[0][1]).toEqual([7]);
    expect(res.body).toEqual([{ id: 1, comment: "nice" }]);
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await getComments(mockReq({ params: { id: "7" } }), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("addComment", () => {
  it("trims the comment and returns it with the author name", async () => {
    query
      .mockResolvedValueOnce(rows({ id: 3, comment: "nice" }))
      .mockResolvedValueOnce(rows({ name: "Ali" }));
    const res = mockRes();

    await addComment(
      mockReq({ user: { id: 4 }, params: { id: "7" }, body: { comment: " nice " } }),
      res
    );

    expect(query.mock.calls[0][1]).toEqual([7, 4, "nice"]);
    expect(res.statusCode).toBe(201);
    expect(res.body).toEqual({ id: 3, comment: "nice", author_name: "Ali" });
  });

  it("falls back to an empty author name when the user row is missing", async () => {
    query
      .mockResolvedValueOnce(rows({ id: 3, comment: "nice" }))
      .mockResolvedValueOnce(rows());
    const res = mockRes();

    await addComment(
      mockReq({ user: { id: 4 }, params: { id: "7" }, body: { comment: "nice" } }),
      res
    );

    expect(res.body.author_name).toBe("");
  });

  it("rejects an empty comment", async () => {
    const res = mockRes();

    await addComment(
      mockReq({ user: { id: 4 }, params: { id: "7" }, body: { comment: "  " } }),
      res
    );

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ error: "Comment is empty" });
    expect(query).not.toHaveBeenCalled();
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await addComment(
      mockReq({ user: { id: 4 }, params: { id: "7" }, body: { comment: "nice" } }),
      res
    );

    expect(res.statusCode).toBe(500);
  });
});

describe("deletePost", () => {
  it("deletes only the caller's own post", async () => {
    query.mockResolvedValue(rows({ id: 7 }));
    const res = mockRes();

    await deletePost(mockReq({ user: { id: 4 }, params: { id: "7" } }), res);

    expect(query.mock.calls[0][1]).toEqual([7, 4]);
    expect(res.body).toEqual({ success: true });
  });

  it("403s when the post is not the caller's", async () => {
    query.mockResolvedValue(rows());
    const res = mockRes();

    await deletePost(mockReq({ user: { id: 4 }, params: { id: "7" } }), res);

    expect(res.statusCode).toBe(403);
    expect(res.body).toEqual({ error: "Not allowed or post not found" });
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await deletePost(mockReq({ user: { id: 4 }, params: { id: "7" } }), res);

    expect(res.statusCode).toBe(500);
  });
});
