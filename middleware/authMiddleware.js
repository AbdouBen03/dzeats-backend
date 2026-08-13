import jwt from "jsonwebtoken";

export const verifyToken = (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader) {
    return res.status(401).json("No token provided");
  }

  const [scheme, token] = authHeader.split(" ");

  if (!/^Bearer$/i.test(scheme || "") || !token) {
    return res.status(401).json("Malformed authorization header");
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = { id: decoded.id, role: decoded.role };
    next();
  } catch (err) {
    return res.status(403).json("Invalid token");
  }
};
