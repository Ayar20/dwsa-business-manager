import { sql } from "@/lib/db";
import { getSession, type SessionData } from "@/lib/auth/session";

/**
 * Server-side authorization re-checks for sensitive (Group C) actions.
 *
 * A signed cookie proves who logged in up to 7 days ago; it does not prove
 * the account still has that role, or that the password was not reset
 * since. For superadmin, billing and 2FA actions we re-read the user row:
 * role must still match, and session_version must equal the version minted
 * into the cookie (migration 22; pre-migration rows read as version 0).
 *
 * The environment superadmin (SUPERADMIN_EMAIL/PASSWORD login) has no user
 * row; it is accepted only with role "superadmin" in the signed cookie.
 * An email address matching SUPERADMIN_EMAIL is NOT sufficient on its own —
 * a tenant owner who registered with that email must not gain platform
 * access (previous behaviour, removed).
 */

export async function assertCurrentSession(
  session: SessionData
): Promise<SessionData> {
  if (session.userId === "superadmin-env") {
    if (session.role !== "superadmin") throw new Error("Forbidden.");
    return session;
  }
  const rows = await sql`
    SELECT to_jsonb(u) AS user_json FROM public.users u
    WHERE u.id = ${session.userId}::UUID
    LIMIT 1
  `;
  if (rows.length === 0) {
    throw new Error("Your account no longer exists. Please sign in again.");
  }
  const user = rows[0].user_json as Record<string, unknown>;
  if (String(user.role) !== session.role) {
    throw new Error("Your account role has changed. Please sign in again.");
  }
  const currentVersion = Number(user.session_version ?? 0);
  if (currentVersion !== Number(session.sessionVersion ?? 0)) {
    throw new Error(
      "Your password or security settings changed since you signed in. Please sign in again."
    );
  }
  return session;
}

export async function requireSuperAdminSession(): Promise<SessionData> {
  const session = await getSession();
  if (!session?.userId) {
    throw new Error("Unauthorized: Please log in to access the Super Admin Portal.");
  }
  if (session.role !== "superadmin") {
    throw new Error("Forbidden: Super Administrator privileges required.");
  }
  return assertCurrentSession(session);
}
