import React, { useEffect, useState } from "react";
import { Routes, Route, Link, Navigate, useNavigate } from "react-router-dom";
import { api } from "./api";
import {
  Dumbbell,
  LayoutDashboard,
  Users,
  Tags,
  CreditCard,
  ScanLine,
  AlertTriangle,
  LogOut,
} from "lucide-react";

function Login({ done }) {
  const [email, E] = useState("");
  const [password, P] = useState("");
  const [registrationCode, C] = useState("");
  const [error, S] = useState("");
  const [isRegistering, R] = useState(false);

  async function go(e) {
    e.preventDefault();
    S("");

    try {
      const endpoint = isRegistering
        ? "/auth/register-member"
        : "/auth/login";

      const body = isRegistering
        ? { email, password, registrationCode }
        : { email, password };

      const d = await api(endpoint, {
        method: "POST",
        body: JSON.stringify(body),
      });

      localStorage.setItem("gymToken", d.token);
      localStorage.setItem("gymUser", JSON.stringify(d.user));

      done(d.user);
    } catch (x) {
      S(x.message);
    }
  }

  function toggleMode() {
    R(!isRegistering);
    S("");
    P("");
    C("");
  }

  return (
    <div className="login">
      <div className="loginbox">
        <Dumbbell />

        <small>FITTRACK · GYM MANAGER</small>

        <h1>
          {isRegistering ? "Create your account" : "Welcome back"}
        </h1>

        <p>
          {isRegistering
            ? "Enter your registration details"
            : "Sign in to your account"}
        </p>

        <form onSubmit={go}>
          <label>
            Email
            <input
              type="email"
              required
              value={email}
              onChange={(e) => E(e.target.value)}
            />
          </label>

          {isRegistering && (
            <label>
              Registration Code
              <input
                type="text"
                required
                value={registrationCode}
                onChange={(e) =>
                  C(e.target.value.toUpperCase())
                }
                placeholder="Enter your registration code"
              />
            </label>
          )}

          <label>
            Password
            <input
              type="password"
              required
              minLength={isRegistering ? 10 : undefined}
              value={password}
              onChange={(e) => P(e.target.value)}
            />
          </label>

          {isRegistering && (
            <small>Password must contain at least 10 characters.</small>
          )}

          {error && <p className="error">{error}</p>}

          <button type="submit">
            {isRegistering ? "Create account" : "Sign in"}
          </button>
        </form>

        <p>
          {isRegistering
            ? "Already have an account?"
            : "New gym member?"}
          {" "}
          <button type="button" onClick={toggleMode}>
            {isRegistering ? "Sign in" : "Create member account"}
          </button>
        </p>

        {!isRegistering && (
          <small>
            First admin setup instructions are in README.md.
          </small>
        )}
      </div>
    </div>
  );
}
function App() {
  const [user, U] = useState(() =>
    JSON.parse(localStorage.getItem("gymUser") || "null"),
  );
  function out() {
    localStorage.clear();
    U(null);
  }
  if (!user || !localStorage.getItem("gymToken")) return <Login done={U} />;
  return (
    <div className="layout">
      <aside>
        <h2>
          <Dumbbell /> FIT<span>TRACK</span>
        </h2>
        <nav>
          {(user.role === "Admin"
            ? [
                ["/", "Overview", LayoutDashboard],
                ["/members", "Members", Users],
                ["/plans", "Plans", Tags],
                ["/payments", "Payments", CreditCard],
                ["/checkin", "Check-in", ScanLine],
                ["/alerts", "Alerts", AlertTriangle],
              ]
            : [["/", "My membership", LayoutDashboard]]
          ).map(([p, t, I]) => (
            <Link to={p} key={p}>
              <I size={17} />
              {t}
            </Link>
          ))}
        </nav>
        <button className="logout" onClick={out}>
          <LogOut size={16} /> Sign out
        </button>
      </aside>
      <main>
        <header>
          GYM MEMBERSHIP MANAGER <span>{user.role}</span>
        </header>
        <Routes>
          {user.role === "Admin" ? (
            <>
              <Route path="/" element={<Dashboard />} />
              <Route path="/members" element={<Members />} />
              <Route path="/plans" element={<Plans />} />
              <Route path="/payments" element={<Payments />} />
              <Route path="/checkin" element={<CheckIn />} />
              <Route path="/alerts" element={<Alerts />} />
            </>
          ) : (
            <Route path="/" element={<Portal />} />
          )}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}
function Title({ children, sub }) {
  return (
    <div className="title">
      <small>WORKSPACE</small>
      <h1>{children}</h1>
      <p>{sub}</p>
    </div>
  );
}

function Dashboard() {
  const [d, D] = useState(null),
    [e, E] = useState("");

  useEffect(() => {
    api("/dashboard")
      .then(D)
      .catch((x) => E(x.message));
  }, []);

  return (
    <>
      <Title sub="Your gym at a glance">Overview</Title>

      {e && <p className="error">{e}</p>}

      <div className="cards">
        {[
          ["Total members", d?.members?.total ?? "—"],
          ["Active members", d?.members?.active ?? "—"],
          [
            "Visits recorded",
            d?.visits?.reduce((a, x) => a + x.total, 0) ?? "—",
          ],
          ["Expired memberships", d?.expired ?? "—"],
        ].map((x) => (
          <article key={x[0]}>
            <small>{x[0]}</small>
            <h2>{x[1]}</h2>
          </article>
        ))}
      </div>

      <article>
        <h3>Recent daily visits</h3>
        {d?.visits?.length ? (
          d.visits.map((x) => (
            <p key={String(x.day)}>
              {new Date(x.day).toLocaleDateString()} — {x.total} visits
            </p>
          ))
        ) : (
          <p>{d ? "No visits recorded yet." : "Loading..."}</p>
        )}
      </article>

      <article>
        <h3>Monthly income</h3>
        {d?.income?.length ? (
          d.income.map((x) => (
            <p key={`${x.yr}-${x.mn}`}>
              {x.mn}/{x.yr} — R{Number(x.total).toFixed(2)}
            </p>
          ))
        ) : (
          <p>{d ? "No income recorded yet." : "Loading..."}</p>
        )}
      </article>

      <article>
        <h3>Recent payments</h3>
        {d?.recentPayments?.length ? (
          d.recentPayments.map((x, i) => (
            <p key={`${x.MemberNumber}-${x.PaymentDate}-${i}`}>
              <strong>
                {x.FirstName} {x.LastName}
              </strong>
              {" — "}R{Number(x.Amount).toFixed(2)}
              {" — "}
              {new Date(x.PaymentDate).toLocaleDateString()}
              {" — "}
              {x.PaymentMethod}
              {" — "}
              {x.PaymentStatus}
            </p>
          ))
        ) : (
          <p>{d ? "No payments recorded yet." : "Loading..."}</p>
        )}
      </article>
    </>
  );
}

function Members() {
  const [rows, R] = useState([]);
  const [plans, P] = useState([]);
  const [show, S] = useState(false);
  const [err, E] = useState("");
  const [created, C] = useState(null);

  const [v, V] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    planId: "",
    startDate: "",
  });

  async function load() {
    R(await api("/members"));
  }

  useEffect(() => {
    load().catch((x) => E(x.message));
    api("/plans").then(P).catch((x) => E(x.message));
  }, []);

  async function save(e) {
    e.preventDefault();
    E("");
    C(null);

    try {
      const x = await api("/members", {
        method: "POST",
        body: JSON.stringify(v),
      });

      C({
        memberNumber: x.MemberNumber,
        firstName: x.FirstName,
        lastName: x.LastName,
        email: x.Email,
        registrationCode: x.registrationCode,
        expiresAt: x.registrationCodeExpiresAt,
      });

      S(false);

      V({
        firstName: "",
        lastName: "",
        email: "",
        phone: "",
        planId: "",
        startDate: "",
      });

      await load();
    } catch (x) {
      E(x.message);
    }
  }

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(created.registrationCode);
      E("Registration code copied successfully.");
    } catch {
      E("Unable to copy automatically. Please select and copy the code.");
    }
  }

  return (
    <>
      <Title sub="Register and find members">Members</Title>

      <button
        onClick={() => {
          S(!show);
          C(null);
          E("");
        }}
      >
        + Register member
      </button>

      {err && <p>{err}</p>}

      {created && (
        <article>
          <h3>Member registered successfully!</h3>

          <p>
            <strong>Name:</strong> {created.firstName} {created.lastName}
          </p>

          <p>
            <strong>Email:</strong> {created.email}
          </p>

          <p>
            <strong>Member number:</strong> {created.memberNumber}
          </p>

          <hr />

          <h3>Member registration code</h3>

          <p>
            Give this code to the member so they can create their account.
            It can only be used once and expires after 24 hours.
          </p>

          <h2>{created.registrationCode}</h2>

          <button type="button" onClick={copyCode}>
            Copy registration code
          </button>

          <p>
            <strong>Expires:</strong>{" "}
            {created.expiresAt
              ? new Date(created.expiresAt).toLocaleString()
              : "24 hours after registration"}
          </p>

          <button type="button" onClick={() => C(null)}>
            Close
          </button>
        </article>
      )}

      {show && (
        <article>
          <form className="grid" onSubmit={save}>
            {[
              ["firstName", "First name"],
              ["lastName", "Last name"],
              ["email", "Email"],
              ["phone", "Phone"],
            ].map(([k, l]) => (
              <label key={k}>
                {l}
                <input
                  required={k !== "phone"}
                  type={k === "email" ? "email" : "text"}
                  value={v[k]}
                  onChange={(e) => V({ ...v, [k]: e.target.value })}
                />
              </label>
            ))}

            <label>
              Plan
              <select
                required
                value={v.planId}
                onChange={(e) => V({ ...v, planId: e.target.value })}
              >
                <option value="">Choose plan</option>
                {plans.map((p) => (
                  <option key={p.PlanId} value={p.PlanId}>
                    {p.PlanName} R{p.Price}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Start date
              <input
                type="date"
                value={v.startDate}
                onChange={(e) => V({ ...v, startDate: e.target.value })}
              />
            </label>

            <button type="submit">Save member</button>
          </form>
        </article>
      )}

      <article>
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Member number</th>
              <th>Plan</th>
              <th>Expiry</th>
              <th>Status</th>
            </tr>
          </thead>

          <tbody>
            {rows.map((m) => (
              <tr key={m.MemberId}>
                <td>
                  {m.FirstName} {m.LastName}
                  <small>{m.Email}</small>
                </td>

                <td>{m.MemberNumber}</td>
                <td>{m.PlanName || "—"}</td>

                <td>
                  {m.ExpiryDate
                    ? new Date(m.ExpiryDate).toLocaleDateString()
                    : "—"}
                </td>

                <td>{m.MembershipStatus || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </article>
    </>
  );
}
function Plans() {
  const [rows, R] = useState([]),
    [name, N] = useState(""),
    [duration, D] = useState(1),
    [price, P] = useState(""),
    [msg, M] = useState("");
  async function load() {
    R(await api("/plans"));
  }
  useEffect(() => {
    load();
  }, []);
  async function add(e) {
    e.preventDefault();
    try {
      await api("/plans", {
        method: "POST",
        body: JSON.stringify({ name, durationMonths: duration, price }),
      });
      N("");
      P("");
      M("Plan added");
      load();
    } catch (x) {
      M(x.message);
    }
  }
  return (
    <>
      <Title sub="Monthly, quarterly and annual options">
        Membership plans
      </Title>
      <article>
        <form className="grid" onSubmit={add}>
          <label>
            Plan name
            <input value={name} onChange={(e) => N(e.target.value)} required />
          </label>
          <label>
            Duration
            <select value={duration} onChange={(e) => D(+e.target.value)}>
              <option value="1">1 month</option>
              <option value="3">3 months</option>
              <option value="12">12 months</option>
            </select>
          </label>
          <label>
            Price
            <input
              type="number"
              min="0"
              step=".01"
              value={price}
              onChange={(e) => P(e.target.value)}
              required
            />
          </label>
          <button>Add plan</button>
        </form>
        {msg}
      </article>
      <div className="cards">
        {rows.map((p) => (
          <article>
            <h2>{p.PlanName}</h2>
            <p>{p.DurationMonths} months</p>
            <h2>R{Number(p.Price).toFixed(2)}</h2>
          </article>
        ))}
      </div>
    </>
  );
}
function Payments() {
  const [members, M] = useState([]),
    [plans, P] = useState([]),
    [memberId, I] = useState(""),
    [planId, J] = useState(""),
    [method, K] = useState("Cash"),
    [msg, S] = useState("");
  useEffect(() => {
    api("/members").then(M);
    api("/plans").then(P);
  }, []);
  async function submit(e) {
    e.preventDefault();
    try {
      const x = await api("/renewals", {
        method: "POST",
        body: JSON.stringify({ memberId, planId, paymentMethod: method }),
      });
      S("Renewal saved. Expiry " + new Date(x.expiryDate).toLocaleDateString());
    } catch (x) {
      S(x.message);
    }
  }
  return (
    <>
      <Title sub="Record a renewal and payment">Payments</Title>
      <article>
        <form className="grid" onSubmit={submit}>
          <label>
            Member
            <select
              value={memberId}
              onChange={(e) => I(e.target.value)}
              required
            >
              <option value="">Select member</option>
              {members.map((m) => (
                <option value={m.MemberId}>
                  {m.MemberNumber} — {m.FirstName} {m.LastName}
                </option>
              ))}
            </select>
          </label>
          <label>
            Plan
            <select value={planId} onChange={(e) => J(e.target.value)} required>
              <option value="">Select plan</option>
              {plans.map((p) => (
                <option value={p.PlanId}>
                  {p.PlanName} R{p.Price}
                </option>
              ))}
            </select>
          </label>
          <label>
            Payment method
            <select value={method} onChange={(e) => K(e.target.value)}>
              <option>Cash</option>
              <option>Card</option>
              <option>EFT</option>
              <option>Other</option>
            </select>
          </label>
          <button>Save renewal</button>
        </form>
        {msg}
      </article>
    </>
  );
}
function CheckIn() {
  const [n, N] = useState(""),
    [r, R] = useState(null);
  async function go(e) {
    e.preventDefault();
    try {
      R(
        await api("/checkins", {
          method: "POST",
          body: JSON.stringify({ memberNumber: n }),
        }),
      );
    } catch (x) {
      R({ message: x.message, allowed: false });
    }
  }
  return (
    <>
      <Title sub="Verify a member's access">Check-in</Title>
      <article>
        <form onSubmit={go}>
          <label>
            Member number
            <input
              value={n}
              onChange={(e) => N(e.target.value)}
              placeholder="GYM00001"
            />
          </label>
          <button>Check member</button>
        </form>
        {r && <p className={r.allowed ? "good" : "error"}>{r.message}</p>}
      </article>
    </>
  );
}
function Alerts() {
  const [r, R] = useState([]);
  useEffect(() => {
    api("/alerts").then(R);
  }, []);
  return (
    <>
      <Title sub="Expiring soon and expired memberships">
        Membership alerts
      </Title>
      <article>
        {r.map((x) => (
          <p>
            {x.MemberNumber} — {x.FirstName} {x.LastName} —{" "}
            {new Date(x.ExpiryDate).toLocaleDateString()} — {x.AlertType}
          </p>
        ))}
        {!r.length && "No current alerts."}
      </article>
    </>
  );
}
function Portal() {
  const [d, D] = useState(null),
    [e, E] = useState("");
  useEffect(() => {
    api("/portal")
      .then(D)
      .catch((x) => E(x.message));
  }, []);
  return (
    <>
      <Title sub="Your plan and account activity">My membership</Title>
      {e && <p>{e}</p>}
      {d && (
        <>
          <article>
            <h2>
              {d.member.FirstName} {d.member.LastName}
            </h2>
            <p>
              {d.member.MemberNumber} · {d.member.PlanName}
            </p>
            <p>
              Expiry:{" "}
              {d.member.ExpiryDate
                ? new Date(d.member.ExpiryDate).toLocaleDateString()
                : "—"}
            </p>
          </article>
          <article>
            <h3>Payment history</h3>
            {d.payments.map((p) => (
              <p>
                R{p.Amount} · {p.PaymentMethod} · {p.PaymentStatus}
              </p>
            ))}
          </article>
          <article>
            <h3>Visit history</h3>
            {d.visits.map((v) => (
              <p>
                {new Date(v.CheckInAt).toLocaleString()} · {v.Result}
              </p>
            ))}
          </article>
        </>
      )}
    </>
  );
}
export default App;
