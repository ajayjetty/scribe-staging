/**
 * The web app: what every request passes through (headers, sessions, the form token, errors said plainly).
 * The routes themselves are in server/routes/, one file per area. Each request does its database work
 * inside its own organisation's wall.
 */
import express, { type NextFunction, type Request, type RequestHandler, type Response } from "express";
import { randomUUID } from "node:crypto";
import cookieParser from "cookie-parser";
import multer from "multer";
import type { Db, Q } from "./db";
import { env } from "./env";
import { Refused } from "./approvals";
import { sealOf, requireCsrf, requireUser, sessions } from "./auth";
import { MAX_FILE_MB } from "./engine/readFile";
import { NotValid, NotFound } from "./kinds";
import { log } from "./log";
import { getModel } from "./model";
import { type User } from "./notes";
import { CannotTranscribe, getTranscriber, MAX_AUDIO_MB } from "./transcribe";
import { allowance } from "./modelCalls";
import { ModelDeclined, ModelTimedOut, ModelUnreadable } from "./model/types";
import { StandinCannot } from "./model/standin";
import { inOrg } from "./wall";
import {
  CSS,
  esc,
  ICON,
  JS,
  MANIFEST,
  OFFLINE,
  bindLabels,
  page,
  PWA_JS,
  RECORD_JS,
  SW_JS,
  UPLOAD_JS,
  type PageOpts,
} from "./views/layout";
import { register as account } from "./routes/account";
import { register as visits } from "./routes/visits";
import { register as notes } from "./routes/notes";
import { register as paperwork } from "./routes/paperwork";
import { register as admin } from "./routes/admin";
import { register as meetings } from "./routes/meetings";
import { type Routes } from "./routes/context";

/**
 * One line for the server log about an unexpected error: what kind, which route pattern, and where in the code.
 * Never the error's own message or details. A database error's details can quote a whole row (a transcript,
 * a name), and a model error can quote what was sent to it; neither belongs in a log file.
 */
export function safeErrorLine(method: string, route: string, err: unknown): string {
  const e = err as { name?: string; code?: string; stack?: string };
  const where = String(e?.stack ?? "")
    .split("\n")
    .filter((l) => l.includes("/server/"))
    .slice(0, 2)
    .map((l) =>
      l
        .trim()
        .replace(/^at /, "")
        .replace(/\(?file:\/\/[^)]*\/server\//, "(server/")
        .replace(/^.*\/server\//, "server/"),
    )
    .join(" < ");
  return `[error] ${method} ${route} ${e?.name ?? "Error"}${e?.code ? ` code=${e.code}` : ""}${where ? ` at ${where}` : ""}`;
}

export function createApp(db: Db): express.Express {
  const app = express();
  app.disable("x-powered-by");
  if (env.trustProxy) app.set("trust proxy", 1);
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_FILE_MB * 1024 * 1024, files: 1 } });
  const uploadVisit = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_AUDIO_MB * 1024 * 1024, files: 1 } });

  app.use((req, res, next) => {
    // One id per request: sent back in the response and written on every audit row the request makes.
    req.requestId = randomUUID();
    res.setHeader("X-Request-Id", req.requestId);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Permissions-Policy", "microphone=(self), camera=(), geolocation=()");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; style-src 'self' 'unsafe-inline'; worker-src 'self'; manifest-src 'self'; frame-ancestors 'none'; form-action 'self'",
    );
    next();
  });
  // Healthy means the app is up and its database answers. A load balancer or the compose file can act on the 503.
  app.get("/healthz", (_req, res) => {
    db.q("SELECT 1")
      .then(() => res.json({ ok: true, database: true }))
      .catch((e: unknown) => {
        log.error("health.failed", safeErrorLine("GET", "/healthz", e));
        res.status(503).json({ ok: false, database: false });
      });
  });
  app.get("/app.css", (_req, res) => {
    res.type("css").send(CSS);
  });
  app.get("/app.js", (_req, res) => {
    res.type("js").send(JS);
  });
  app.get("/manifest.webmanifest", (_req, res) => {
    res.type("application/manifest+json").send(MANIFEST);
  });
  app.get("/icon.svg", (_req, res) => {
    res.type("image/svg+xml").send(ICON);
  });
  app.get("/pwa.js", (_req, res) => {
    res.type("js").send(PWA_JS);
  });
  app.get("/sw.js", (_req, res) => {
    res.type("js").send(SW_JS);
  });
  app.get("/offline", (_req, res) => {
    res.send(OFFLINE);
  });
  app.get("/record.js", (_req, res) => {
    res.type("js").send(RECORD_JS + UPLOAD_JS);
  });
  app.use(cookieParser());
  app.use(express.urlencoded({ extended: false, limit: "1mb" }));
  app.use(sessions(db));

  /** Work for the signed-in person's organisation, inside the wall. */
  const walled = <T>(req: Request, fn: (q: Q, user: User) => Promise<T>): Promise<T> => inOrg(db, req.user!.orgId, (q) => fn(q, req.user!));
  const handle =
    (fn: (req: Request, res: Response) => Promise<void>): RequestHandler =>
    (req, res, next) => {
      fn(req, res).catch(next);
    };
  // A message shown after a redirect travels in the address with a seal only this server can make, so a
  // link crafted by someone else cannot put words on a Scribe page.
  const flashTo = (res: Response, path: string, message?: string, bad = false): void => {
    const kind = bad ? "error" : "flash";
    res.redirect(
      message
        ? `${path}${path.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(message)}&seal=${sealOf(`${kind}:${message}`)}`
        : path,
    );
  };
  const sealed = (req: Request, kind: "flash" | "error"): string | undefined => {
    const m = req.query[kind];
    return typeof m === "string" && req.query.seal === sealOf(`${kind}:${m}`) ? m : undefined;
  };
  const show = async (req: Request, res: Response, title: string, body: string): Promise<void> => {
    const model = getModel(),
      tr = getTranscriber();
    const opts: PageOpts = {
      transcriberName: req.user ? tr.name : undefined,
      transcriberLeaves: tr.leavesServer,
      title,
      user: req.user,
      csrf: req.session?.csrf,
      demo: env.demoMode,
      modelName: req.user ? model.name : undefined,
      modelLeaves: model.leavesServer,
      flash: sealed(req, "flash"),
      error: sealed(req, "error"),
    };
    if (req.user && !opts.error) opts.error = (await allowance(db, req.user.orgId)).warning ?? undefined;
    if (req.user) opts.orgName = (await walled(req, (q) => q("SELECT name FROM orgs WHERE id = current_org_id()")))[0]?.name;
    res.send(page(opts, bindLabels(body)));
  };
  const get = (path: string, fn: (req: Request, res: Response) => Promise<void>) => app.get(path, requireUser, handle(fn));
  const post = (path: string, fn: (req: Request, res: Response) => Promise<void>, ...before: RequestHandler[]) =>
    app.post(path, requireUser, ...before, requireCsrf, handle(fn));
  const only = (user: User, ...roles: string[]): void => {
    if (!roles.includes(user.role)) throw new Refused("You may not do this.");
  };

  const backToNote = async (req: Request, res: Response, noteId: number, message?: string): Promise<void> => {
    const n = (await walled(req, (q) => q("SELECT visit_id FROM notes WHERE id = $1", [noteId])))[0];
    flashTo(res, n ? `/visits/${n.visit_id}` : "/", message);
  };

  const routes: Routes = { app, db, get, post, handle, walled, show, flashTo, only, backToNote, upload, uploadVisit };
  for (const register of [account, visits, notes, paperwork, admin, meetings]) register(routes);

  // ── Errors, said plainly ──
  app.use((req, res) => {
    res.status(404);
    show(req, res, "Not found", `<div class="card"><h1>Not found</h1><p><a href="/">Back to visits</a></p></div>`).catch((e) => {
      log.error("request.failed", safeErrorLine(req.method, "(drawing the error page)", e), { requestId: req.requestId });
      res.end();
    });
  });
  app.use((err: Error & { status?: number; code?: string }, req: Request, res: Response, _next: NextFunction) => {
    const known =
      err instanceof Refused ||
      err instanceof NotValid ||
      err instanceof NotFound ||
      err instanceof CannotTranscribe ||
      err instanceof ModelDeclined ||
      err instanceof ModelUnreadable ||
      err instanceof ModelTimedOut ||
      err instanceof StandinCannot;
    const tooBig = err.code === "LIMIT_FILE_SIZE";
    // A refusal raised by a database guard (signed notes, approved documents) is a plain sentence written in the migration.
    const guard = err.code === "P0001";
    const status = known ? (err.status ?? 400) : tooBig ? 413 : guard ? 409 : 500;
    if (status === 500)
      log.error("request.failed", safeErrorLine(req.method, req.route?.path ?? "(no route)", err), { requestId: req.requestId });
    const message =
      known || guard
        ? err.message
        : tooBig
          ? `That file is too large. Recordings may be up to ${MAX_AUDIO_MB} MB and transcript files up to ${MAX_FILE_MB} MB.`
          : "Something went wrong. Nothing was saved.";
    res.status(status);
    show(
      req,
      res,
      "Could not do that",
      `<div class="card"><h1>Could not do that</h1><p class="flash bad">${esc(message)}</p>${status === 500 ? `<p class="muted">If you report this, give this reference: <code>${esc(req.requestId)}</code>. It finds the matching line in the server log.</p>` : ""}<p><a href="/">Visits</a></p></div>`,
    ).catch((e) => {
      log.error("request.failed", safeErrorLine(req.method, "(drawing the error page)", e), { requestId: req.requestId });
      res.end();
    });
  });
  return app;
}
