import express from "express";
import cors from "cors";
import helmet from "helmet";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import dotenv from "dotenv";
import crypto from "crypto";
import { pool, ready, sql } from "./db.js";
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

app.use(
  cors({
    origin: allowedOrigins,
  })
);
app.use(express.json());
const wrap = (f) => (q, s, n) => Promise.resolve(f(q, s, n)).catch(n);
const token = (p) =>
  jwt.sign(
    { profileId: p.ProfileId, email: p.Email, role: p.Role },
    process.env.JWT_SECRET,
    { expiresIn: "8h" },
  );
app.get(
  "/api/health",
  wrap(async (q, s) => {
    await ready;
    await pool.request().query("SELECT 1");
    s.json({ status: "ok", database: "connected" });
  }),
);
app.post(
  "/api/setup/admin",
  wrap(async (q, s) => {
    const { email, password } = q.body;
    if (!normalizeEmail(email) || !isValidPassword(password))
      return s
        .status(400)
        .json({ message: "Email and password (10+ characters) required." });
    const c = await pool.request().query("SELECT COUNT(*) total FROM Profiles");
    if (c.recordset[0].total)
      return s.status(403).json({ message: "Setup is already closed." });
    const h = await bcrypt.hash(password, 12);
    const r = await pool
      .request()
      .input("e", sql.NVarChar(255), normalizeEmail(email))
      .input("h", sql.NVarChar(255), h)
      .query(
        "INSERT Profiles(Email,PasswordHash,Role) OUTPUT INSERTED.ProfileId,INSERTED.Email,INSERTED.Role VALUES(@e,@h,'Admin')",
      );
    const p = r.recordset[0];
    s.status(201).json({
      token: token(p),
      user: { id: p.ProfileId, email: p.Email, role: p.Role },
    });
  }),
);
app.post(
  "/api/auth/login",
  wrap(async (q, s) => {
    const r = await pool
      .request()
      .input("e", sql.NVarChar(255), normalizeEmail(q.body.email))
      .query("SELECT * FROM Profiles WHERE Email=@e");
    const p = r.recordset[0];
    if (!p || !(await bcrypt.compare(q.body.password || "", p.PasswordHash)))
      return s.status(401).json({ message: "Email or password incorrect." });
    s.json({
      token: token(p),
      user: { id: p.ProfileId, email: p.Email, role: p.Role },
    });
  }),
);
app.post(
  "/api/auth/register-member",
  wrap(async (q, s) => {
    const email = normalizeEmail(q.body.email);
    const password = String(q.body.password || "");
    const code = String(q.body.registrationCode || "")
      .trim()
      .toUpperCase();

    if (!email || !password || !code) {
      return s.status(400).json({
        message: "Email, password and registration code are required.",
      });
    }

    if (!isValidPassword(password)) {
      return s.status(400).json({
        message: "Password must contain at least 10 characters.",
      });
    }

    const codeHash = hashRegistrationCode(code);

    const tx = new sql.Transaction(pool);
    await tx.begin();

    try {
      const memberResult = await new sql.Request(tx)
        .input("email", sql.NVarChar(255), email)
        .input("code", sql.VarChar(64), codeHash)
        .query(`
          SELECT TOP 1 *
          FROM Members WITH (UPDLOCK, HOLDLOCK)
          WHERE LOWER(Email) = @email
            AND RegistrationCodeHash = @code
            AND RegistrationCodeExpiresAt > SYSDATETIME()
            AND ProfileId IS NULL
            AND IsActive = 1
        `);

      const member = memberResult.recordset[0];

      if (!member) {
        await tx.rollback();

        return s.status(400).json({
          message: "Invalid, expired or already used registration code.",
        });
      }

      const existing = await new sql.Request(tx)
        .input("email", sql.NVarChar(255), email)
        .query("SELECT ProfileId FROM Profiles WHERE Email = @email");

      if (existing.recordset.length) {
        await tx.rollback();

        return s.status(409).json({
          message: "An account with this email already exists.",
        });
      }

      const passwordHash = await bcrypt.hash(password, 12);

      const profileResult = await new sql.Request(tx)
        .input("email", sql.NVarChar(255), email)
        .input("hash", sql.NVarChar(255), passwordHash)
        .query(`
          INSERT INTO Profiles (Email, PasswordHash, Role)
          OUTPUT INSERTED.ProfileId, INSERTED.Email, INSERTED.Role
          VALUES (@email, @hash, 'Member')
        `);

      const profile = profileResult.recordset[0];

      await new sql.Request(tx)
        .input("profileId", sql.Int, profile.ProfileId)
        .input("memberId", sql.Int, member.MemberId)
        .query(`
          UPDATE Members
          SET ProfileId = @profileId,
              RegistrationCodeHash = NULL,
              RegistrationCodeExpiresAt = NULL
          WHERE MemberId = @memberId
        `);

      await tx.commit();

      s.status(201).json({
        token: token(profile),
        user: {
          id: profile.ProfileId,
          email: profile.Email,
          role: profile.Role,
        },
        message: "Member account created successfully.",
      });
    } catch (error) {
      if (tx._aborted !== true) {
        await tx.rollback();
      }

      throw error;
    }
  })
);

app.get(
  "/api/dashboard",
  auth,
  admin,
  wrap(async (q, s) => {
    const [m, v, i, e, p] = await Promise.all([
      pool
        .request()
        .query(`
          SELECT
            COUNT(*) total,
            SUM(CASE WHEN IsActive = 1 THEN 1 ELSE 0 END) active
          FROM Members
        `),

      pool
        .request()
        .query(`
          SELECT
            CAST(CheckInAt AS DATE) day,
            COUNT(*) total
          FROM CheckIns
          WHERE Result = 'Allowed'
            AND CheckInAt >= DATEADD(DAY, -29, GETDATE())
          GROUP BY CAST(CheckInAt AS DATE)
          ORDER BY day
        `),

      pool
        .request()
        .query(`
          SELECT
            YEAR(PaymentDate) yr,
            MONTH(PaymentDate) mn,
            SUM(Amount) total
          FROM Payments
          WHERE PaymentStatus = 'Completed'
            AND PaymentDate >= DATEADD(MONTH, -5, GETDATE())
          GROUP BY YEAR(PaymentDate), MONTH(PaymentDate)
          ORDER BY yr, mn
        `),

      pool
        .request()
        .query(`
          SELECT COUNT(*) AS total
          FROM Members m
          CROSS APPLY (
            SELECT TOP 1
              Status,
              ExpiryDate
            FROM Memberships x
            WHERE x.MemberId = m.MemberId
            ORDER BY ExpiryDate DESC, MembershipId DESC
          ) ms
          WHERE ms.Status = 'Expired'
             OR ms.ExpiryDate < CAST(GETDATE() AS DATE)
        `),

      pool
        .request()
        .query(`
          SELECT TOP 5
            p.PaymentDate,
            p.Amount,
            p.PaymentMethod,
            p.PaymentStatus,
            m.FirstName,
            m.LastName,
            m.MemberNumber
          FROM Payments p
          JOIN Members m ON m.MemberId = p.MemberId
          ORDER BY p.PaymentDate DESC
        `),
    ]);

    s.json({
      members: m.recordset[0],
      visits: v.recordset,
      income: i.recordset,
      expired: e.recordset[0].total,
      recentPayments: p.recordset,
    });
  }),
);

app.get(
  "/api/plans",
  auth,
  wrap(async (q, s) => {
    const r = await pool
      .request()
      .query("SELECT * FROM MembershipPlans ORDER BY DurationMonths");
    s.json(r.recordset);
  }),
);
app.post(
  "/api/plans",
  auth,
  admin,
  wrap(async (q, s) => {
    const { name, durationMonths, price, description } = q.body;
    if (!name || !isValidPlan(durationMonths, price))
      return s.status(400).json({ message: "Check plan details." });
    const r = await pool
      .request()
      .input("n", sql.NVarChar(50), name)
      .input("d", sql.Int, +durationMonths)
      .input("p", sql.Decimal(10, 2), +price)
      .input("x", sql.NVarChar(255), description || null)
      .query(
        "INSERT MembershipPlans(PlanName,DurationMonths,Price,Description) OUTPUT INSERTED.* VALUES(@n,@d,@p,@x)",
      );
    s.status(201).json(r.recordset[0]);
  }),
);
app.get(
  "/api/members",
  auth,
  admin,
  wrap(async (q, s) => {
    const r = await pool
      .request()
      .input("q", sql.NVarChar(150), `%${q.query.q || ""}%`)
      .query(
        "SELECT m.*,p.PlanName,ms.ExpiryDate,ms.Status MembershipStatus,ms.MembershipId FROM Members m OUTER APPLY(SELECT TOP 1 * FROM Memberships z WHERE z.MemberId=m.MemberId ORDER BY ExpiryDate DESC) ms LEFT JOIN MembershipPlans p ON p.PlanId=ms.PlanId WHERE m.MemberNumber LIKE @q OR m.FirstName LIKE @q OR m.LastName LIKE @q OR m.Email LIKE @q ORDER BY m.MemberId DESC",
      );
    s.json(r.recordset);
  }),
);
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

    const tx = new sql.Transaction(pool);
    await tx.begin();

    try {
      const p = await new sql.Request(tx)
        .input("id", sql.Int, +b.planId)
        .query(
          "SELECT * FROM MembershipPlans WHERE PlanId=@id AND IsActive=1"
        );

      if (!p.recordset[0]) {
        throw Error("Plan not found.");
      }

      const m = await new sql.Request(tx)
        .input(
          "n",
          sql.NVarChar(20),
          "GYM" + Date.now().toString().slice(-8)
        )
        .input("f", sql.NVarChar(50), b.firstName)
        .input("l", sql.NVarChar(50), b.lastName)
        .input("e", sql.NVarChar(150), b.email.trim().toLowerCase())
        .input("ph", sql.NVarChar(20), b.phone || null)
        .input("code", sql.VarChar(64), registrationCodeHash)
        .input("expires", sql.DateTime2, registrationCodeExpiresAt)
        .query(`
          INSERT INTO Members (
            MemberNumber,
            FirstName,
            LastName,
            Email,
            Phone,
            RegistrationCodeHash,
            RegistrationCodeExpiresAt
          )
          OUTPUT
            INSERTED.MemberId,
            INSERTED.MemberNumber,
            INSERTED.FirstName,
            INSERTED.LastName,
            INSERTED.Email
          VALUES (
            @n,
            @f,
            @l,
            @e,
            @ph,
            @code,
            @expires
          )
        `);

      const start = b.startDate
        ? new Date(b.startDate + "T00:00:00")
        : new Date();

      const end = new Date(start);
      end.setMonth(end.getMonth() + p.recordset[0].DurationMonths);

      await new sql.Request(tx)
        .input("m", sql.Int, m.recordset[0].MemberId)
        .input("p", sql.Int, +b.planId)
        .input("a", sql.Date, start)
        .input("z", sql.Date, end)
        .query(`
          INSERT INTO Memberships (
            MemberId,
            PlanId,
            StartDate,
            ExpiryDate,
            Status
          )
          VALUES (@m, @p, @a, @z, 'Active')
        `);

      await tx.commit();

      s.status(201).json({
        ...m.recordset[0],
        registrationCode,
        registrationCodeExpiresAt,
        message: "Member registered successfully.",
      });
    } catch (e) {
      await tx.rollback();
      throw e;
    }
  })
);
app.post(
  "/api/renewals",
  auth,
  admin,
  wrap(async (q, s) => {
    const b = q.body;
    const tx = new sql.Transaction(pool);
    await tx.begin();
    try {
      const p = await new sql.Request(tx)
        .input("p", sql.Int, +b.planId)
        .query("SELECT * FROM MembershipPlans WHERE PlanId=@p AND IsActive=1");
      if (!p.recordset[0]) throw Error("Plan not found.");
      const latest = await new sql.Request(tx)
        .input("m", sql.Int, +b.memberId)
        .query(
          "SELECT TOP 1 * FROM Memberships WHERE MemberId=@m AND Status='Active' ORDER BY ExpiryDate DESC",
        );
      const now = new Date(),
        start =
          latest.recordset[0] && new Date(latest.recordset[0].ExpiryDate) >= now
            ? new Date(latest.recordset[0].ExpiryDate)
            : now,
        end = new Date(start);
      end.setMonth(end.getMonth() + p.recordset[0].DurationMonths);
      const r = await new sql.Request(tx)
        .input("m", sql.Int, +b.memberId)
        .input("p", sql.Int, +b.planId)
        .input("a", sql.Date, start)
        .input("z", sql.Date, end)
        .query(
          "INSERT Memberships(MemberId,PlanId,StartDate,ExpiryDate,Status) OUTPUT INSERTED.MembershipId VALUES(@m,@p,@a,@z,'Active')",
        );
      await new sql.Request(tx)
        .input("m", sql.Int, +b.memberId)
        .input("id", sql.Int, r.recordset[0].MembershipId)
        .input("a", sql.Decimal(10, 2), p.recordset[0].Price)
        .input("method", sql.NVarChar(20), b.paymentMethod || "Cash")
        .query(
          "INSERT Payments(MemberId,MembershipId,Amount,PaymentMethod,PaymentStatus) VALUES(@m,@id,@a,@method,'Completed')",
        );
      await tx.commit();
      s.json({ expiryDate: end, amount: p.recordset[0].Price });
    } catch (e) {
      await tx.rollback();
      throw e;
    }
  }),
);
app.post(
  "/api/checkins",
  auth,
  admin,
  wrap(async (q, s) => {
    const r = await pool
      .request()
      .input("n", sql.NVarChar(20), q.body.memberNumber)
      .query(
        "SELECT TOP 1 m.MemberId,ms.MembershipId,ms.ExpiryDate,ms.Status FROM Members m OUTER APPLY(SELECT TOP 1 * FROM Memberships x WHERE x.MemberId=m.MemberId ORDER BY ExpiryDate DESC) ms WHERE m.MemberNumber=@n AND m.IsActive=1",
      );
    const m = r.recordset[0];
    const ok =
      !!m &&
      isMembershipValid(m.Status, m.ExpiryDate);
    if (m)
      await pool
        .request()
        .input("m", sql.Int, m.MemberId)
        .input("id", sql.Int, m.MembershipId || null)
        .input("r", sql.NVarChar(20), ok ? "Allowed" : "Blocked")
        .input(
          "msg",
          sql.NVarChar(255),
          ok ? "Welcome" : "Membership expired or inactive",
        )
        .input("p", sql.Int, q.user.profileId)
        .query(
          "INSERT CheckIns(MemberId,MembershipId,Result,Message,RecordedByProfileId) VALUES(@m,@id,@r,@msg,@p)",
        );
    s.json({
      allowed: ok,
      message: ok
        ? "Access granted"
        : m
          ? "Membership expired or inactive"
          : "Member not found",
    });
  }),
);

app.get(
  "/api/alerts",
  auth,
  admin,
  wrap(async (q, s) => {
    const r = await pool.request().query(`
      SELECT
        m.MemberNumber,
        m.FirstName,
        m.LastName,
        ms.ExpiryDate,
        CASE
          WHEN ms.ExpiryDate < CAST(GETDATE() AS DATE)
            THEN 'Expired'
          WHEN ms.Status <> 'Active'
            THEN 'Inactive'
          ELSE 'Expiring soon'
        END AS AlertType
      FROM Members m
      CROSS APPLY (
        SELECT TOP 1 *
        FROM Memberships x
        WHERE x.MemberId = m.MemberId
        ORDER BY x.ExpiryDate DESC, x.MembershipId DESC
      ) ms
      WHERE
        ms.Status <> 'Active'
        OR ms.ExpiryDate < CAST(GETDATE() AS DATE)
        OR ms.ExpiryDate <= DATEADD(
          DAY, 7, CAST(GETDATE() AS DATE)
        )
      ORDER BY ms.ExpiryDate;
    `);

    s.json(r.recordset);
  }),
);

app.get(
  "/api/portal",
  auth,
  wrap(async (q, s) => {
    const r = await pool
      .request()
      .input("p", sql.Int, q.user.profileId)
      .query(
        "SELECT TOP 1 m.*,ms.ExpiryDate,ms.Status MembershipStatus,pl.PlanName FROM Members m LEFT JOIN Memberships ms ON ms.MemberId=m.MemberId LEFT JOIN MembershipPlans pl ON pl.PlanId=ms.PlanId WHERE m.ProfileId=@p ORDER BY ms.ExpiryDate DESC",
      );
    if (!r.recordset[0])
      return s
        .status(404)
        .json({ message: "No member profile linked to this login." });
    const m = r.recordset[0];
    const [pay, vis] = await Promise.all([
      pool
        .request()
        .input("m", sql.Int, m.MemberId)
        .query(
          "SELECT * FROM Payments WHERE MemberId=@m ORDER BY PaymentDate DESC",
        ),
      pool
        .request()
        .input("m", sql.Int, m.MemberId)
        .query(
          "SELECT * FROM CheckIns WHERE MemberId=@m ORDER BY CheckInAt DESC",
        ),
    ]);
    s.json({ member: m, payments: pay.recordset, visits: vis.recordset });
  }),
);
app.use((e, q, s, n) => {
  console.error(e);
  s.status(500).json({
    message:
      e.number === 2627
        ? "That record already exists."
        : e.message || "Server error",
  });
});
await ready;
app.listen(process.env.PORT || 5000, () =>
  console.log("API on port " + (process.env.PORT || 5000)),
);
