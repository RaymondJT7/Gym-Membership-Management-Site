const BASE = (
  import.meta.env.VITE_API_URL || "http://localhost:5000/api"
).replace(/\/$/, "");

export async function api(path, opts = {}) {
  const h = {
    "Content-Type": "application/json",
    ...(opts.headers || {}),
  };

  const t = localStorage.getItem("gymToken");

  if (t) {
    h.Authorization = "Bearer " + t;
  }

  const r = await fetch(BASE + path, {
    ...opts,
    headers: h,
  });

  const d = await r.json();

  if (!r.ok) {
    throw Error(d.message || "Request failed");
  }

  return d;
}