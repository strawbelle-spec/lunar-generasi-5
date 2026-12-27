import { createHmac, timingSafeEqual } from "node:crypto";
const COOKIE = "lunar_session";
const SESSION_SECONDS = 7 * 24 * 60 * 60;
function secret() {
  if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) { const e = new Error("SESSION_SECRET belum dipasang atau terlalu pendek."); e.status = 503; throw e; }
  return process.env.SESSION_SECRET;
}
function sign(value) { return createHmac("sha256", secret()).update(value).digest("base64url"); }
export function setSession(res, studentId, rememberMe = false) {
  const now = Math.floor(Date.now() / 1000);
  const duration = rememberMe ? SESSION_SECONDS : 86400;
  const payload = Buffer.from(JSON.stringify({ sub: studentId, iat: now, exp: now + duration })).toString("base64url");
  res.setHeader("Set-Cookie", `${COOKIE}=${payload}.${sign(payload)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${duration}`);
}
export function clearSession(res) { res.setHeader("Set-Cookie", `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`); }
export function getSession(req) {
  const part = (req.headers.cookie || "").split(";").map(v => v.trim()).find(v => v.startsWith(COOKIE + "="));
  if (!part) return null;
  const value = part.slice(COOKIE.length + 1), dot = value.lastIndexOf(".");
  if (dot < 1) return null;
  const payload = value.slice(0, dot), signature = value.slice(dot + 1), expected = sign(payload);
  const a = Buffer.from(signature), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try { const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")); return data.sub && Number.isInteger(data.exp) && data.exp > Math.floor(Date.now()/1000) ? data : null; }
  catch { return null; }
}
export function requireMethod(req, res, method) {
  if (req.method !== method) { res.setHeader("Allow", method); res.status(405).json({ message: "Metode tidak diizinkan." }); return false; }
  return true;
}
export function fail(res, error) {
  const status = Number.isInteger(error?.status) ? error.status : 500;
  if (status >= 500) console.error("[LUNAR API]", error);
  res.status(status).json({ message: status >= 500 ? "Layanan sedang mengalami kendala." : error.message });
}
