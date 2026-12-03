
import dotenv from "dotenv";
import pg from "pg";

dotenv.config();

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
});

try {
  const result = await pool.query(
    "SELECT current_database() AS database, version() AS version"
  );

  console.log("SUCCESS: Connected to Neon!");
  console.log("Database:", result.rows[0].database);
  console.log("PostgreSQL:", result.rows[0].version);
} catch (error) {
  console.error("Connection failed:", error.message);
} finally {
  await pool.end();
}
