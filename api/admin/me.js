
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

    return res.status(200).json({
      user: {
        name: user.full_name,
        email: user.email,
        role: user.role,
        programId: user.program_id
      }
    });

  } catch (error) {
    return adminFail(res, error);
  }
}
