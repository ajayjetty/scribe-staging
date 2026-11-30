/** Patients and visits: lists, new visits (typed, file, captions or a recording), details, speakers, and the visit page. */
import { raw } from "express";
import { env } from "../env";
import { audit, changed } from "../audit";
import { Refused } from "../approvals";
import { suggestionsOf } from "../codes";
import { extractText, MAX_FILE_MB } from "../engine/readFile";
import { NotFound, NotValid, parseKind } from "../kinds";
import { renameSpeakers, speakersOf } from "../speakers";
import { getNote, notesOfVisit, removedFrom } from "../notes";
import { listRecipients } from "../recipients";
import { saveRecording } from "../recordings";
import { createPatient, createVisit, editVisit, getVisit, setClinicianLabel, setTranscriptMarks, updatePatient } from "../visits";
import { documentsCalledFor, TEMPLATE_KIND_LABEL } from "../paperwork";
import { DEMO_RECORDING_KEYS } from "../demo/recordings";
import { getTranscriber, inTurn, isAudio, transcriptionsWaiting } from "../transcribe";
import { applyVocabulary, isCaptionFile, marksFromSegments, readCaptions, type Mark } from "../transcribe/captions";
import { addPart, beginUpload, emptyUpload, PART_BYTES, wholeUpload } from "../uploads";
import * as pages from "../views/pages";
import { id, type Routes } from "./context";

export function register(c: Routes): void {
  const { get, post, walled, show, flashTo, only, uploadVisit } = c;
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
      const patientId = await createPatient(q, u.orgId, parseKind("patient", req.body));
      await audit(q, u, "create_patient", { kind: "patient", id: patientId });
      return patientId;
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
      const before = (await q("SELECT *, date_of_birth::text AS date_of_birth FROM patients WHERE id = $1", [pid]))[0];
      const cols = parseKind("patient", req.body);
      const names = Object.keys(cols);
      if (!(await updatePatient(q, pid, cols))) throw new NotFound("That patient was not found.");
      await audit(q, u, "edit_patient", { kind: "patient", id: pid }, undefined, changed(before, cols, names));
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
    const done = await walled(req, async (q, u) => {
      if (u.role === "admin") throw new Refused("You may not do this.");
      const visit = await getVisit(q, vid);
      if ((await q("SELECT 1 FROM notes WHERE visit_id = $1 AND status <> 'draft'", [vid])).length)
        throw new Refused("This visit has a signed note. Its speakers can no longer be changed.", 409);
      const names = Object.fromEntries(
        Object.entries(req.body as Record<string, string>)
          .filter(([k]) => k.startsWith("speaker:"))
          .map(([k, v]) => [k.slice(8), String(v)]),
      );
      const long = Object.values(names).find((n) => n.trim().length > 40);
      if (long) throw new NotValid(`"${long.trim()}" is longer than 40 characters. Use a shorter name for the speaker.`);
      const renamed = renameSpeakers(visit.transcript, names);
      if (renamed.text !== visit.transcript) {
        await editVisit(q, u, vid, {
          clinicianId: visit.clinician_id,
          visitDate: visit.visit_date,
          visitType: visit.visit_type,
          reason: visit.reason ?? "",
          transcript: renamed.text,
        });
        if (visit.transcript_marks) await setTranscriptMarks(q, vid, renamed.moved(visit.transcript_marks));
      }
      // Who the clinician is: a person's choice among the labels the transcript really has. Stored, never guessed.
      const asked = String(req.body.clinician ?? "").trim();
      const chosen = asked ? names[asked]?.trim() || asked : "";
      const labels = speakersOf(renamed.text).map((sp) => sp.label);
      if (chosen && !labels.includes(chosen)) throw new NotValid("Pick the clinician from the speakers in this transcript.");
      const label = chosen || null;
      const changedLabel = label !== (visit.clinician_label ?? null);
      if (changedLabel) {
        await setClinicianLabel(q, vid, label);
        await audit(
          q,
          u,
          "edit_visit",
          { kind: "visit", id: vid },
          label ? `the clinician is the speaker labelled ${label}` : "which speaker is the clinician: not said",
          [{ field: "clinician_label", before: visit.clinician_label ?? null, after: label }],
        );
      }
      return { lines: renamed.text === visit.transcript ? 0 : renamed.lines, changedLabel };
    });
    flashTo(
      res,
      `/visits/${vid}`,
      done.lines
        ? `Speakers renamed on ${done.lines} line${done.lines === 1 ? "" : "s"}.`
        : done.changedLabel
          ? "Saved."
          : "Nothing was changed.",
    );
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
  // ── A recording in parts ──
  post("/uploads", async (req, res) => {
    res.json(await walled(req, (q, u) => beginUpload(q, u, req.body)));
  });
  post(
    "/uploads/:id/parts",
    async (req, res) => {
      const uid = id(req.params.id);
      const bytes = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      res.json(await walled(req, (q, u) => addPart(q, u, uid, Number(req.query.start ?? NaN), bytes)));
    },
    raw({ type: "application/octet-stream", limit: PART_BYTES }),
  );
  post(
    "/visits",
    async (req, res) => {
      only(req.user!, "clinician", "staff");
      let transcript = String(req.body.transcript ?? "").trim();
      let source = "typed";
      let transcribedBy: string | null = null;
      const uploadId = req.body.uploadId ? id(req.body.uploadId) : null;
      const file = uploadId ? await walled(req, (q, u) => wholeUpload(q, u, uploadId)) : req.file;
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
        const visitId = await createVisit(q, {
          orgId: u.orgId,
          cols,
          source: source as "typed" | "file" | "audio",
          transcribedBy,
          kind: req.body.transcriptKind === "dictation" ? "dictation" : "conversation",
          marks,
          createdBy: u.id,
        });
        if (audio && keep) {
          await saveRecording(q, {
            orgId: u.orgId,
            visitId,
            fileName: audio.originalname,
            mimeType: audio.mimetype,
            bytes: audio.buffer,
            transcribedBy: transcribedBy ?? "",
          });
        }
        await audit(
          q,
          u,
          "create_visit",
          { kind: "visit", id: visitId },
          `transcript ${source}${transcribedBy ? `, transcribed by ${transcribedBy}, recording ${keep ? "kept" : "not kept"}${vocabularyNote}` : ""}`,
        );
        if (uploadId) await emptyUpload(q, uploadId);
        return visitId;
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
        recipients: await listRecipients(q),
        codes: full ? await suggestionsOf(q, full.note.id) : [],
        clinicians: await q("SELECT id, name FROM users WHERE role = 'clinician' AND removed_at IS NULL ORDER BY name"),
        customFormats: await q("SELECT id, label FROM note_formats WHERE removed_at IS NULL ORDER BY label"),
        hasRecording: (await q("SELECT 1 FROM recordings WHERE visit_id = $1 LIMIT 1", [vid])).length > 0,
        removed: full && full.note.status === "draft" ? await removedFrom(q, full.note.id) : [],
        calledFor:
          full && full.note.status === "signed"
            ? documentsCalledFor(full).map((c) => ({ label: TEMPLATE_KIND_LABEL[c.kind], why: c.why }))
            : [],
      };
    });
    await show(req, res, "Visit", pages.visitPage({ ...data, user: req.user!, csrf: req.session!.csrf }));
  });
}
