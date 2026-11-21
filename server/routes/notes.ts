/** The note: drafting, editing lines and typed facts, signing, corrections, print and export. */
import { audit } from "../audit";
import { Refused } from "../approvals";
import { formatOf, FORMATS, NOTE_FORMATS, NotFound, NotValid, type FormatDef, type NoteFormat } from "../kinds";
import { getVisit } from "../visits";
import { getModel } from "../model";
import {
  addFact,
  addItem,
  amendNote,
  changesOf,
  replaceSection,
  editFact,
  editItem,
  exportNote,
  FACT_KINDS,
  getNote,
  removeFact,
  removeItem,
  signNote,
  storeDraft,
  type FactKind,
  REMOVABLE,
  restore,
  type Removable,
} from "../notes";
import { logged } from "../modelCalls";
import * as pages from "../views/pages";
import { id, type Routes } from "./context";

const factKind = (v: string): FactKind => {
  if (!(FACT_KINDS as readonly string[]).includes(v)) throw new NotFound("Not found.");
  return v as FactKind;
};

export function register(c: Routes): void {
  const { db, get, post, walled, show, flashTo, only, backToNote } = c;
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
      `Draft ready. ${r.untraced ? `${r.untraced} line${r.untraced === 1 ? "" : "s"} could not be found in the transcript and ${r.untraced === 1 ? "is" : "are"} marked.` : "Every line was found in the transcript."}${r.leftOut ? ` ${r.leftOut} typed fact${r.leftOut === 1 ? "" : "s"} did not fit and ${r.leftOut === 1 ? "was" : "were"} left out.` : ""}${r.misfiled ? ` ${r.misfiled} line${r.misfiled === 1 ? "" : "s"} named a section this format does not have and ${r.misfiled === 1 ? "was" : "were"} placed under the first section: check where ${r.misfiled === 1 ? "it belongs" : "they belong"}.` : ""} Review it before signing.`,
    );
  });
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
  post("/restore/:what/:id", async (req, res) => {
    const what = req.params.what as Removable;
    if (!Object.hasOwn(REMOVABLE, what)) throw new NotFound("Not found.");
    await backToNote(req, res, await walled(req, (q, u) => restore(q, u, what, id(req.params.id))), "Put back.");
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
}
