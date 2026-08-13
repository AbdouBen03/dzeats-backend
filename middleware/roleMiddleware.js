export const checkRole = (roles) => {
  return (req, res, next) => {
    // Defensive: this must always run after verifyToken.
    if (!req.user) {
      return res.status(401).json("No token provided");
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json("Access denied: insufficient permissions");
    }

    next();
  };
};
