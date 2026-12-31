import bcrypt from "bcryptjs";
import { db } from "../_lib/db.js";
import { requireAdmin, adminFail } from "../_lib/admin-auth.js";

const WRITE_ROLES = ["super_admin", "academic_admin"];

export default async function handler(req, res) {
  if (!["GET", "POST", "PATCH"].includes(req.method)) {
    res.setHeader("Allow", "GET, POST, PATCH");
    return res.status(405).json({ message: "Metode tidak diizinkan." });
  }

  try {
    const user = await requireAdmin(req, res);
    if (!user) return;
    const sql = db();

    if (req.method === "GET") {
      const [programs, students] = await Promise.all([
        sql`SELECT program_id, program_name, short_name
            FROM public.study_programs
            WHERE is_active = true ORDER BY program_name`,
        sql`SELECT s.student_id, s.nim, s.full_name, s.program_id,
                   p.program_name, s.cohort, s.academic_year, s.student_status,
                   COALESCE(sa.is_active, false) AS account_active,
                   (sa.student_id IS NOT NULL) AS has_account,
                   COALESCE(sa.must_change_password, false) AS must_change_password
            FROM public.students s
            LEFT JOIN public.study_programs p ON p.program_id = s.program_id
            LEFT JOIN public.student_accounts sa ON sa.student_id = s.student_id
            WHERE s.is_dummy = false
              AND (${user.role} <> 'program_head' OR s.program_id = ${user.program_id})
            ORDER BY s.full_name, s.nim LIMIT 5000`
      ]);
      return res.status(200).json({ students, programs });
    }

    if (!WRITE_ROLES.includes(user.role)) {
      return res.status(403).json({ message: "Role Anda hanya memiliki akses baca." });
    }

    const body = req.body || {};
    const nim = String(body.nim || "").trim();
    const fullName = String(body.fullName || "").trim();
    const programId = String(body.programId || "").trim();
    const cohort = String(body.cohort || "Generasi 5").trim();
    const academicYear = String(body.academicYear || "2026/2027").trim();
    const status = String(body.status || "Aktif").trim();
    const password = String(body.password || "");

    if (!/^\d{9}$/.test(nim))
      return res.status(400).json({ message: "NIM harus terdiri dari 9 angka." });
    if (!fullName || fullName.length > 150)
      return res.status(400).json({ message: "Nama wajib diisi (maksimal 150 karakter)." });
    if (!programId || !cohort || !academicYear ||
        !["Aktif", "Cuti", "Lulus", "Nonaktif"].includes(status))
      return res.status(400).json({ message: "Periksa program studi, angkatan, tahun akademik, dan status." });
    if (password && (password.length < 8 || password.length > 128))
      return res.status(400).json({ message: "Password akun mahasiswa minimal 8 karakter." });

    const program = await sql`
      SELECT program_id FROM public.study_programs
      WHERE program_id = ${programId} AND is_active = true LIMIT 1`;
    if (!program.length)
      return res.status(400).json({ message: "Program studi tidak ditemukan atau tidak aktif." });

    if (req.method === "POST") {
      const inserted = await sql`
        INSERT INTO public.students
          (nim, full_name, program_id, cohort, academic_year, student_status, is_dummy)
        VALUES
          (${nim}, ${fullName}, ${programId}, ${cohort}, ${academicYear}, ${status}, false)
        RETURNING student_id, nim, full_name, program_id, cohort, academic_year, student_status`;
      const student = inserted[0];

      if (password) {
        const hash = await bcrypt.hash(password, 12);
        await sql`
          INSERT INTO public.student_accounts
            (student_id, password_hash, must_change_password, is_active)
          VALUES (${student.student_id}::uuid, ${hash}, true, ${status === "Aktif"})`;
      }
      return res.status(201).json({ student, accountCreated: Boolean(password) });
    }

    const studentId = String(body.studentId || "");
    if (!/^[0-9a-f-]{36}$/i.test(studentId))
      return res.status(400).json({ message: "ID mahasiswa tidak valid." });

    const updated = await sql`
      UPDATE public.students
      SET nim = ${nim}, full_name = ${fullName}, program_id = ${programId},
          cohort = ${cohort}, academic_year = ${academicYear},
          student_status = ${status}, updated_at = now()
      WHERE student_id = ${studentId}::uuid AND is_dummy = false
        AND (${user.role} <> 'program_head' OR program_id = ${user.program_id})
      RETURNING student_id, nim, full_name, program_id, cohort, academic_year, student_status`;
    if (!updated.length)
      return res.status(404).json({ message: "Mahasiswa tidak ditemukan atau di luar kewenangan." });

    if (password) {
      const hash = await bcrypt.hash(password, 12);
      await sql`
        INSERT INTO public.student_accounts
          (student_id, password_hash, must_change_password, is_active)
        VALUES (${studentId}::uuid, ${hash}, true, ${status === "Aktif"})
        ON CONFLICT (student_id) DO UPDATE
        SET password_hash = EXCLUDED.password_hash,
            must_change_password = true, is_active = EXCLUDED.is_active`;
    } else {
      await sql`
        UPDATE public.student_accounts
        SET is_active = ${status === "Aktif"}
        WHERE student_id = ${studentId}::uuid`;
    }
    return res.status(200).json({ student: updated[0], accountPasswordChanged: Boolean(password) });
  } catch (error) {
    if (error?.code === "23505")
      return res.status(409).json({ message: "NIM tersebut sudah digunakan mahasiswa lain." });
    return adminFail(res, error);
  }
}
