import bcrypt from "bcryptjs";
import { db } from "./_lib/db.js";
import { setSession, requireMethod, fail } from "./_lib/auth.js";
export default async function handler(req, res) {
  if (!requireMethod(req, res, "POST")) return;
  try {
    const nim = String(req.body?.nim || "").trim(), password = String(req.body?.password || ""), rememberMe = req.body?.rememberMe === true;
    if (!/^\d{9}$/.test(nim) || !password || password.length > 128) return res.status(400).json({ message: "NIM atau password tidak valid." });
    const sql = db();
    const rows = await sql`SELECT s.student_id, s.nim, s.full_name, s.program_id, s.cohort, s.academic_year, s.student_status, a.password_hash, a.is_active AS account_active, p.program_name FROM public.students s JOIN public.student_accounts a ON a.student_id=s.student_id JOIN public.study_programs p ON p.program_id=s.program_id WHERE s.nim=${nim} LIMIT 1`;
    const account = rows[0];
    if (!account || !account.account_active || account.student_status !== "Aktif") return res.status(401).json({ message: "NIM atau password tidak sesuai." });
    if (!(await bcrypt.compare(password, account.password_hash))) return res.status(401).json({ message: "NIM atau password tidak sesuai." });
    await sql`UPDATE public.student_accounts SET last_login_at=now() WHERE student_id=${account.student_id}::uuid`;
    setSession(res, account.student_id, rememberMe);
    return res.status(200).json({ ok: true, student: { nim: account.nim, name: account.full_name, prodi: account.program_name, programId: account.program_id, cohort: account.cohort, academicYear: account.academic_year, status: account.student_status } });
  } catch (error) { return fail(res, error); }
}
