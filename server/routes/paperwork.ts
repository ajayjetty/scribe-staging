/** Documents made from a signed note, their approval and download, and billing code suggestions. */
import { audit } from "../audit";
import { Refused } from "../approvals";
import { catalog, codeSourceLines, decideCode, storeSuggestions } from "../codes";
import { getModel } from "../model";
import { getNote } from "../notes";
import { textToPdf } from "../pdfText";
import {
  approveDocument,
  createCalledFor,
  createDocument,
  editField,
  exportDocument,
  getDocument,
  getTemplate,
  loadContext,
  plainSourceLines,
  secondApproveDocument,
} from "../paperwork";
import { logged } from "../modelCalls";
import { addRecipient, listRecipients, removeRecipient } from "../recipients";
import * as pages from "../views/pages";
import { id, type Routes } from "./context";

export function register(c: Routes): void {
  const { db, get, post, walled, show, flashTo, only, backToNote } = c;
  // ── Paperwork ──
  post("/notes/:id/documents", async (req, res) => {
    only(req.user!, "clinician", "staff");
    const nid = id(req.params.id),
      tid = id(req.body.templateId),
      rid = req.body.recipientId ? id(req.body.recipientId) : undefined;
    const { ctx, needsPlain } = await walled(req, async (q) => {
      const t = await getTemplate(q, tid);
      return {
        ctx: await loadContext(q, nid, rid),
        needsPlain: Object.values(t.blank_map as Record<string, string>).includes("summary.plain"),
      };
    });
    if (ctx.full.note.status !== "signed") throw new Refused("A document can only be made from the current signed note.", 409);
    if (needsPlain) {
      const lines = plainSourceLines(ctx.full);
      ctx.plain = await logged(db, req.user!, getModel(), "plain", lines.join("\n").length, () => getModel().plain(lines));
    }
    const did = await walled(req, async (q, u) => createDocument(q, u, { ...(await loadContext(q, nid, rid)), plain: ctx.plain }, tid));
    flashTo(res, `/documents/${did}`, "Document filled. Check each blank and its source.");
  });
  post("/notes/:id/documents/all", async (req, res) => {
    only(req.user!, "clinician", "staff");
    const nid = id(req.params.id);
    const first = await walled(req, (q) => loadContext(q, nid));
    if (first.full.note.status !== "signed") throw new Refused("A document can only be made from the current signed note.", 409);
    const lines = plainSourceLines(first.full);
    const plain = await logged(db, req.user!, getModel(), "plain", lines.join("\n").length, () => getModel().plain(lines));
    const { made, noTemplate } = await walled(req, async (q, u) => createCalledFor(q, u, { ...(await loadContext(q, nid)), plain }));
    const missing = noTemplate.length ? ` No template is loaded for: ${noTemplate.join(", ")}. An admin can add one under Templates.` : "";
    await backToNote(
      req,
      res,
      nid,
      (made.length
        ? `Filled ${made.length} document${made.length === 1 ? "" : "s"}: ${made.map((m) => m.title).join(", ")}. Each still needs a clinician's approval.`
        : "Every document this note calls for that has a template is already made.") + missing,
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
  post("/documents/:id/approve-second", async (req, res) => {
    const did = id(req.params.id);
    await walled(req, (q, u) => secondApproveDocument(q, u, did, req.body.yes === "1"));
    flashTo(res, `/documents/${did}`, "Second approval recorded. The document can now be downloaded.");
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

  // ── Who letters go to ──
  get("/recipients", async (req, res) => {
    const rows = await walled(req, (q) => listRecipients(q));
    await show(req, res, "Recipients", pages.recipientsPage(rows, req.user!, req.session!.csrf));
  });
  post("/recipients", async (req, res) => {
    await walled(req, (q, u) => addRecipient(q, u, req.body));
    flashTo(res, "/recipients", "Recipient added.");
  });
  post("/recipients/:id/remove", async (req, res) => {
    await walled(req, (q, u) => removeRecipient(q, u, id(req.params.id)));
    flashTo(res, "/recipients", "Recipient removed. Letters already made keep what they say.");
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
}
