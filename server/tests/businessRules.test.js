
import test from "node:test";
import assert from "node:assert/strict";

import {
  normalizeEmail,
  isValidPassword,
  isValidPlan,
  hashRegistrationCode,
  isMembershipValid,
  classifyMembershipAlert,
} from "../src/businessRules.js";

// 1. Email should be converted to lowercase.
test("normalizes email addresses", () => {
  assert.equal(normalizeEmail("  TEST@EMAIL.COM "), "test@email.com");
});

// 2. A password with at least 10 characters is valid.
test("accepts passwords with 10 or more characters", () => {
  assert.equal(isValidPassword("GymPassword123"), true);
});

// 3. A short password is invalid.
test("rejects passwords shorter than 10 characters", () => {
  assert.equal(isValidPassword("short"), false);
});

// 4. Monthly plans are valid.
test("accepts monthly membership plans", () => {
  assert.equal(isValidPlan(1, 299), true);
});

// 5. Quarterly plans are valid.
test("accepts quarterly membership plans", () => {
  assert.equal(isValidPlan(3, 799), true);
});

// 6. Annual plans are valid.
test("accepts annual membership plans", () => {
  assert.equal(isValidPlan(12, 2499), true);
});

// 7. Unsupported membership durations are rejected.
test("rejects unsupported membership durations", () => {
  assert.equal(isValidPlan(6, 1200), false);
});

// 8. Negative membership prices are rejected.
test("rejects negative membership prices", () => {
  assert.equal(isValidPlan(1, -100), false);
});

// 9. Registration codes are hashed consistently.
test("hashes registration codes consistently", () => {
  assert.equal(
    hashRegistrationCode(" abcd1234 "),
    hashRegistrationCode("ABCD1234"),
  );
});

// 10. An active membership that has not expired is valid.
test("allows active memberships that have not expired", () => {
  assert.equal(
    isMembershipValid("Active", "2026-12-10", new Date("2026-12-02")),
    true,
  );
});

// 11. Expired memberships are not valid.
test("blocks expired memberships", () => {
  assert.equal(
    isMembershipValid("Active", "2026-11-30", new Date("2026-12-02")),
    false,
  );
});

// 12. Inactive memberships are not valid.
test("blocks inactive memberships", () => {
  assert.equal(
    isMembershipValid("Inactive", "2026-12-10", new Date("2026-12-02")),
    false,
  );
});

// 13. Expired memberships receive an expired alert.
test("classifies expired memberships", () => {
  assert.equal(
    classifyMembershipAlert("Active", "2026-11-30", new Date("2026-12-02")),
    "Expired",
  );
});

// 14. Memberships expiring within seven days receive an alert.
test("classifies memberships expiring soon", () => {
  assert.equal(
    classifyMembershipAlert("Active", "2026-12-05", new Date("2026-12-02")),
    "Expiring soon",
  );
});

// 15. Inactive memberships receive an inactive alert.
test("classifies inactive memberships", () => {
  assert.equal(
    classifyMembershipAlert("Inactive", "2026-12-20", new Date("2026-12-02")),
    "Inactive",
  );
});

// 16. Memberships outside the alert period do not receive an alert.
test("does not alert on memberships expiring later", () => {
  assert.equal(
    classifyMembershipAlert("Active", "2027-01-15", new Date("2026-12-02")),
    null,
  );
});
