/** The web app: every route. Each request does its database work inside its own organisation's wall. */
import express, { type NextFunction, type Request, type RequestHandler, type Response } from "express";
import cookieParser from "cookie-parser";
import multer from "multer";
import type { Db, Q } from "./db";
import { env } from "./env";
import { audit } from "./audit";
import { Refused } from "./approvals";
import { changePassword, hashPassword, MIN_PASSWORD, sealOf, requireCsrf, requireUser, sessions, signIn, signOut } from "./auth";
import { catalog, codeSourceLines, decideCode, storeSuggestions, suggestionsOf } from "./codes";
import { DEMO_ORGS, DEMO_PASSWORD } from "./demo/seed";
import { extractText, MAX_FILE_MB } from "./engine/readFile";
import { formatOf, FORMATS, insertSql, NOTE_FORMATS, NotValid, parseFormat, parseKind, type FormatDef, type NoteFormat } from "./kinds";
import { getModel } from "./model";
import { renameSpeakers } from "./speakers";
import {
  addFact,
  addItem,
  amendNote,
  changesOf,
  replaceSection,
  editFact,
  editItem,
  editVisit,
  exportNote,
  FACT_KINDS,
  getNote,
  getVisit,
  NotFound,
  notesOfVisit,
  removeFact,
  removeItem,
  signNote,
  storeDraft,
  type FactKind,
  type User,
} from "./notes";
import { textToPdf } from "./pdfText";
import { createCalledFor, documentsCalledFor, TEMPLATE_KIND_LABEL } from "./paperwork";
import {
  addTemplate,
  approveDocument,
  createDocument,
  editField,
  exportDocument,
  FIELDS,
  getDocument,
  getTemplate,
  loadContext,
  mapTemplate,
  plainSourceLines,
  type TemplateKind,
} from "./paperwork";
import { demoRecording, DEMO_RECORDING_KEYS } from "./demo/recordings";
import { CannotTranscribe, getTranscriber, inTurn, isAudio, MAX_AUDIO_MB, transcriptionsWaiting } from "./transcribe";
import { applyVocabulary, isCaptionFile, marksFromSegments, readCaptions, type Mark } from "./transcribe/captions";
import { allowance, logged } from "./modelCalls";
import { ModelDeclined, ModelUnreadable } from "./model/types";
import { inOrg } from "./wall";
import { CSS, esc, ICON, JS, MANIFEST, OFFLINE, page, PWA_JS, RECORD_JS, SW_JS, type PageOpts } from "./views/layout";
import * as pages from "./views/pages";

const id = (v: unknown): number => {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new NotFound("Not found.");
  return n;
};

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

  app.use((_req, res, next) => {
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
  app.get("/healthz", (_req, res) => {
    res.json({ ok: true });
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
    res.type("js").send(RECORD_JS);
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
    res.send(page(opts, body));
  };
  const get = (path: string, fn: (req: Request, res: Response) => Promise<void>) => app.get(path, requireUser, handle(fn));
  const post = (path: string, fn: (req: Request, res: Response) => Promise<void>, ...before: RequestHandler[]) =>
    app.post(path, requireUser, ...before, requireCsrf, handle(fn));
  const only = (user: User, ...roles: string[]): void => {
    if (!roles.includes(user.role)) throw new Refused("You may not do this.");
  };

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
    await walled(req, (q, u) => q("UPDATE users SET note_style = $1, note_length = $2 WHERE id = $3", [style, length, u.id]));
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

  // ── Visits and patients ──
  get("/", async (req, res) => {
    const visits = await walled(req, (q) =>
      q(`SELECT v.id, v.visit_date::text AS visit_date, v.reason, v.visit_type, v.patient_id, p.given_name, p.family_name, u.name AS clinician_name,
        n.status AS note_status, n.version AS note_version
      FROM visits v JOIN patients p ON p.id = v.patient_id JOIN users u ON u.id = v.clinician_id
      LEFT JOIN LATERAL (SELECT status, version FROM notes WHERE visit_id = v.id ORDER BY version DESC LIMIT 1) n ON true
      ORDER BY v.visit_date DESC, v.id DESC LIMIT 200`),
    );
    await show(req, res, "Visits", pages.visitsPage(visits, req.user!));
  });
  get("/patients", async (req, res) => {
    const rows = await walled(req, (q) =>
      q("SELECT *, date_of_birth::text AS date_of_birth FROM patients ORDER BY family_name, given_name LIMIT 500"),
    );
    await show(req, res, "Patients", pages.patientsPage(rows, req.session!.csrf));
  });
  post("/patients", async (req, res) => {
    const pid = await walled(req, async (q, u) => {
      const ins = insertSql("patients", { org_id: u.orgId, ...parseKind("patient", req.body) });
      const row = (await q(ins.text, ins.params))[0];
      await audit(q, u, "create_patient", { kind: "patient", id: row.id });
      return row.id as number;
    });
    flashTo(res, `/patients/${pid}`, "Patient added.");
  });
  get("/patients/:id", async (req, res) => {
    const pid = id(req.params.id);
    const { p, visits } = await walled(req, async (q, u) => {
      const p = (await q("SELECT *, date_of_birth::text AS date_of_birth FROM patients WHERE id = $1", [pid]))[0];
      if (!p) throw new NotFound("That patient was not found.");
      await audit(q, u, "view_patient", { kind: "patient", id: pid });
      return {
        p,
        visits: await q(
          "SELECT id, visit_date::text AS visit_date, reason, visit_type FROM visits WHERE patient_id = $1 ORDER BY visit_date DESC, id DESC",
          [pid],
        ),
      };
    });
    await show(req, res, `${p.given_name} ${p.family_name}`, pages.patientPage(p, visits, req.user!, req.session!.csrf));
  });
  post("/patients/:id", async (req, res) => {
    only(req.user!, "clinician", "staff");
    const pid = id(req.params.id);
    await walled(req, async (q, u) => {
      const cols = parseKind("patient", req.body);
      const names = Object.keys(cols);
      const done = await q(
        `UPDATE patients SET ${names.map((n, i) => `${n} = $${i + 1}`).join(", ")} WHERE id = $${names.length + 1} RETURNING id`,
        [...names.map((n) => cols[n]), pid],
      );
      if (!done.length) throw new NotFound("That patient was not found.");
      await audit(q, u, "edit_patient", { kind: "patient", id: pid });
    });
    flashTo(res, `/patients/${pid}`, "Patient details saved. Documents already made keep the values they were filled with.");
  });
  get("/visits/:id/recording", async (req, res) => {
    const vid = id(req.params.id);
    const rec = await walled(req, async (q, u) => {
      const r = (await q("SELECT file_name, mime_type, bytes FROM recordings WHERE visit_id = $1 ORDER BY id DESC LIMIT 1", [vid]))[0];
      if (!r) throw new NotFound("No recording is kept for that visit.");
      await audit(q, u, "play_recording", { kind: "visit", id: vid });
      return r;
    });
    res.setHeader("Content-Type", /^audio\/[a-z0-9.+-]+$/i.test(rec.mime_type ?? "") ? rec.mime_type : "application/octet-stream");
    res.setHeader("Accept-Ranges", "none");
    res.send(Buffer.from(rec.bytes));
  });
  post("/visits/:id/speakers", async (req, res) => {
    const vid = id(req.params.id);
    const changed = await walled(req, async (q, u) => {
      const visit = await getVisit(q, vid);
      const renamed = renameSpeakers(
        visit.transcript,
        Object.fromEntries(
          Object.entries(req.body as Record<string, string>)
            .filter(([k]) => k.startsWith("speaker:"))
            .map(([k, v]) => [k.slice(8), String(v)]),
        ),
      );
      if (renamed.text === visit.transcript) return 0;
      await editVisit(q, u, vid, {
        clinicianId: visit.clinician_id,
        visitDate: visit.visit_date,
        visitType: visit.visit_type,
        reason: visit.reason ?? "",
        transcript: renamed.text,
      });
      if (visit.transcript_marks)
        await q("UPDATE visits SET transcript_marks = ($1::text)::jsonb WHERE id = $2", [
          JSON.stringify(renamed.moved(visit.transcript_marks)),
          vid,
        ]);
      return renamed.lines;
    });
    flashTo(res, `/visits/${vid}`, changed ? `Speakers renamed on ${changed} line${changed === 1 ? "" : "s"}.` : "Nothing was changed.");
  });
  post("/visits/:id/details", async (req, res) => {
    const vid = id(req.params.id);
    await walled(req, (q, u) => editVisit(q, u, vid, req.body));
    flashTo(res, `/visits/${vid}`, "Visit details saved.");
  });
  get("/visits/new", async (req, res) => {
    only(req.user!, "clinician", "staff");
    const { patients, clinicians } = await walled(req, async (q) => ({
      patients: await q("SELECT id, given_name, family_name, record_number FROM patients ORDER BY family_name, given_name"),
      clinicians: await q("SELECT id, name FROM users WHERE role = 'clinician' AND removed_at IS NULL ORDER BY name"),
    }));
    const newVisitOrg = (await walled(req, (q) => q("SELECT recording_policy, consent_reminder FROM orgs WHERE id = current_org_id()")))[0];
    await show(
      req,
      res,
      "New visit",
      pages.newVisitPage(patients, clinicians, req.user!, req.session!.csrf, Number(req.query.patient) || undefined, {
        demo: env.demoMode,
        keep: env.keepRecordings || newVisitOrg.recording_policy !== "never",
        consent: newVisitOrg.consent_reminder,
        transcriber: getTranscriber().name,
        keys: DEMO_RECORDING_KEYS,
        waiting: transcriptionsWaiting(),
      }),
    );
  });
  post(
    "/visits",
    async (req, res) => {
      only(req.user!, "clinician", "staff");
      let transcript = String(req.body.transcript ?? "").trim();
      let source = "typed";
      let transcribedBy: string | null = null;
      const file = req.file;
      const audio = !transcript && file && isAudio(file.originalname, file.mimetype) ? file : undefined;
      let marks: Mark[] | null = null;
      let vocabularyNote = "";
      const org = (await walled(req, (q) => q("SELECT recording_policy, vocabulary FROM orgs WHERE id = current_org_id()")))[0];
      const keep = env.keepRecordings || org.recording_policy !== "never";
      if (audio) {
        // The recording is held in memory, transcribed outside any transaction and one at a time, and dropped unless the organisation keeps recordings.
        const tr = getTranscriber();
        const heard = await inTurn(() => tr.transcribe(audio.buffer, audio.originalname, audio.mimetype, org.vocabulary));
        const fixed = applyVocabulary(heard.text.trim(), org.vocabulary);
        transcript = fixed.text;
        // Times are kept only when the word list changed nothing, so every time still points at the right place.
        if (heard.segments && !fixed.changed) marks = marksFromSegments(transcript, heard.segments);
        if (fixed.changed)
          vocabularyNote = `, ${fixed.changed} word${fixed.changed === 1 ? "" : "s"} respelled from the organisation's list`;
        source = "audio";
        transcribedBy = tr.name;
      } else if (!transcript && file && isCaptionFile(file.originalname)) {
        if (file.size > MAX_FILE_MB * 1024 * 1024) throw new NotValid(`That file is larger than ${MAX_FILE_MB} MB.`);
        try {
          const timed = readCaptions(file.buffer.toString("utf8"));
          transcript = timed.text;
          marks = timed.marks;
        } catch (e) {
          throw new NotValid((e as Error).message);
        }
        source = "file";
      } else if (!transcript && file) {
        if (file.size > MAX_FILE_MB * 1024 * 1024) throw new NotValid(`That file is larger than ${MAX_FILE_MB} MB.`);
        try {
          transcript = await extractText(file.originalname, file.mimetype, file.buffer);
        } catch (e) {
          throw new NotValid((e as Error).message);
        }
        source = "file";
      }
      if (!transcript) throw new NotValid("Type, paste or upload the transcript.");
      const vid = await walled(req, async (q, u) => {
        const cols = parseKind("visit", { ...req.body, transcript });
        const clinician = (
          await q("SELECT 1 FROM users WHERE id = $1 AND role = 'clinician' AND removed_at IS NULL", [cols.clinician_id])
        )[0];
        if (!clinician) throw new NotValid("Pick a clinician for the visit.");
        const ins = insertSql("visits", {
          org_id: u.orgId,
          ...cols,
          transcript_source: source,
          transcribed_by: transcribedBy,
          transcript_kind: req.body.transcriptKind === "dictation" ? "dictation" : "conversation",
          created_by: u.id,
        });
        const marksJson = marks?.length ? JSON.stringify(marks) : null;
        const row = (await q(ins.text, ins.params))[0];
        if (marksJson) await q("UPDATE visits SET transcript_marks = ($1::text)::jsonb WHERE id = $2", [marksJson, row.id]);
        if (audio && keep) {
          await q("INSERT INTO recordings (org_id, visit_id, file_name, mime_type, bytes, transcribed_by) VALUES ($1,$2,$3,$4,$5,$6)", [
            u.orgId,
            row.id,
            audio.originalname.slice(0, 200),
            audio.mimetype,
            audio.buffer,
            transcribedBy,
          ]);
        }
        await audit(
          q,
          u,
          "create_visit",
          { kind: "visit", id: row.id },
          `transcript ${source}${transcribedBy ? `, transcribed by ${transcribedBy}, recording ${keep ? "kept" : "not kept"}${vocabularyNote}` : ""}`,
        );
        return row.id as number;
      });
      flashTo(
        res,
        `/visits/${vid}`,
        source === "audio" ? "Recording transcribed. Read the transcript against what was said before you draft the note." : "Visit saved.",
      );
    },
    uploadVisit.single("file"),
  );

  get("/visits/:id", async (req, res) => {
    const vid = id(req.params.id);
    const data = await walled(req, async (q, u) => {
      const visit = await getVisit(q, vid);
      const versions = await notesOfVisit(q, vid);
      const wanted = Number(req.query.note) || versions[0]?.id;
      const chosen = versions.find((v) => v.id === wanted) ?? versions[0];
      const full = chosen ? await getNote(q, chosen.id) : null;
      await audit(q, u, "view_visit", { kind: "visit", id: vid }, full ? `note version ${full.note.version}` : undefined);
      return {
        visit,
        versions,
        full,
        documents: full
          ? await q("SELECT id, title, status, created_at::text AS created_at FROM documents WHERE note_id = $1 ORDER BY id DESC", [
              full.note.id,
            ])
          : [],
        templates: await q("SELECT id, name FROM form_templates ORDER BY id"),
        codes: full ? await suggestionsOf(q, full.note.id) : [],
        clinicians: await q("SELECT id, name FROM users WHERE role = 'clinician' AND removed_at IS NULL ORDER BY name"),
        customFormats: await q("SELECT id, label FROM note_formats WHERE removed_at IS NULL ORDER BY label"),
        hasRecording: (await q("SELECT 1 FROM recordings WHERE visit_id = $1 LIMIT 1", [vid])).length > 0,
        calledFor:
          full && full.note.status === "signed"
            ? documentsCalledFor(full).map((c) => ({ label: TEMPLATE_KIND_LABEL[c.kind], why: c.why }))
            : [],
      };
    });
    await show(req, res, "Visit", pages.visitPage({ ...data, user: req.user!, csrf: req.session!.csrf }));
  });

  // ── The note ──
  post("/visits/:id/draft", async (req, res) => {
    only(req.user!, "clinician");
    const vid = id(req.params.id);
    const format = String(req.body.format ?? "");
    const customId = format.match(/^custom:(\d+)$/)?.[1];
    if (!customId && !NOTE_FORMATS.includes(format as NoteFormat)) throw new NotValid("Pick a note format.");
    // The model is called between two short transactions, never inside one.
    const { visit, custom } = await walled(req, async (q) => {
      const row = customId
        ? (await q("SELECT label, sections FROM note_formats WHERE id = $1 AND removed_at IS NULL", [Number(customId)]))[0]
        : undefined;
      if (customId && !row) throw new NotValid("That format is no longer available. Pick another.");
      return { visit: await getVisit(q, vid), custom: row ? ({ label: row.label, sections: row.sections } as FormatDef) : undefined };
    });
    const def = custom ?? FORMATS[format as NoteFormat];
    const model = getModel();
    const draft = await logged(db, req.user!, model, "draft", visit.transcript.length, () =>
      model.draft(visit.transcript, def, { ...req.user!.style!, dictation: visit.transcript_kind === "dictation" }),
    );
    const r = await walled(req, (q, u) => storeDraft(q, u, visit, format as NoteFormat, draft, model.name, custom));
    flashTo(
      res,
      `/visits/${vid}`,
      `Draft ready. ${r.untraced ? `${r.untraced} line${r.untraced === 1 ? "" : "s"} could not be found in the transcript and ${r.untraced === 1 ? "is" : "are"} marked.` : "Every line was found in the transcript."}${r.leftOut ? ` ${r.leftOut} typed fact${r.leftOut === 1 ? "" : "s"} did not fit and ${r.leftOut === 1 ? "was" : "were"} left out.` : ""} Review it before signing.`,
    );
  });
  const backToNote = async (req: Request, res: Response, noteId: number, message?: string): Promise<void> => {
    const n = (await walled(req, (q) => q("SELECT visit_id FROM notes WHERE id = $1", [noteId])))[0];
    flashTo(res, n ? `/visits/${n.visit_id}` : "/", message);
  };
  post("/items/:id", async (req, res) => {
    await backToNote(req, res, await walled(req, (q, u) => editItem(q, u, id(req.params.id), String(req.body.text ?? ""))));
  });
  post("/items/:id/remove", async (req, res) => {
    await backToNote(req, res, await walled(req, (q, u) => removeItem(q, u, id(req.params.id))));
  });
  post("/notes/:id/items", async (req, res) => {
    const nid = id(req.params.id);
    await walled(req, (q, u) => addItem(q, u, nid, String(req.body.section ?? ""), String(req.body.text ?? "")));
    await backToNote(req, res, nid);
  });
  post("/notes/:id/sections/:section/redraft", async (req, res) => {
    only(req.user!, "clinician");
    const nid = id(req.params.id);
    const { note, visit } = await walled(req, async (q) => {
      const full = await getNote(q, nid);
      return { note: full.note, visit: await getVisit(q, full.note.visit_id) };
    });
    if (note.status !== "draft") throw new Refused("A signed note cannot be changed. Make a correction as a new version.", 409);
    const model = getModel();
    const draft = await logged(db, req.user!, model, "draft", visit.transcript.length, () =>
      model.draft(visit.transcript, formatOf(note), { ...req.user!.style!, dictation: visit.transcript_kind === "dictation" }),
    );
    const r = await walled(req, (q, u) => replaceSection(q, u, nid, req.params.section, draft));
    await backToNote(
      req,
      res,
      nid,
      `That section was drafted again: ${r.lines} line${r.lines === 1 ? "" : "s"}${r.untraced ? `, ${r.untraced} not found in the transcript` : ""}. The other sections were left as they were.`,
    );
  });
  get("/notes/:id/changes", async (req, res) => {
    const { full, visit } = await walled(req, async (q) => {
      const full = await getNote(q, id(req.params.id));
      return { full, visit: await getVisit(q, full.note.visit_id) };
    });
    await show(req, res, "What changed", pages.changesPage(full, visit, changesOf(full)));
  });
  const factKind = (v: string): FactKind => {
    if (!(FACT_KINDS as readonly string[]).includes(v)) throw new NotFound("Not found.");
    return v as FactKind;
  };
  post("/notes/:id/facts/:kind", async (req, res) => {
    const nid = id(req.params.id);
    await walled(req, (q, u) => addFact(q, u, nid, factKind(req.params.kind), req.body));
    await backToNote(req, res, nid);
  });
  post("/facts/:kind/:id", async (req, res) => {
    await backToNote(req, res, await walled(req, (q, u) => editFact(q, u, factKind(req.params.kind), id(req.params.id), req.body)));
  });
  post("/facts/:kind/:id/remove", async (req, res) => {
    await backToNote(req, res, await walled(req, (q, u) => removeFact(q, u, factKind(req.params.kind), id(req.params.id))));
  });
  post("/notes/:id/sign", async (req, res) => {
    const nid = id(req.params.id);
    await walled(req, (q, u) => signNote(q, u, nid, req.body.yes === "1"));
    await backToNote(req, res, nid, "Note signed.");
  });
  post("/notes/:id/amend", async (req, res) => {
    const next = await walled(req, (q, u) => amendNote(q, u, id(req.params.id)));
    await backToNote(req, res, next, "This is a correction in draft. The earlier signed version stays in force until you sign this one.");
  });

  get("/notes/:id/print", async (req, res) => {
    const data = await walled(req, async (q, u) => {
      const full = await getNote(q, id(req.params.id));
      const visit = await getVisit(q, full.note.visit_id);
      await audit(q, u, "print_note", { kind: "note", id: full.note.id }, `version ${full.note.version}, ${full.note.status}`);
      return { full, visit, org: (await q("SELECT name FROM orgs WHERE id = current_org_id()"))[0] };
    });
    res.send(pages.printNotePage(data.full, data.visit, data.org.name));
  });
  get("/notes/:id/download", async (req, res) => {
    const f = await walled(req, (q, u) => exportNote(q, u, id(req.params.id)));
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    res.setHeader("Content-Disposition", `attachment; filename="${f.fileName}"`);
    res.send(f.docx);
  });

  // ── Paperwork ──
  post("/notes/:id/documents", async (req, res) => {
    only(req.user!, "clinician", "staff");
    const nid = id(req.params.id),
      tid = id(req.body.templateId);
    const { ctx, needsPlain } = await walled(req, async (q) => {
      const t = await getTemplate(q, tid);
      return { ctx: await loadContext(q, nid), needsPlain: Object.values(t.blank_map as Record<string, string>).includes("summary.plain") };
    });
    if (ctx.full.note.status !== "signed") throw new Refused("A document can only be made from the current signed note.", 409);
    if (needsPlain) {
      const lines = plainSourceLines(ctx.full);
      ctx.plain = await logged(db, req.user!, getModel(), "plain", lines.join("\n").length, () => getModel().plain(lines));
    }
    const did = await walled(req, async (q, u) => createDocument(q, u, { ...(await loadContext(q, nid)), plain: ctx.plain }, tid));
    flashTo(res, `/documents/${did}`, "Document filled. Check each blank and its source.");
  });
  post("/notes/:id/documents/all", async (req, res) => {
    only(req.user!, "clinician", "staff");
    const nid = id(req.params.id);
    const first = await walled(req, (q) => loadContext(q, nid));
    if (first.full.note.status !== "signed") throw new Refused("A document can only be made from the current signed note.", 409);
    const lines = plainSourceLines(first.full);
    const plain = await logged(db, req.user!, getModel(), "plain", lines.join("\n").length, () => getModel().plain(lines));
    const made = await walled(req, async (q, u) => createCalledFor(q, u, { ...(await loadContext(q, nid)), plain }));
    await backToNote(
      req,
      res,
      nid,
      made.length
        ? `Filled ${made.length} document${made.length === 1 ? "" : "s"}: ${made.map((m) => m.title).join(", ")}. Each still needs a clinician's approval.`
        : "Every document this note calls for is already made.",
    );
  });
  get("/documents/:id", async (req, res) => {
    const d = await walled(req, async (q, u) => {
      const d = await getDocument(q, id(req.params.id));
      await audit(q, u, "view_document", { kind: "document", id: d.doc.id });
      return d;
    });
    await show(req, res, d.doc.title, pages.documentPage(d, req.user!, req.session!.csrf));
  });
  post("/fields/:id", async (req, res) => {
    only(req.user!, "clinician", "staff");
    const did = await walled(req, (q, u) => editField(q, u, id(req.params.id), String(req.body.value ?? "")));
    res.redirect(`/documents/${did}`);
  });
  post("/documents/:id/approve", async (req, res) => {
    const did = id(req.params.id);
    await walled(req, (q, u) => approveDocument(q, u, did, req.body.yes === "1"));
    flashTo(res, `/documents/${did}`, "Document approved. It can now be downloaded.");
  });
  get("/documents/:id/download", async (req, res) => {
    const f = await walled(req, async (q, u) => {
      const out = await exportDocument(q, u, id(req.params.id));
      // A Word letter can also leave as a plain PDF of its text. The same approval and the same checks apply.
      if (req.query.as === "pdf" && out.fileType === "docx") {
        const d = await getDocument(q, id(req.params.id));
        return { fileName: out.fileName.replace(/\.docx$/, ".pdf"), file: await textToPdf(d.doc.title, d.text), fileType: "pdf" as const };
      }
      return out;
    });
    res.setHeader(
      "Content-Type",
      f.fileType === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    res.setHeader("Content-Disposition", `attachment; filename="${f.fileName}"`);
    res.send(f.file);
  });

  // ── Billing code suggestions ──
  post("/notes/:id/codes", async (req, res) => {
    only(req.user!, "clinician", "staff");
    const nid = id(req.params.id);
    const full = await walled(req, (q) => getNote(q, nid));
    if (full.note.status !== "signed") throw new Refused("Codes are suggested from a signed note only.", 409);
    const codeLines = codeSourceLines(full).map((l) => l.text);
    const picks = await logged(db, req.user!, getModel(), "codes", codeLines.join("\n").length, () =>
      getModel().codes(codeLines, catalog()),
    );
    const r = await walled(req, async (q, u) => storeSuggestions(q, u, await getNote(q, nid), picks));
    await backToNote(
      req,
      res,
      nid,
      `${r.kept} new suggestion${r.kept === 1 ? "" : "s"}.${r.dropped ? ` ${r.dropped} dropped because the code or its words could not be checked.` : ""} These are suggestions only.`,
    );
  });
  post("/codes/:id", async (req, res) => {
    only(req.user!, "clinician", "staff");
    const state = req.body.state === "accepted" ? "accepted" : "rejected";
    await backToNote(req, res, await walled(req, (q, u) => decideCode(q, u, id(req.params.id), state)));
  });

  // ── Admin: templates, people, audit trail ──
  get("/templates", async (req, res) => {
    only(req.user!, "admin");
    const rows = await walled(req, (q) => q("SELECT id, name, kind, file_type, blank_map FROM form_templates ORDER BY id"));
    await show(req, res, "Templates", pages.templatesPage(rows, req.session!.csrf));
  });
  post(
    "/templates",
    async (req, res) => {
      if (!req.file) throw new NotValid("Choose a Word (.docx) file or a PDF form.");
      const tid = await walled(req, (q, u) =>
        addTemplate(q, u, String(req.body.name ?? ""), req.body.kind as TemplateKind, req.file!.buffer),
      );
      flashTo(res, `/templates/${tid}`, "Template added. Check which field fills each blank.");
    },
    upload.single("file"),
  );
  get("/templates/:id", async (req, res) => {
    only(req.user!, "admin");
    const t = await walled(req, (q) => getTemplate(q, id(req.params.id)));
    await show(req, res, t.name, pages.templatePage(t, req.session!.csrf));
  });
  post("/templates/:id", async (req, res) => {
    const map: Record<string, string> = {};
    for (const [k, v] of Object.entries(req.body as Record<string, string>)) {
      const m = k.match(/^token(\d+)$/);
      if (m && req.body[`field${m[1]}`] && FIELDS[req.body[`field${m[1]}`]]) map[v] = req.body[`field${m[1]}`];
    }
    const tid = id(req.params.id);
    await walled(req, (q, u) => mapTemplate(q, u, tid, map));
    flashTo(res, `/templates/${tid}`, "Map saved.");
  });
  get("/team", async (req, res) => {
    only(req.user!, "admin");
    const rows = await walled(req, (q) =>
      q("SELECT id, name, email, role, credentials, removed_at FROM users ORDER BY removed_at NULLS FIRST, name"),
    );
    await show(req, res, "People", pages.teamPage(rows, req.user!, req.session!.csrf, MIN_PASSWORD));
  });
  post("/team", async (req, res) => {
    only(req.user!, "admin");
    const { name, email, role, credentials, password } = req.body as Record<string, string>;
    if (!name?.trim() || !/^\S+@\S+\.\S+$/.test(email ?? "")) throw new NotValid("A name and an email address are needed.");
    if (!["admin", "clinician", "staff"].includes(role)) throw new NotValid("Pick a role.");
    if ((password ?? "").length < MIN_PASSWORD) throw new NotValid(`The password needs at least ${MIN_PASSWORD} characters.`);
    const hash = await hashPassword(password);
    try {
      await walled(req, async (q, u) => {
        const row = (
          await q("INSERT INTO users (org_id, email, name, credentials, role, password_hash) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id", [
            u.orgId,
            email.trim().toLowerCase(),
            name.trim(),
            credentials?.trim() || null,
            role,
            hash,
          ])
        )[0];
        await audit(q, u, "add_user", { kind: "user", id: row.id }, role);
      });
    } catch (e) {
      if (String((e as { code?: string }).code) === "23505") throw new NotValid("That email address is already in use.");
      throw e;
    }
    flashTo(res, "/team", "Person added.");
  });
  post("/team/:id/remove", async (req, res) => {
    only(req.user!, "admin");
    const uid = id(req.params.id);
    if (uid === req.user!.id) throw new NotValid("You cannot remove yourself.");
    await walled(req, async (q, u) => {
      await q("UPDATE users SET removed_at = now() WHERE id = $1 AND removed_at IS NULL", [uid]);
      await audit(q, u, "remove_user", { kind: "user", id: uid });
    });
    flashTo(res, "/team", "Person removed. They can no longer sign in. What they signed stays on record.");
  });
  get("/settings", async (req, res) => {
    only(req.user!, "admin");
    const org = (
      await walled(req, (q) =>
        q(
          "SELECT name, address, phone, recording_policy, recording_keep_days, vocabulary, consent_reminder FROM orgs WHERE id = current_org_id()",
        ),
      )
    )[0];
    await show(req, res, "Settings", pages.settingsPage(org, req.session!.csrf, env.keepRecordings));
  });
  post("/settings/recordings", async (req, res) => {
    only(req.user!, "admin");
    const policy = String(req.body.policy);
    const days = policy === "days" ? Number(req.body.days) : null;
    if (!["never", "days", "keep"].includes(policy) || (policy === "days" && (!Number.isInteger(days) || days! < 1 || days! > 3650)))
      throw new NotValid("Pick a rule, and for a number of days give a whole number from 1 to 3650.");
    await walled(req, async (q, u) => {
      await q("UPDATE orgs SET recording_policy = $1, recording_keep_days = $2 WHERE id = current_org_id()", [policy, days]);
      await audit(q, u, "change_settings", undefined, `recordings: ${policy}${days ? ` ${days} days` : ""}`);
    });
    flashTo(res, "/settings", "Saved.");
  });
  post("/settings/consent", async (req, res) => {
    only(req.user!, "admin");
    const words = String(req.body.consent ?? "")
      .trim()
      .slice(0, 600);
    if (!words) throw new NotValid("Write the reminder your organisation wants shown beside the record button.");
    await walled(req, async (q, u) => {
      await q("UPDATE orgs SET consent_reminder = $1 WHERE id = current_org_id()", [words]);
      await audit(q, u, "change_settings", undefined, "recording reminder");
    });
    flashTo(res, "/settings", "Reminder saved.");
  });
  post("/settings/vocabulary", async (req, res) => {
    only(req.user!, "admin");
    const words = String(req.body.vocabulary ?? "")
      .replace(/\r/g, "")
      .split("\n")
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 500)
      .join("\n");
    await walled(req, async (q, u) => {
      await q("UPDATE orgs SET vocabulary = $1 WHERE id = current_org_id()", [words]);
      await audit(q, u, "change_settings", undefined, "word list");
    });
    flashTo(res, "/settings", "Word list saved.");
  });
  get("/formats", async (req, res) => {
    only(req.user!, "admin");
    const rows = await walled(req, (q) => q("SELECT id, label, sections FROM note_formats WHERE removed_at IS NULL ORDER BY label"));
    await show(req, res, "Note formats", pages.formatsPage(rows, req.session!.csrf));
  });
  post("/formats", async (req, res) => {
    only(req.user!, "admin");
    const def = parseFormat(String(req.body.label ?? ""), String(req.body.sections ?? ""));
    await walled(req, async (q, u) => {
      const row = (
        await q("INSERT INTO note_formats (org_id, label, sections, created_by) VALUES ($1, $2, ($3::text)::jsonb, $4) RETURNING id", [
          u.orgId,
          def.label,
          JSON.stringify(def.sections),
          u.id,
        ])
      )[0];
      await audit(q, u, "add_format", undefined, `${def.label} (${row.id})`);
    });
    flashTo(res, "/formats", "Format added. Clinicians can pick it when they draft a note.");
  });
  post("/formats/:id/remove", async (req, res) => {
    only(req.user!, "admin");
    await walled(req, async (q, u) => {
      const done = await q("UPDATE note_formats SET removed_at = now() WHERE id = $1 AND removed_at IS NULL RETURNING label", [
        id(req.params.id),
      ]);
      if (!done.length) throw new NotFound("That format was not found.");
      await audit(q, u, "remove_format", undefined, done[0].label);
    });
    flashTo(res, "/formats", "Format removed. Notes already drafted in it keep it.");
  });
  get("/model-use", async (req, res) => {
    only(req.user!, "admin");
    const rows = await walled(req, (q) =>
      q(
        "SELECT c.*, c.at::text AS at, u.name AS user_name FROM model_calls c JOIN users u ON u.id = c.user_id ORDER BY c.id DESC LIMIT 300",
      ),
    );
    await show(req, res, "Model use", pages.modelUsePage(rows, await allowance(db, req.user!.orgId), req.session!.csrf));
  });
  post("/model-use/limit", async (req, res) => {
    only(req.user!, "admin");
    const raw = String(req.body.limit ?? "").trim();
    const limit = raw === "" ? null : Number(raw);
    if (limit !== null && (!Number.isInteger(limit) || limit < 0))
      throw new NotValid("The limit is a whole number, or empty for no limit.");
    await walled(req, async (q, u) => {
      await q("UPDATE orgs SET monthly_model_call_limit = $1 WHERE id = current_org_id()", [limit]);
      await audit(q, u, "set_model_limit", undefined, limit === null ? "no limit" : `${limit} calls a month`);
    });
    flashTo(res, "/model-use", "Limit saved.");
  });
  get("/audit", async (req, res) => {
    only(req.user!, "admin");
    const rows = await walled(req, async (q, u) => {
      await audit(q, u, "view_audit");
      return q(
        "SELECT e.*, e.at::text AS at, u.name AS user_name FROM audit_events e LEFT JOIN users u ON u.id = e.user_id ORDER BY e.id DESC LIMIT 500",
      );
    });
    await show(req, res, "Audit trail", pages.auditPage(rows));
  });

  // ── Errors, said plainly ──
  app.use((req, res) => {
    res.status(404);
    show(req, res, "Not found", `<div class="card"><h1>Not found</h1><p><a href="/">Back to visits</a></p></div>`).catch(() => res.end());
  });
  app.use((err: Error & { status?: number; code?: string }, req: Request, res: Response, _next: NextFunction) => {
    const known =
      err instanceof Refused ||
      err instanceof NotValid ||
      err instanceof NotFound ||
      err instanceof CannotTranscribe ||
      err instanceof ModelDeclined ||
      err instanceof ModelUnreadable;
    const tooBig = err.code === "LIMIT_FILE_SIZE";
    // A refusal raised by a database guard (signed notes, approved documents) is a plain sentence written in the migration.
    const guard = err.code === "P0001";
    const status = known ? (err.status ?? 400) : tooBig ? 413 : guard ? 409 : 500;
    if (status === 500) console.error(safeErrorLine(req.method, req.route?.path ?? "(no route)", err));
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
      `<div class="card"><h1>Could not do that</h1><p class="flash bad">${esc(message)}</p><p><a href="/">Visits</a></p></div>`,
    ).catch(() => res.end());
  });
  return app;
}
