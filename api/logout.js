import { clearSession, requireMethod } from "./_lib/auth.js";
export default function handler(req, res) {
  if (!requireMethod(req, res, "POST")) return;
  clearSession(res);
  return res.status(200).json({ ok: true });
}
