import { db } from "./_lib/db.js";
import { getSession, requireMethod, fail } from "./_lib/auth.js";
export default async function handler(req, res) {
  if (!requireMethod(req, res, "GET")) return;
  try {
    const session = getSession(req);
    if (!session) return res.status(401).json({ code: "SESSION_EXPIRED", message: "Sesi login berakhir." });
    const sql = db();
    const rows = await sql`SELECT c.course_id AS id,c.course_code AS code,c.course_name AS name,c.credits,c.semester_label AS semester,ca.class_group AS class,l.full_name AS lecturer,l.position AS lecturer_position FROM public.students s JOIN public.courses c ON c.program_id=s.program_id AND c.cohort=s.cohort AND c.academic_year=s.academic_year LEFT JOIN public.course_assignments ca ON ca.course_id=c.course_id AND ca.academic_year=s.academic_year LEFT JOIN public.lecturers l ON l.lecturer_id=ca.lecturer_id WHERE s.student_id=${session.sub}::uuid ORDER BY c.course_name`;
    return res.status(200).json({ courses: rows });
  } catch (error) { return fail(res, error); }
}
