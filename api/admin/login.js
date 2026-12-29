
import bcrypt from "bcryptjs";
import { db } from "../_lib/db.js";
import {
  setAdminSession,
  requireAdminMethod,
  adminFail
} from "../_lib/admin-auth.js";

export default async function handler(req, res) {
  if (!requireAdminMethod(req, res, "POST")) return;

  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");

    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !password ||
      password.length > 128
    ) {
      return res.status(400).json({
        message: "Email atau password tidak valid."
      });
    }

    const sql = db();

    const rows = await sql`
      SELECT academic_user_id, password_hash, is_active, is_dummy
      FROM public.academic_users
      WHERE lower(email) = ${email}
      LIMIT 1
    `;

    const user = rows[0];

    if (
      !user ||
      !user.is_active ||
      user.is_dummy ||
      !user.password_hash ||
      !(await bcrypt.compare(password, user.password_hash))
    ) {
      return res.status(401).json({
        message: "Email atau password admin tidak sesuai."
      });
    }

    setAdminSession(res, user.academic_user_id);

    return res.status(200).json({ ok: true });

  } catch (error) {
    return adminFail(res, error);
  }
}
