
import { pool, ready } from "./src/db-postgres.js";

async function testDatabase() {
  try {
    await ready;

    const result = await pool.query(`
      SELECT
        (SELECT COUNT(*) FROM "Profiles") AS profiles,
        (SELECT COUNT(*) FROM "Members") AS members,
        (SELECT COUNT(*) FROM "MembershipPlans") AS plans,
        (SELECT COUNT(*) FROM "Memberships") AS memberships,
        (SELECT COUNT(*) FROM "Payments") AS payments,
        (SELECT COUNT(*) FROM "CheckIns") AS checkins
    `);

    console.log("SUCCESS: Connected to Neon!");

    console.log("Database records:", result.rows[0]);
  } catch (error) {
    console.error("Connection failed:", error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

testDatabase();
