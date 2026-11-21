/**
 * SIGN-IN. Email and password (hashed with bcrypt), a signed session cookie, a limit on wrong
 * passwords, and a token on every form so another site cannot post on a signed-in person's behalf.
 */
import bcrypt from "bcryptjs";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import type { NextFunction, Request, Response } from "express";
import type { Db } from "./db";
import { env } from "./env";
import { audit } from "./audit";
import { getSessionCookieOptions } from "./engine/cookies";
import { addressOf, countLoginTry, EMAIL_MAX, loginGate, noteLoginSuccess } from "./engine/loginLimit";
import { inOrg } from "./wall";
import type { User } from "./notes";

export const COOKIE = "scribe_session";
const SESSION_HOURS = 12;
export const MIN_PASSWORD = 10;

let secret: Uint8Array | undefined;
/** The key that signs sessions: SESSION_SECRET, or one made on first start and kept in the database (outside the wall). */
export async function loadSecret(db: Db): Promise<void> {
  let value = env.sessionSecret;
  if (!value) {
    await db.q("INSERT INTO app_secrets (name, value) VALUES ('session', $1) ON CONFLICT (name) DO NOTHING", [
      randomBytes(48).toString("base64"),
    ]);
    value = (await db.q("SELECT value FROM app_secrets WHERE name = 'session'"))[0].value;
  }
  secret = new TextEncoder().encode(value);
}

/** A hash nobody has the password for. */
const NOBODY = bcrypt.hashSync(randomBytes(24).toString("hex"), 10);

/** A short seal over some text, made with the server's own secret. Used for messages carried in an address. */
export const sealOf = (text: string): string => {
  if (!secret) throw new Error("The session secret is not loaded.");
  return createHmac("sha256", secret).update(text).digest("base64url").slice(0, 22);
};

export const hashPassword = (plain: string): Promise<string> => bcrypt.hash(plain, 10);

export type Session = { uid: number; org: number; csrf: string; epoch: number };
declare module "express-serve-static-core" {
  interface Request {
    requestId?: string;
    user?: User;
    session?: Session;
  }
}

async function readSession(req: Request): Promise<Session | null> {
  const token = req.cookies?.[COOKIE];
  if (!token || !secret) return null;
  try {
    const { payload } = await jwtVerify(token, secret, { algorithms: ["HS256"] });
    if (typeof payload.uid !== "number" || typeof payload.org !== "number" || typeof payload.csrf !== "string") return null;
    return { uid: payload.uid, org: payload.org, csrf: payload.csrf, epoch: typeof payload.epoch === "number" ? payload.epoch : 0 };
  } catch {
    return null;
  }
}

/** Sign in. The lookup by email is the one read that crosses organisations, so it runs outside the wall and returns only what sign-in needs. */
export async function signIn(
  db: Db,
  req: Request,
  res: Response,
  emailRaw: string,
  password: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const email = String(emailRaw ?? "")
    .trim()
    .toLowerCase()
    .slice(0, EMAIL_MAX);
  const address = addressOf(req);
  const gate = loginGate(email, address);
  if (gate.blocked) return { ok: false, message: `Too many tries. Try again in ${gate.minutes} minute${gate.minutes === 1 ? "" : "s"}.` };
  countLoginTry(email, address);
  const row = (
    await db.q("SELECT id, org_id, password_hash, session_epoch FROM users WHERE email = $1 AND removed_at IS NULL", [email])
  )[0];
  // The hash is compared even when there is no such person, so the answer takes the same time either way.
  const ok = await bcrypt.compare(String(password ?? ""), row?.password_hash ?? NOBODY);
  if (!row || !ok) return { ok: false, message: "That email and password do not match." };
  noteLoginSuccess(email, address);
  await startSession(req, res, { uid: row.id, org: row.org_id, epoch: row.session_epoch });
  await inOrg(db, row.org_id, (q) => audit(q, { id: row.id, orgId: row.org_id, address, requestId: req.requestId }, "sign_in"));
  return { ok: true };
}

/** Set the session cookie for a person. A new form token is made each time. */
export async function startSession(req: Request, res: Response, who: { uid: number; org: number; epoch: number }): Promise<void> {
  const session: Session = { ...who, csrf: randomBytes(18).toString("base64url") };
  const token = await new SignJWT(session)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_HOURS}h`)
    .sign(secret!);
  res.cookie(COOKIE, token, { ...getSessionCookieOptions(req), sameSite: "lax", maxAge: SESSION_HOURS * 3600_000 });
}

/**
 * A signed-in person changes their own password. The current password is asked for again, the wrong-password
 * limit applies, and every other session they have ends at once: this browser gets a fresh one.
 */
export async function changePassword(
  db: Db,
  req: Request,
  res: Response,
  current: string,
  next: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const user = req.user!;
  const address = addressOf(req);
  if (String(next ?? "").length < MIN_PASSWORD)
    return { ok: false, message: `The new password needs at least ${MIN_PASSWORD} characters.` };
  const gate = loginGate(user.email, address);
  if (gate.blocked) return { ok: false, message: `Too many tries. Try again in ${gate.minutes} minute${gate.minutes === 1 ? "" : "s"}.` };
  countLoginTry(user.email, address);
  const hash = await hashPassword(next);
  const epoch = await inOrg(db, user.orgId, async (q) => {
    const row = (await q("SELECT password_hash FROM users WHERE id = $1", [user.id]))[0];
    if (!row || !(await bcrypt.compare(String(current ?? ""), row.password_hash))) return null;
    const up = (
      await q("UPDATE users SET password_hash = $1, session_epoch = session_epoch + 1 WHERE id = $2 RETURNING session_epoch", [
        hash,
        user.id,
      ])
    )[0];
    // A password is never written anywhere, so this row says only that it changed.
    await audit(q, user, "change_password", { kind: "user", id: user.id }, "the password itself is not recorded");
    return up.session_epoch as number;
  });
  if (epoch === null) return { ok: false, message: "The current password is not right." };
  noteLoginSuccess(user.email, address);
  await startSession(req, res, { uid: user.id, org: user.orgId, epoch });
  return { ok: true };
}

export function signOut(req: Request, res: Response): void {
  res.clearCookie(COOKIE, { ...getSessionCookieOptions(req), sameSite: "lax" });
}

/** Loads the signed-in person on every request, from inside their own organisation's wall. */
export function sessions(db: Db) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const s = await readSession(req);
      if (s) {
        const u = (
          await inOrg(db, s.org, (q) =>
            q(
              "SELECT id, org_id, email, name, role, credentials, session_epoch, note_style, note_length FROM users WHERE id = $1 AND removed_at IS NULL",
              [s.uid],
            ),
          )
        )[0];
        if (u && u.session_epoch === s.epoch) {
          req.session = s;
          req.user = {
            id: u.id,
            orgId: u.org_id,
            email: u.email,
            name: u.name,
            role: u.role,
            credentials: u.credentials,
            address: addressOf(req),
            requestId: req.requestId,
            style: { style: u.note_style, length: u.note_length },
          };
        }
      }
      next();
    } catch (e) {
      next(e);
    }
  };
}

export function requireUser(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.redirect("/login");
    return;
  }
  next();
}

/** Every POST carries the session's own token in the form. Runs after the body is read. */
export function requireCsrf(req: Request, res: Response, next: NextFunction): void {
  const given = Buffer.from(String(req.body?._csrf ?? ""));
  const want = Buffer.from(req.session?.csrf ?? "");
  if (!want.length || given.length !== want.length || !timingSafeEqual(given, want)) {
    res.status(403).send("This form has expired. Go back, reload the page and try again.");
    return;
  }
  next();
}
