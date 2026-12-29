
import {
  clearAdminSession,
  requireAdminMethod
} from "../_lib/admin-auth.js";

export default function handler(req, res) {
  if (!requireAdminMethod(req, res, "POST")) return;

  clearAdminSession(res);

  return res.status(200).json({
    ok: true
  });
}
