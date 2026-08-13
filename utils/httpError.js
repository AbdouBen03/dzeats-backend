// Log the real error server-side, send a generic message to the client so
// database/driver internals are never exposed in an API response.
export const serverError = (res, err, context = "") => {
  console.error(`[500]${context ? ` ${context}:` : ""}`, err);
  return res.status(500).json({ error: "Internal server error" });
};
