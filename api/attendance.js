import { db } from "./_lib/db.js";
import { getSession, requireMethod, fail } from "./_lib/auth.js";

function jakartaToday() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export default async function handler(req, res) {
  if (!requireMethod(req, res, "POST")) return;
  try {
    const session = getSession(req);
    if (!session) return res.status(401).json({ code: "SESSION_EXPIRED", message: "Sesi login berakhir. Silakan masuk kembali." });

    const origin = req.headers.origin;
    const host = req.headers.host;
    if (origin && host && new URL(origin).host !== host) {
      return res.status(403).json({ message: "Permintaan lintas situs ditolak." });
    }

    const body = req.body || {};
    const courseId = String(body.courseId || "").trim();
    const status = String(body.status || "").trim();
    const notes = String(body.notes || "").trim();
    const attendanceDate = String(body.date || "").trim();

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(courseId)) {
      return res.status(400).json({ message: "Mata kuliah tidak valid." });
    }
    if (!["Hadir", "Izin", "Sakit"].includes(status)) {
      return res.status(400).json({ message: "Status presensi tidak valid." });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(attendanceDate) || attendanceDate !== jakartaToday()) {
      return res.status(400).json({ message: "Tanggal presensi tidak valid. Silakan muat ulang halaman." });
    }
    if (notes.length > 500) return res.status(400).json({ message: "Keterangan maksimal 500 karakter." });
    if ((status === "Izin" || status === "Sakit") && !notes) {
      return res.status(400).json({ message: "Keterangan wajib diisi untuk izin atau sakit." });
    }

    const sql = db();
    const students = await sql`
      SELECT s.student_id, s.program_id, s.cohort, s.academic_year
      FROM public.students s
      JOIN public.student_accounts a ON a.student_id = s.student_id
      WHERE s.student_id = ${session.sub}::uuid AND a.is_active = true AND s.student_status = 'Aktif'
      LIMIT 1
    `;
    const student = students[0];
    if (!student) return res.status(401).json({ code: "SESSION_EXPIRED", message: "Akun tidak aktif atau sesi login tidak berlaku." });

    const courses = await sql`
      SELECT course_id, course_code, course_name
      FROM public.courses
      WHERE course_id = ${courseId}::uuid
        AND program_id = ${student.program_id}
        AND cohort = ${student.cohort}
        AND academic_year = ${student.academic_year}
      LIMIT 1
    `;
    if (!courses[0]) return res.status(403).json({ message: "Mata kuliah tidak terdaftar pada akun mahasiswa ini." });

    const duplicate = await sql`
      SELECT attendance_id FROM public.attendance
      WHERE student_id = ${student.student_id}::uuid
        AND course_id = ${courseId}::uuid
        AND attendance_date = ${attendanceDate}::date
      LIMIT 1
    `;
    if (duplicate.length) return res.status(409).json({ code: "ALREADY_MARKED", message: "Presensi mata kuliah ini sudah tercatat hari ini." });

    // Nomor pertemuan diisi berurutan karena skema saat ini belum memiliki tabel sesi/pertemuan.
    const nextMeeting = await sql`
      SELECT COALESCE(MAX(meeting_no), 0) + 1 AS meeting_no
      FROM public.attendance
      WHERE student_id = ${student.student_id}::uuid AND course_id = ${courseId}::uuid
    `;
    const meetingNo = Number(nextMeeting[0]?.meeting_no || 1);
    if (meetingNo > 32) return res.status(409).json({ message: "Batas 32 pertemuan untuk mata kuliah ini sudah tercapai." });

    const inserted = await sql`
      INSERT INTO public.attendance
        (student_id, course_id, meeting_no, attendance_date, attendance_status, notes, is_dummy)
      VALUES
        (${student.student_id}::uuid, ${courseId}::uuid, ${meetingNo}, ${attendanceDate}::date, ${status}, ${notes || null}, false)
      RETURNING attendance_id AS id, course_id AS "courseId", meeting_no AS "meetingNo",
        attendance_date AS date, attendance_status AS status, notes
    `;
    return res.status(201).json({
      message: "Presensi berhasil disimpan ke database.",
      attendance: { ...inserted[0], courseCode: courses[0].course_code, courseName: courses[0].course_name }
    });
  } catch (error) {
    if (error?.code === "23505") return res.status(409).json({ code: "ALREADY_MARKED", message: "Presensi untuk pertemuan ini sudah tercatat." });
    return fail(res, error);
  }
}
