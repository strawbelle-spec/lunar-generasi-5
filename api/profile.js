import { db } from "./_lib/db.js";
import { getSession, requireMethod, fail } from "./_lib/auth.js";
export default async function handler(req, res) {
  if (!requireMethod(req, res, "GET")) return;
  try {
    const session = getSession(req);
    if (!session) return res.status(401).json({ code: "SESSION_EXPIRED", message: "Sesi login berakhir." });
    const sql = db();
    const rows = await sql`SELECT s.nim,s.full_name,s.program_id,s.cohort,s.academic_year,s.student_status,p.program_name FROM public.students s JOIN public.study_programs p ON p.program_id=s.program_id JOIN public.student_accounts a ON a.student_id=s.student_id WHERE s.student_id=${session.sub}::uuid AND a.is_active=true LIMIT 1`;
    if (!rows[0]) return res.status(401).json({ code: "SESSION_EXPIRED", message: "Akun tidak aktif." });
    const s = rows[0];
    return res.status(200).json({ student: { nim:s.nim, name:s.full_name, prodi:s.program_name, programId:s.program_id, cohort:s.cohort, academicYear:s.academic_year, status:s.student_status } });
  } catch (error) { return fail(res, error); }
}
