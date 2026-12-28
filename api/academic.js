
import { db } from "./_lib/db.js";
import { getSession, requireMethod, fail } from "./_lib/auth.js";

export default async function handler(req, res) {
  if (!requireMethod(req, res, "GET")) return;

  try {
    const session = getSession(req);
    if (!session) {
      return res.status(401).json({
        code: "SESSION_EXPIRED",
        message: "Sesi login berakhir. Silakan masuk kembali.",
      });
    }

    const sql = db();

    const studentRows = await sql`
      SELECT
        s.student_id,
        s.nim,
        s.full_name,
        s.program_id,
        s.cohort,
        s.academic_year,
        s.student_status,
        p.program_name
      FROM public.students s
      JOIN public.study_programs p ON p.program_id = s.program_id
      JOIN public.student_accounts a ON a.student_id = s.student_id
      WHERE s.student_id = ${session.sub}::uuid
        AND a.is_active = true
      LIMIT 1
    `;

    const student = studentRows[0];

    if (!student || student.student_status !== "Aktif") {
      return res.status(401).json({
        code: "SESSION_EXPIRED",
        message: "Akun tidak aktif atau sesi login tidak berlaku.",
      });
    }

    const courses = await sql`
      SELECT
        c.course_id AS id,
        c.course_code AS code,
        c.course_name AS name,
        c.credits,
        c.semester_label AS semester,
        ca.class_group AS class,
        l.full_name AS lecturer,
        l.position AS lecturer_position
      FROM public.courses c
      LEFT JOIN public.course_assignments ca
        ON ca.course_id = c.course_id
        AND ca.academic_year = c.academic_year
      LEFT JOIN public.lecturers l ON l.lecturer_id = ca.lecturer_id
      WHERE c.program_id = ${student.program_id}
        AND c.cohort = ${student.cohort}
        AND c.academic_year = ${student.academic_year}
      ORDER BY c.course_name
    `;

    const attendance = await sql`
      SELECT
        a.attendance_id AS id,
        a.course_id AS "courseId",
        c.course_code AS "courseCode",
        c.course_name AS "courseName",
        a.meeting_no AS "meetingNo",
        a.attendance_date AS date,
        a.attendance_status AS status,
        a.notes
      FROM public.attendance a
      JOIN public.courses c ON c.course_id = a.course_id
      WHERE a.student_id = ${student.student_id}::uuid
      ORDER BY a.attendance_date DESC, a.meeting_no DESC
    `;

    const grades = await sql`
      SELECT
        g.grade_id AS id,
        g.course_id AS "courseId",
        c.course_code AS "courseCode",
        c.course_name AS "courseName",
        g.meeting_no AS "meetingNo",
        g.assessment_name AS "assessmentName",
        g.score,
        g.feedback,
        g.updated_at AS "updatedAt"
      FROM public.grades g
      JOIN public.courses c ON c.course_id = g.course_id
      WHERE g.student_id = ${student.student_id}::uuid
      ORDER BY g.updated_at DESC, c.course_name
    `;

    const assignments = await sql`
      SELECT
        a.assignment_id AS id,
        a.course_id AS "courseId",
        c.course_code AS "courseCode",
        c.course_name AS "courseName",
        a.title,
        a.description,
        a.due_at AS "dueAt",
        ts.submission_id AS "submissionId",
        ts.answer_text AS "answerText",
        ts.attachments,
        ts.submission_status AS "submissionStatus",
        ts.submitted_at AS "submittedAt",
        ts.score,
        ts.feedback
      FROM public.assignments a
      JOIN public.courses c ON c.course_id = a.course_id
      LEFT JOIN public.task_submissions ts
        ON ts.assignment_id = a.assignment_id
        AND ts.student_id = ${student.student_id}::uuid
      WHERE a.is_published = true
        AND c.program_id = ${student.program_id}
        AND c.cohort = ${student.cohort}
        AND c.academic_year = ${student.academic_year}
      ORDER BY a.due_at ASC NULLS LAST, c.course_name, a.created_at DESC
    `;

    return res.status(200).json({
      student: {
        nim: student.nim,
        name: student.full_name,
        prodi: student.program_name,
        programId: student.program_id,
        cohort: student.cohort,
        academicYear: student.academic_year,
        status: student.student_status,
      },
      courses,
      attendance,
      grades,
      assignments,
    });
  } catch (error) {
    return fail(res, error);
  }
}
