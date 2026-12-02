import jwt from "jsonwebtoken";
export function auth(req, res, next) {
  try {
    const t = (req.headers.authorization || "").replace(/^Bearer /, "");
    req.user = jwt.verify(t, process.env.JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ message: "Please sign in again." });
  }
}
export const admin = (req, res, next) =>
  req.user?.role === "Admin"
    ? next()
    : res.status(403).json({ message: "Admin access required." });
