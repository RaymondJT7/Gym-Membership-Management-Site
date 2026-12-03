
import dotenv from "dotenv";
import pg from "pg";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { parse } from "csv-parse/sync";

dotenv.config();

const { Pool } = pg;
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

const folder = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "migration-data"
);

const tables = [
  {
    name: "Profiles",
    file: "Profiles.csv",
    id: "ProfileId",
    columns: [
      "ProfileId", "Email", "PasswordHash",
      "Role", "CreatedAt"
    ],
  },
  {
    name: "MembershipPlans",
    file: "MembershipPlans.csv",
    id: "PlanId",
    columns: [
      "PlanId", "PlanName", "DurationMonths",
      "Price", "Description", "IsActive", "CreatedAt"
    ],
  },
  {
    name: "Members",
    file: "Members.csv",
    id: "MemberId",
    columns: [
      "MemberId", "ProfileId", "MemberNumber",
      "FirstName", "LastName", "Email", "Phone",
      "DateOfBirth", "EmergencyContactName",
      "EmergencyContactPhone", "IsActive", "CreatedAt",
      "RegistrationCodeHash", "RegistrationCodeExpiresAt"
    ],
  },
  {
    name: "Memberships",
    file: "Memberships.csv",
    id: "MembershipId",
    columns: [
      "MembershipId", "MemberId", "PlanId",
      "StartDate", "ExpiryDate", "Status", "CreatedAt"
    ],
  },
  {
    name: "Payments",
    file: "Payments.csv",
    id: "PaymentId",
    columns: [
      "PaymentId", "MemberId", "MembershipId",
      "Amount", "PaymentDate", "PaymentMethod",
      "PaymentStatus", "Reference"
    ],
  },
  {
    name: "CheckIns",
    file: "CheckIns.csv",
    id: "CheckInId",
    columns: [
      "CheckInId", "MemberId", "MembershipId",
      "CheckInAt", "Result", "Message",
      "RecordedByProfileId"
    ],
  },
];

function readCsv(file, columns) {
  const content = fs.readFileSync(
    path.join(folder, file),
    "utf8"
  );

  return parse(content, {
    columns: true,
    skip_empty_lines: true,
    bom: true,
    trim: true,
  }).map((row) => {
    const result = {};

    for (const column of columns) {
      let value = row[column];

      if (
        value === undefined ||
        value === "" ||
        String(value).trim().toUpperCase() === "NULL"
      ) {
        value = null;
      }

      if (
        value !== null &&
        ["IsActive"].includes(column)
      ) {
        value = ["1", "true"].includes(
          String(value).toLowerCase()
        );
      }

      result[column] = value;
    }

    return result;
  });
}

async function importData() {
  const client = await pool.connect();

  try {
    // Check that the Neon tables are empty.
    for (const table of tables) {
      const result = await client.query(
        `SELECT COUNT(*) FROM "${table.name}"`
      );

      if (Number(result.rows[0].count) > 0) {
        throw new Error(
          `${table.name} already contains records. Import stopped to prevent duplicates.`
        );
      }
    }

    // Read all CSV files before starting the import.
    const data = tables.map((table) => ({
      ...table,
      rows: readCsv(table.file, table.columns),
    }));

    await client.query("BEGIN");

    for (const table of data) {
      for (const row of table.rows) {
        const columns = table.columns
          .map((column) => `"${column}"`)
          .join(", ");

        const placeholders = table.columns
          .map((_, index) => `$${index + 1}`)
          .join(", ");

        const values = table.columns.map(
          (column) => row[column]
        );

        await client.query(
          `INSERT INTO "${table.name}" (${columns})
           VALUES (${placeholders})`,
          values
        );
      }

      console.log(
        `${table.name}: imported ${table.rows.length} records`
      );
    }

    // Update identity sequences so future records
    // receive IDs after the imported records.
    for (const table of data) {
      await client.query(
        `SELECT setval(
          pg_get_serial_sequence($1, $2),
          COALESCE(MAX("${table.id}"), 1),
          COUNT(*) > 0
        )
        FROM "${table.name}"`,
        [`"${table.name}"`, table.id]
      );
    }

    await client.query("COMMIT");

    console.log("\nSUCCESS: All records imported into Neon!");
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("\nIMPORT FAILED:", error.message);
  } finally {
    client.release();
    await pool.end();
  }
}

importData();
