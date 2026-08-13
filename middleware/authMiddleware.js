import jwt from "jsonwebtoken";

export const verifyToken = (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader) {
    return res.status(401).json({ error: "No token provided" });
  }

  const [scheme, token] = authHeader.split(" ");

  if (scheme !== "Bearer" || !token) {
    return res
      .status(401)
      .json({ error: "Malformed Authorization header, expected 'Bearer <token>'" });
  }

  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch (err) {
    // An expired token is recoverable by logging in again, so it must be
    // distinguishable from a tampered one instead of both being "403".
    if (err.name === "TokenExpiredError") {
      return res
        .status(401)
        .json({ error: "Token expired", code: err.name });
    }
    if (err.name === "JsonWebTokenError" || err.name === "NotBeforeError") {
      return res.status(401).json({ error: "Invalid token", code: err.name });
    }
    // Anything else (e.g. a misconfigured secret) is a server fault: let the
    // central handler log it rather than reporting it as a client error.
    return next(err);
  }
};
