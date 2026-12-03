
import express from "express";
import cors from "cors";
import helmet from "helmet";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import dotenv from "dotenv";
import crypto from "crypto";

import { pool, ready } from "./db-postgres.js";
import { auth, admin } from "./auth.js";

import {
  normalizeEmail,
  isValidPassword,
  isValidPlan,
  hashRegistrationCode,
  isMembershipValid,
  classifyMembershipAlert,
} from "./businessRules.js";

dotenv.config();

const app = express();

app.use(helmet());

const allowedOrigins = [
  "http://localhost:5173",
  process.env.CLIENT_ORIGIN,
].filter(Boolean);

app.use(cors({ origin: allowedOrigins }));
app.use(express.json());

const wrap = (f) => (q, s, n) =>
  Promise.resolve(f(q, s, n)).catch(n);

const token = (p) =>
  jwt.sign(
    {
      profileId: p.ProfileId,
      email: p.Email,
      role: p.Role,
    },
    process.env.JWT_SECRET,
    { expiresIn: "8h" }
  );

// HEALTH CHECK
app.get(
  "/api/health",
  wrap(async (q, s) => {
    await ready;
    await pool.query("SELECT 1");

    s.json({
      status: "ok",
      database: "connected",
    });
  })
);

// INITIAL ADMIN SETUP
app.post(
  "/api/setup/admin",
  wrap(async (q, s) => {
    const { email, password } = q.body;

    if (!normalizeEmail(email) || !isValidPassword(password)) {
      return s.status(400).json({
        message: "Email and password (10+ characters) required.",
      });
    }

    const c = await pool.query(
      'SELECT COUNT(*) AS total FROM "Profiles"'
    );

    if (Number(c.rows[0].total) > 0) {
      return s.status(403).json({
        message: "Setup is already closed.",
      });
    }

    const h = await bcrypt.hash(password, 12);

    const r = await pool.query(
      `INSERT INTO "Profiles"
        ("Email", "PasswordHash", "Role")
       VALUES ($1, $2, 'Admin')
       RETURNING "ProfileId", "Email", "Role"`,
      [normalizeEmail(email), h]
    );

    const p = r.rows[0];

    s.status(201).json({
      token: token(p),
      user: {
        id: p.ProfileId,
        email: p.Email,
        role: p.Role,
      },
    });
  })
);

// LOGIN
app.post(
  "/api/auth/login",
  wrap(async (q, s) => {
    const r = await pool.query(
      'SELECT * FROM "Profiles" WHERE "Email" = $1',
      [normalizeEmail(q.body.email)]
    );

    const p = r.rows[0];

    if (
      !p ||
      !(await bcrypt.compare(
        q.body.password || "",
        p.PasswordHash
      ))
    ) {
      return s.status(401).json({
        message: "Email or password incorrect.",
      });
    }

    s.json({
      token: token(p),
      user: {
        id: p.ProfileId,
        email: p.Email,
        role: p.Role,
      },
    });
  })
);


// MEMBER ACCOUNT REGISTRATION
app.post(
  "/api/auth/register-member",
  wrap(async (q, s) => {
    const { email, password, registrationCode } = q.body;

    const normalizedEmail = normalizeEmail(email);

    if (!normalizedEmail || !isValidPassword(password)) {
      return s.status(400).json({
        message: "Enter a valid email and password of at least 10 characters.",
      });
    }

    if (!registrationCode) {
      return s.status(400).json({
        message: "Registration code is required.",
      });
    }

    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      const memberResult = await client.query(
        `SELECT *
         FROM "Members"
         WHERE LOWER("Email") = $1
           AND "RegistrationCodeHash" = $2
           AND "RegistrationCodeExpiresAt" > NOW()
           AND "ProfileId" IS NULL
           AND "IsActive" = TRUE
         FOR UPDATE`,
        [
          normalizedEmail,
          hashRegistrationCode(registrationCode),
        ]
      );

      const member = memberResult.rows[0];

      if (!member) {
        await client.query("ROLLBACK");

        return s.status(400).json({
          message: "Invalid or expired registration code.",
        });
      }

      const passwordHash = await bcrypt.hash(password, 12);

      const profileResult = await client.query(
        `INSERT INTO "Profiles"
          ("Email", "PasswordHash", "Role")
         VALUES ($1, $2, 'Member')
         RETURNING "ProfileId", "Email", "Role"`,
        [normalizedEmail, passwordHash]
      );

      const profile = profileResult.rows[0];

      await client.query(
        `UPDATE "Members"
         SET "ProfileId" = $1,
             "RegistrationCodeHash" = NULL,
             "RegistrationCodeExpiresAt" = NULL
         WHERE "MemberId" = $2`,
        [profile.ProfileId, member.MemberId]
      );

      await client.query("COMMIT");

      s.status(201).json({
        message: "Account created successfully.",
        token: token(profile),
        user: {
          id: profile.ProfileId,
          email: profile.Email,
          role: profile.Role,
        },
      });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  })
);


// ADMIN DASHBOARD
app.get(
  "/api/dashboard",
  auth,
  admin,
  wrap(async (q, s) => {
    const [m, v, i, e, p] = await Promise.all([
      // Member totals
      pool.query(`
        SELECT
          COUNT(*)::int AS total,
          COUNT(*) FILTER (
            WHERE "IsActive" = TRUE
          )::int AS active
        FROM "Members"
      `),

      // Daily visits for the last 30 days
      pool.query(`
        SELECT
          "CheckInAt"::date AS day,
          COUNT(*)::int AS total
        FROM "CheckIns"
        WHERE "Result" = 'Allowed'
          AND "CheckInAt" >= NOW() - INTERVAL '29 days'
        GROUP BY "CheckInAt"::date
        ORDER BY day
      `),

      // Income for the last six months
      pool.query(`
        SELECT
          EXTRACT(YEAR FROM "PaymentDate")::int AS yr,
          EXTRACT(MONTH FROM "PaymentDate")::int AS mn,
          SUM("Amount") AS total
        FROM "Payments"
        WHERE "PaymentStatus" = 'Completed'
          AND "PaymentDate" >= NOW() - INTERVAL '5 months'
        GROUP BY
          EXTRACT(YEAR FROM "PaymentDate"),
          EXTRACT(MONTH FROM "PaymentDate")
        ORDER BY yr, mn
      `),

      // Expired memberships
      pool.query(`
        SELECT COUNT(*)::int AS total
        FROM "Members" m
        JOIN LATERAL (
          SELECT
            "Status",
            "ExpiryDate"
          FROM "Memberships" x
          WHERE x."MemberId" = m."MemberId"
          ORDER BY
            "ExpiryDate" DESC,
            "MembershipId" DESC
          LIMIT 1
        ) ms ON TRUE
        WHERE ms."Status" = 'Expired'
           OR ms."ExpiryDate" < CURRENT_DATE
      `),

      // Five most recent payments
      pool.query(`
        SELECT
          p."PaymentDate",
          p."Amount",
          p."PaymentMethod",
          p."PaymentStatus",
          m."FirstName",
          m."LastName",
          m."MemberNumber"
        FROM "Payments" p
        JOIN "Members" m
          ON m."MemberId" = p."MemberId"
        ORDER BY p."PaymentDate" DESC
        LIMIT 5
      `),
    ]);

    s.json({
      members: m.rows[0],
      visits: v.rows,
      income: i.rows,
      expired: e.rows[0].total,
      recentPayments: p.rows,
    });
  })
);

// GET MEMBERSHIP PLANS
app.get(
  "/api/plans",
  auth,
  wrap(async (q, s) => {
    const r = await pool.query(`
      SELECT *
      FROM "MembershipPlans"
      ORDER BY "DurationMonths"
    `);

    s.json(r.rows);
  })
);

// CREATE MEMBERSHIP PLAN
app.post(
  "/api/plans",
  auth,
  admin,
  wrap(async (q, s) => {
    const {
      name,
      durationMonths,
      price,
      description,
    } = q.body;

    if (!name || !isValidPlan(durationMonths, price)) {
      return s.status(400).json({
        message: "Check plan details.",
      });
    }

    const r = await pool.query(
      `INSERT INTO "MembershipPlans"
        ("PlanName", "DurationMonths", "Price", "Description")
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [
        name,
        Number(durationMonths),
        Number(price),
        description || null,
      ]
    );

    s.status(201).json(r.rows[0]);
  })
);


// GET AND SEARCH MEMBERS
app.get(
  "/api/members",
  auth,
  admin,
  wrap(async (q, s) => {
    const search = `%${q.query.q || ""}%`;

    const r = await pool.query(
      `SELECT
         m.*,
         p."PlanName",
         ms."ExpiryDate",
         ms."Status" AS "MembershipStatus",
         ms."MembershipId"
       FROM "Members" m
       LEFT JOIN LATERAL (
         SELECT *
         FROM "Memberships" z
         WHERE z."MemberId" = m."MemberId"
         ORDER BY
           z."ExpiryDate" DESC,
           z."MembershipId" DESC
         LIMIT 1
       ) ms ON TRUE
       LEFT JOIN "MembershipPlans" p
         ON p."PlanId" = ms."PlanId"
       WHERE
         m."MemberNumber" ILIKE $1
         OR m."FirstName" ILIKE $1
         OR m."LastName" ILIKE $1
         OR m."Email" ILIKE $1
       ORDER BY m."MemberId" DESC`,
      [search]
    );

    s.json(r.rows);
  })
);

// REGISTER A NEW MEMBER
app.post(
  "/api/members",
  auth,
  admin,
  wrap(async (q, s) => {
    const b = q.body;

    if (!b.firstName || !b.lastName || !b.email || !b.planId) {
      return s.status(400).json({
        message: "First name, last name, email and plan required.",
      });
    }

    const registrationCode = crypto
      .randomBytes(4)
      .toString("hex")
      .toUpperCase();

    const registrationCodeHash =
      hashRegistrationCode(registrationCode);

    const registrationCodeExpiresAt = new Date(
      Date.now() + 24 * 60 * 60 * 1000
    );

    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      // Check that the selected plan exists and is active
      const planResult = await client.query(
        `SELECT *
         FROM "MembershipPlans"
         WHERE "PlanId" = $1
           AND "IsActive" = TRUE`,
        [Number(b.planId)]
      );

      const plan = planResult.rows[0];

      if (!plan) {
        throw Error("Plan not found.");
      }

      // Generate a unique member number
      const memberNumber =
        "GYM" + Date.now().toString().slice(-8);

      // Insert member
      const memberResult = await client.query(
        `INSERT INTO "Members" (
           "MemberNumber",
           "FirstName",
           "LastName",
           "Email",
           "Phone",
           "RegistrationCodeHash",
           "RegistrationCodeExpiresAt"
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING
           "MemberId",
           "MemberNumber",
           "FirstName",
           "LastName",
           "Email"`,
        [
          memberNumber,
          b.firstName,
          b.lastName,
          normalizeEmail(b.email),
          b.phone || null,
          registrationCodeHash,
          registrationCodeExpiresAt,
        ]
      );

      const member = memberResult.rows[0];

      // Calculate membership dates
      const start = b.startDate
        ? new Date(b.startDate + "T00:00:00")
        : new Date();

      const end = new Date(start);

      end.setMonth(
        end.getMonth() + Number(plan.DurationMonths)
      );

      const startDate = start.toISOString().slice(0, 10);
      const expiryDate = end.toISOString().slice(0, 10);

      // Create the member's membership
      await client.query(
        `INSERT INTO "Memberships" (
           "MemberId",
           "PlanId",
           "StartDate",
           "ExpiryDate",
           "Status"
         )
         VALUES ($1, $2, $3, $4, 'Active')`,
        [
          member.MemberId,
          Number(b.planId),
          startDate,
          expiryDate,
        ]
      );

      await client.query("COMMIT");

      s.status(201).json({
        ...member,
        registrationCode,
        registrationCodeExpiresAt,
        message: "Member registered successfully.",
      });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  })
);


// RENEW A MEMBERSHIP AND RECORD PAYMENT
app.post(
  "/api/renewals",
  auth,
  admin,
  wrap(async (q, s) => {
    const b = q.body;
    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      // Check the selected plan
      const planResult = await client.query(
        `SELECT *
         FROM "MembershipPlans"
         WHERE "PlanId" = $1
           AND "IsActive" = TRUE`,
        [Number(b.planId)]
      );

      const plan = planResult.rows[0];

      if (!plan) {
        throw Error("Plan not found.");
      }

      // Find the member's latest active membership
      const latestResult = await client.query(
        `SELECT *
         FROM "Memberships"
         WHERE "MemberId" = $1
           AND "Status" = 'Active'
         ORDER BY "ExpiryDate" DESC
         LIMIT 1`,
        [Number(b.memberId)]
      );

      const latest = latestResult.rows[0];

      const now = new Date();

      const start =
        latest && new Date(latest.ExpiryDate) >= now
          ? new Date(latest.ExpiryDate)
          : now;

      const end = new Date(start);

      end.setMonth(
        end.getMonth() + Number(plan.DurationMonths)
      );

      const startDate = start.toISOString().slice(0, 10);
      const expiryDate = end.toISOString().slice(0, 10);

      // Create the renewed membership
      const membershipResult = await client.query(
        `INSERT INTO "Memberships" (
           "MemberId",
           "PlanId",
           "StartDate",
           "ExpiryDate",
           "Status"
         )
         VALUES ($1, $2, $3, $4, 'Active')
         RETURNING "MembershipId"`,
        [
          Number(b.memberId),
          Number(b.planId),
          startDate,
          expiryDate,
        ]
      );

      const membershipId =
        membershipResult.rows[0].MembershipId;

      // Record the payment
      await client.query(
        `INSERT INTO "Payments" (
           "MemberId",
           "MembershipId",
           "Amount",
           "PaymentMethod",
           "PaymentStatus"
         )
         VALUES ($1, $2, $3, $4, 'Completed')`,
        [
          Number(b.memberId),
          membershipId,
          plan.Price,
          b.paymentMethod || "Cash",
        ]
      );

      await client.query("COMMIT");

      s.json({
        expiryDate: end,
        amount: plan.Price,
      });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  })
);

// RECORD A GYM CHECK-IN
app.post(
  "/api/checkins",
  auth,
  admin,
  wrap(async (q, s) => {
    const r = await pool.query(
      `SELECT
         m."MemberId",
         ms."MembershipId",
         ms."ExpiryDate",
         ms."Status"
       FROM "Members" m
       LEFT JOIN LATERAL (
         SELECT *
         FROM "Memberships" x
         WHERE x."MemberId" = m."MemberId"
         ORDER BY
           x."ExpiryDate" DESC,
           x."MembershipId" DESC
         LIMIT 1
       ) ms ON TRUE
       WHERE m."MemberNumber" = $1
         AND m."IsActive" = TRUE
       LIMIT 1`,
      [q.body.memberNumber]
    );

    const m = r.rows[0];

    const allowed =
      !!m &&
      isMembershipValid(m.Status, m.ExpiryDate);

    if (m) {
      await pool.query(
        `INSERT INTO "CheckIns" (
           "MemberId",
           "MembershipId",
           "Result",
           "Message",
           "RecordedByProfileId"
         )
         VALUES ($1, $2, $3, $4, $5)`,
        [
          m.MemberId,
          m.MembershipId || null,
          allowed ? "Allowed" : "Blocked",
          allowed
            ? "Welcome"
            : "Membership expired or inactive",
          q.user.profileId,
        ]
      );
    }

    s.json({
      allowed,
      message: allowed
        ? "Access granted"
        : m
          ? "Membership expired or inactive"
          : "Member not found",
    });
  })
);


// MEMBERSHIP EXPIRY ALERTS
app.get(
  "/api/alerts",
  auth,
  admin,
  wrap(async (q, s) => {
    const r = await pool.query(`
      SELECT
        m."MemberNumber",
        m."FirstName",
        m."LastName",
        ms."ExpiryDate",
        CASE
          WHEN ms."ExpiryDate" < CURRENT_DATE
            THEN 'Expired'
          WHEN ms."Status" <> 'Active'
            THEN 'Inactive'
          ELSE 'Expiring soon'
        END AS "AlertType"
      FROM "Members" m
      JOIN LATERAL (
        SELECT *
        FROM "Memberships" x
        WHERE x."MemberId" = m."MemberId"
        ORDER BY
          x."ExpiryDate" DESC,
          x."MembershipId" DESC
        LIMIT 1
      ) ms ON TRUE
      WHERE
        ms."Status" <> 'Active'
        OR ms."ExpiryDate" < CURRENT_DATE
        OR ms."ExpiryDate" <= CURRENT_DATE + INTERVAL '7 days'
      ORDER BY ms."ExpiryDate"
    `);

    s.json(r.rows);
  })
);

// MEMBER PORTAL
app.get(
  "/api/portal",
  auth,
  wrap(async (q, s) => {
    // Find the member linked to the signed-in profile
    const r = await pool.query(
      `SELECT
         m.*,
         ms."ExpiryDate",
         ms."Status" AS "MembershipStatus",
         pl."PlanName"
       FROM "Members" m
       LEFT JOIN "Memberships" ms
         ON ms."MemberId" = m."MemberId"
       LEFT JOIN "MembershipPlans" pl
         ON pl."PlanId" = ms."PlanId"
       WHERE m."ProfileId" = $1
       ORDER BY ms."ExpiryDate" DESC NULLS LAST
       LIMIT 1`,
      [q.user.profileId]
    );

    if (!r.rows[0]) {
      return s.status(404).json({
        message: "No member profile linked to this login.",
      });
    }

    const member = r.rows[0];

    // Retrieve payment and visit history
    const [payments, visits] = await Promise.all([
      pool.query(
        `SELECT *
         FROM "Payments"
         WHERE "MemberId" = $1
         ORDER BY "PaymentDate" DESC`,
        [member.MemberId]
      ),

      pool.query(
        `SELECT *
         FROM "CheckIns"
         WHERE "MemberId" = $1
         ORDER BY "CheckInAt" DESC`,
        [member.MemberId]
      ),
    ]);

    s.json({
      member,
      payments: payments.rows,
      visits: visits.rows,
    });
  })
);



// ERROR HANDLER
app.use((e, q, s, n) => {
  console.error(e);

  s.status(500).json({
    message:
      e.code === "23505"
        ? "That record already exists."
        : e.message || "Server error",
  });
});

// START SERVER
await ready;

app.listen(process.env.PORT || 5000, () => {
  console.log(
    "PostgreSQL API on port " + (process.env.PORT || 5000)
  );
});
