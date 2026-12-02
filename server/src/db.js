import sql from "mssql/msnodesqlv8.js";
import dotenv from "dotenv";

dotenv.config();

const connectionString =
  "Driver={ODBC Driver 18 for SQL Server};" +
  "Server=RAYMOND_LAPTOP;" +
  "Database=GymMembershipManager;" +
  "Trusted_Connection=Yes;" +
  "Encrypt=Yes;" +
  "TrustServerCertificate=Yes;";

export const pool = new sql.ConnectionPool({
  connectionString,
  pool: {
    max: 10,
    min: 0,
    idleTimeoutMillis: 30000,
  },
});

export const ready = pool.connect();
export { sql };
