
import { db } from "../_lib/db.js";
import {
  requireAdmin,
  requireAdminMethod,
  adminFail
} from "../_lib/admin-auth.js";

export default async function handler(req, res) {
  if (!requireAdminMethod(req, res, "GET")) return;

  try {
    const user = await requireAdmin(req, res);
    if (!user) return;

    const sql = db();

    const rows = await sql`
      SELECT
        a.attendance_id AS id,
        s.nim,
        s.full_name AS student_name,
        p.program_name,
        c.course_code,
        c.course_name,
        a.meeting_no,
        a.attendance_date,
        a.attendance_status,
        a.notes,
        a.created_at,
        to_char(
          a.created_at AT TIME ZONE 'Asia/Jakarta',
          'HH24:MI:SS'
        ) AS attendance_time_wib
      FROM public.attendance a
      JOIN public.students s
        ON s.student_id = a.student_id
      LEFT JOIN public.study_programs p
        ON p.program_id = s.program_id
      JOIN public.courses c
        ON c.course_id = a.course_id
      WHERE a.is_dummy = false
        AND (
          ${user.role} <> 'program_head'
          OR s.program_id = ${user.program_id}
        )
      ORDER BY
        a.attendance_date DESC NULLS LAST,
        a.created_at DESC
      LIMIT 10000
    `;

    return res.status(200).json({ rows });

  } catch (error) {
    return adminFail(res, error);
  }
}
