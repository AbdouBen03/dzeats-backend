import pool from "../config/db.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { badRequest, forbidden } from "../utils/httpError.js";
import { uploadedFileUrl } from "../utils/rows.js";

// ─────────────────────────────────────────────────────────────────────────────
// Community reviews feed
//
// Tables (run COMMUNITY_SETUP.sql once on the database):
//   community_posts(id, user_id, restaurant_id, rating, caption, photo_url, created_at)
//   community_likes(post_id, user_id)         -- composite PK
//   community_comments(id, post_id, user_id, comment, created_at)
// ─────────────────────────────────────────────────────────────────────────────

// CREATE A POST — multipart: photo (file), rating, caption, restaurant_id
export const createPost = asyncHandler(async (req, res) => {
  const { rating, caption, restaurant_id } = req.body;
  const photoUrl = uploadedFileUrl(req);

  if (!photoUrl && (!caption || !caption.trim())) {
    throw badRequest("Add a photo or write something");
  }

  const result = await pool.query(
    `INSERT INTO community_posts (user_id, restaurant_id, rating, caption, photo_url)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [
      req.user.id,
      restaurant_id ? Number(restaurant_id) : null,
      rating ? Number(rating) : 0,
      caption ? caption.trim() : null,
      photoUrl,
    ]
  );

  res.status(201).json(result.rows[0]);
});

// GET FEED — newest first, with author + restaurant names, counts, liked flag
export const getFeed = asyncHandler(async (req, res) => {
  const result = await pool.query(
    `SELECT p.id, p.user_id, p.restaurant_id, p.rating, p.caption,
            p.photo_url, p.created_at,
            u.name AS author_name,
            r.name AS restaurant_name,
            (SELECT COUNT(*) FROM community_likes l WHERE l.post_id = p.id) AS like_count,
            (SELECT COUNT(*) FROM community_comments c WHERE c.post_id = p.id) AS comment_count,
            EXISTS(
              SELECT 1 FROM community_likes l
              WHERE l.post_id = p.id AND l.user_id = $1
            ) AS liked
     FROM community_posts p
     JOIN users u ON u.id = p.user_id
     LEFT JOIN restaurants r ON r.id = p.restaurant_id
     ORDER BY p.created_at DESC
     LIMIT 100`,
    [req.user.id]
  );
  res.json(result.rows);
});

// TOGGLE LIKE — returns { liked, like_count }
export const toggleLike = asyncHandler(async (req, res) => {
  const userId = req.user.id;
  const postId = Number(req.params.id);

  const existing = await pool.query(
    "SELECT 1 FROM community_likes WHERE post_id = $1 AND user_id = $2",
    [postId, userId]
  );

  let liked;
  if (existing.rows.length > 0) {
    await pool.query(
      "DELETE FROM community_likes WHERE post_id = $1 AND user_id = $2",
      [postId, userId]
    );
    liked = false;
  } else {
    await pool.query(
      "INSERT INTO community_likes (post_id, user_id) VALUES ($1, $2)",
      [postId, userId]
    );
    liked = true;
  }

  const count = await pool.query(
    "SELECT COUNT(*) AS c FROM community_likes WHERE post_id = $1",
    [postId]
  );

  res.json({ liked, like_count: Number(count.rows[0].c) });
});

// GET COMMENTS — oldest first
export const getComments = asyncHandler(async (req, res) => {
  const result = await pool.query(
    `SELECT c.id, c.user_id, c.comment, c.created_at, u.name AS author_name
     FROM community_comments c
     JOIN users u ON u.id = c.user_id
     WHERE c.post_id = $1
     ORDER BY c.created_at ASC`,
    [Number(req.params.id)]
  );
  res.json(result.rows);
});

// ADD COMMENT — returns the created comment with author_name
export const addComment = asyncHandler(async (req, res) => {
  const userId = req.user.id;
  const postId = Number(req.params.id);
  const { comment } = req.body;

  if (!comment || !comment.trim()) {
    throw badRequest("Comment is empty");
  }

  const inserted = await pool.query(
    `INSERT INTO community_comments (post_id, user_id, comment)
     VALUES ($1, $2, $3) RETURNING *`,
    [postId, userId, comment.trim()]
  );

  const u = await pool.query("SELECT name FROM users WHERE id = $1", [userId]);

  res.status(201).json({
    ...inserted.rows[0],
    author_name: u.rows[0]?.name || "",
  });
});

// DELETE POST — only the author can delete their own post
export const deletePost = asyncHandler(async (req, res) => {
  const result = await pool.query(
    "DELETE FROM community_posts WHERE id = $1 AND user_id = $2 RETURNING id",
    [Number(req.params.id), req.user.id]
  );

  if (result.rows.length === 0) {
    throw forbidden("Not allowed or post not found");
  }
  res.json({ success: true });
});
