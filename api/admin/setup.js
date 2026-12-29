
import bcrypt from "bcryptjs";
import { db } from "../_lib/db.js";
import {
  requireAdminMethod,
  adminFail
} from "../_lib/admin-auth.js";

export default async function handler(req, res) {
  if (!requireAdminMethod(req, res, "POST")) return;

  try {
    const key = String(
      req.headers["x-lunar-setup-key"] || ""
    );

    const expected = process.env.LUNAR_ADMIN_SETUP_KEY;

    if (!expected || expected.length < 32 || key !== expected) {
      return res.status(403).json({
        message: "Kunci setup tidak valid atau belum dikonfigurasi."
      });
    }

    const email = String(req.body?.email || "")
      .trim()
      .toLowerCase();

    const fullName = String(req.body?.fullName || "").trim();
    const password = String(req.body?.password || "");

    if (email !== "callarysabelle@gmail.com") {
      return res.status(400).json({
        message: "Email admin tidak sesuai."
      });
    }

    if (
      !fullName ||
      fullName.length > 120 ||
      password.length < 12 ||
      password.length > 128
    ) {
      return res.status(400).json({
        message: "Nama wajib diisi dan password minimal 12 karakter."
      });
    }

    const sql = db();

    const existing = await sql`
      SELECT academic_user_id
      FROM public.academic_users
      WHERE role = 'super_admin'
        AND is_dummy = false
      LIMIT 1
    `;

    if (existing.length > 0) {
      return res.status(409).json({
        message: "Super admin pertama sudah dibuat."
      });
    }

    const hash = await bcrypt.hash(password, 12);

    const byEmail = await sql`
      SELECT academic_user_id, is_dummy
      FROM public.academic_users
      WHERE lower(email) = ${email}
      LIMIT 1
    `;

    if (byEmail.length && !byEmail[0].is_dummy) {
      return res.status(409).json({
        message: "Email sudah terdaftar sebagai akun aktif."
      });
    }

    if (byEmail.length) {
      await sql`
        UPDATE public.academic_users
        SET
          full_name = ${fullName},
          role = 'super_admin',
          program_id = NULL,
          password_hash = ${hash},
          is_dummy = false,
          is_active = true
        WHERE academic_user_id =
          ${byEmail[0].academic_user_id}::uuid
      `;
    } else {
      await sql`
        INSERT INTO public.academic_users (
          full_name,
          email,
          role,
          program_id,
          password_hash,
          is_dummy,
          is_active
        )
        VALUES (
          ${fullName},
          ${email},
          'super_admin',
          NULL,
          ${hash},
          false,
          true
        )
      `;
    }

    return res.status(201).json({
      ok: true,
      message: "Akun super admin berhasil dibuat."
    });

  } catch (error) {
    return adminFail(res, error);
  }
}
