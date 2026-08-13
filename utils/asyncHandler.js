import { HttpError } from "./httpError.js";

// Wraps an async express handler so it no longer needs its own try/catch:
// HttpError becomes its own status, anything else becomes a logged 500.
export const asyncHandler = (handler) => async (req, res, next) => {
  try {
    await handler(req, res, next);
  } catch (err) {
    if (err instanceof HttpError) {
      return res.status(err.status).json({ error: err.message });
    }
    console.error(`${req.method} ${req.originalUrl} failed:`, err);
    res.status(500).json({ error: err.message });
  }
};
