export const checkRole = (roles) => {
  return (req, res, next) => {
    // Without verifyToken in front of this, req.user is undefined and reading
    // .role would throw a TypeError that looks like a server bug.
    if (!req.user) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    if (!roles.includes(req.user.role)) {
      return res
        .status(403)
        .json({ error: "Access denied: insufficient permissions" });
    }

    next();
  };
};
