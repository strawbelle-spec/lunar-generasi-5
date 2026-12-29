
import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "./db.js";

const COOKIE = "lunar_admin_session";
const TTL = 8 * 60 * 60;

function secret() {
  const value = process.env.ADMIN_SESSION_SECRET;
  if (!value || value.length < 32) {
    const e = new Error("ADMIN_SESSION_SECRET belum dipasang atau terlalu pendek.");
    e.status = 503;
    throw e;
  }
  return value;
}

function sign(value) {
  return createHmac("sha256", secret())
    .update("lunar-admin-v1:" + value)
    .digest("base64url");
}

export function setAdminSession(res, userId) {
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(
    JSON.stringify({ sub: userId, iat: now, exp: now + TTL })
  ).toString("base64url");

  res.setHeader(
    "Set-Cookie",
    `${COOKIE}=${payload}.${sign(payload)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${TTL}`
  );
}

export function clearAdminSession(res) {
  res.setHeader(
    "Set-Cookie",
    `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`
  );
}

export function getAdminSession(req) {
  const part = (req.headers.cookie || "")
    .split(";")
    .map(v => v.trim())
    .find(v => v.startsWith(COOKIE + "="));

  if (!part) return null;

  const value = part.slice(COOKIE.length + 1);
  const dot = value.lastIndexOf(".");
  if (dot < 1) return null;

  const payload = value.slice(0, dot);
  const signature = value.slice(dot + 1);
  const expected = sign(payload);

  const a = Buffer.from(signature);
  const b = Buffer.from(expected);

  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  try {
    const data = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    );

    return data.sub &&
      Number.isInteger(data.exp) &&
      data.exp > Math.floor(Date.now() / 1000)
      ? data
      : null;
  } catch {
    return null;
  }
}

export async function requireAdmin(
  req,
  res,
  allowedRoles = [
    "super_admin",
    "academic_admin",
    "academic_operator",
    "program_head"
  ]
) {
  const session = getAdminSession(req);

  if (!session) {
    res.status(401).json({
      code: "ADMIN_SESSION_EXPIRED",
      message: "Sesi admin berakhir. Silakan login kembali."
    });
    return null;
  }

  const sql = db();

  const rows = await sql`
    SELECT academic_user_id, full_name, email, role, program_id
    FROM public.academic_users
    WHERE academic_user_id = ${session.sub}::uuid
      AND is_active = true
      AND is_dummy = false
    LIMIT 1
  `;

  const user = rows[0];

  if (!user || !allowedRoles.includes(user.role)) {
    res.status(403).json({
      message: "Akses admin tidak diizinkan."
    });
    return null;
  }

  return user;
}

export function requireAdminMethod(req, res, method) {
  if (req.method !== method) {
    res.setHeader("Allow", method);
    res.status(405).json({
      message: "Metode tidak diizinkan."
    });
    return false;
  }

  return true;
}

export function adminFail(res, error) {
  const status = Number.isInteger(error?.status)
    ? error.status
    : 500;

  if (status >= 500) {
    console.error("[LUNAR ADMIN API]", error);
  }

  res.status(status).json({
    message: status >= 500
      ? "Layanan admin sedang mengalami kendala."
      : error.message
  });
}
