
import crypto from "crypto";

export function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

export function isValidPassword(password) {
  return typeof password === "string" && password.length >= 10;
}

export function isValidPlan(durationMonths, price) {
  return (
    [1, 3, 12].includes(Number(durationMonths)) &&
    Number.isFinite(Number(price)) &&
    Number(price) >= 0
  );
}

export function hashRegistrationCode(code) {
  return crypto
    .createHash("sha256")
    .update(String(code || "").trim().toUpperCase())
    .digest("hex");
}

export function isMembershipValid(status, expiryDate, today = new Date()) {
  if (status !== "Active" || !expiryDate) return false;

  const expiry = new Date(expiryDate);
  const current = new Date(today);

  expiry.setHours(0, 0, 0, 0);
  current.setHours(0, 0, 0, 0);

  return !Number.isNaN(expiry.getTime()) && expiry >= current;
}

export function classifyMembershipAlert(
  status,
  expiryDate,
  today = new Date(),
) {
  const expiry = new Date(expiryDate);
  const current = new Date(today);

  expiry.setHours(0, 0, 0, 0);
  current.setHours(0, 0, 0, 0);

  if (expiry < current) return "Expired";
  if (status !== "Active") return "Inactive";

  const limit = new Date(current);
  limit.setDate(limit.getDate() + 7);

  return expiry <= limit ? "Expiring soon" : null;
}
