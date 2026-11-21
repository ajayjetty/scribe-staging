/** Sign-in, sign-out, a person's own account, and the made-up demo recordings. */
import { env } from "../env";
import { audit, changed } from "../audit";
import { changePassword, MIN_PASSWORD, signIn, signOut } from "../auth";
import { DEMO_ORGS, DEMO_PASSWORD } from "../demo/seed";
import { NotValid } from "../kinds";
import { NotFound } from "../notes";
import { demoRecording, DEMO_RECORDING_KEYS } from "../demo/recordings";
import * as pages from "../views/pages";

import { type Routes } from "./context";

export function register(c: Routes): void {
  const { app, db, get, post, handle, walled, show, flashTo } = c;
  // ── Sign-in ──
  app.get(
    "/login",
    handle(async (req, res) => {
      if (req.user) {
        res.redirect("/");
        return;
      }
      const demoUsers = DEMO_ORGS.flatMap((o) => o.users.map((u) => ({ email: u.email, role: u.role, org: o.name })));
      await show(req, res, "Sign in", pages.loginPage(env.demoMode, demoUsers, DEMO_PASSWORD));
    }),
  );
  app.post(
    "/login",
    handle(async (req, res) => {
      const r = await signIn(db, req, res, req.body.email, req.body.password);
      if (r.ok) res.redirect("/");
      else flashTo(res, "/login", r.message, true);
    }),
  );
  post("/logout", async (req, res) => {
    await walled(req, (q, u) => audit(q, u, "sign_out"));
    signOut(req, res);
    res.redirect("/login");
  });

  get("/account", async (req, res) => {
    await show(req, res, "Your account", pages.accountPage(req.user!, req.session!.csrf, MIN_PASSWORD));
  });
  post("/account/style", async (req, res) => {
    const style = String(req.body.style),
      length = String(req.body.length);
    if (!["bullets", "prose"].includes(style) || !["brief", "standard", "detailed"].includes(length))
      throw new NotValid("Pick a style and a length.");
    await walled(req, async (q, u) => {
      const before = (await q("SELECT note_style, note_length FROM users WHERE id = $1", [u.id]))[0];
      await q("UPDATE users SET note_style = $1, note_length = $2 WHERE id = $3", [style, length, u.id]);
      await audit(
        q,
        u,
        "change_settings",
        { kind: "user", id: u.id },
        "how drafts are worded",
        changed(before, { note_style: style, note_length: length }, ["note_style", "note_length"]),
      );
    });
    flashTo(res, "/account", "Saved. Your next drafts will be worded this way. Every line will still show its source.");
  });
  post("/account/password", async (req, res) => {
    const r = await changePassword(db, req, res, req.body.current, req.body.next);
    if (r.ok) flashTo(res, "/account", "Password changed. Any other device you were signed in on has been signed out.");
    else flashTo(res, "/account", r.message, true);
  });

  // Made-up demo recordings (a plain tone each, not speech), so the audio path can be tried with no key. Demo mode only.
  get("/demo/recordings/:key.wav", async (req, res) => {
    if (!env.demoMode || !DEMO_RECORDING_KEYS.includes(req.params.key)) throw new NotFound("Not found.");
    res.setHeader("Content-Type", "audio/wav");
    res.setHeader("Content-Disposition", `attachment; filename="demo-${req.params.key}.wav"`);
    res.send(demoRecording(req.params.key));
  });
}
