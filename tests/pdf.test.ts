/** PDF forms: the form's own fields are the blanks, each filled with a source, held for approval like any letter. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { visitId, world, within, type World } from "./helpers";
import { createApp } from "../server/app";
import { loadSecret } from "../server/auth";
import { DEMO_PASSWORD } from "../server/demo/seed";
import { getModel } from "../server/model";
import { signNote, storeDraft, type User } from "../server/notes";
import { getVisit } from "../server/visits";
import {
  addTemplate,
  approveDocument,
  createDocument,
  editField,
  exportDocument,
  getDocument,
  getTemplate,
  loadContext,
  mapTemplate,
  standardPdfMap,
} from "../server/paperwork";
import { fillPdf, isPdf, makePdfForm, pdfFields, readPdfFields } from "../server/pdfForms";
import { PDFDocument } from "pdf-lib";

let w: World, doc: User, staff: User, admin: User, noteId: number, form: Buffer;
const FIELDS = [
  { name: "PatientName", label: "Patient name" },
  { name: "date_of_birth", label: "Date of birth" },
  { name: "Member ID", label: "Member ID", maxLength: 12 },
  { name: "Insurer", label: "Health plan" },
  { name: "ServiceRequested", label: "Service requested" },
  { name: "ClinicalSummary", label: "Clinical summary", lines: 8 },
  { name: "ClinicianName", label: "Requesting clinician" },
  { name: "PayerCaseNumber", label: "Case number (payer use)" },
];

beforeAll(async () => {
  w = await world();
  doc = await w.user(w.orgA, "clinician");
  staff = await w.user(w.orgA, "staff");
  admin = await w.user(w.orgA, "admin");
  form = await makePdfForm("Made-up Health Plan: prior authorization request", FIELDS);
  // A tick box, to show that fields that are not text are left alone.
  const pdf = await PDFDocument.load(form);
  pdf.getForm().createCheckBox("Urgent").addToPage(pdf.getPage(0), { x: 50, y: 60, width: 14, height: 14 });
  form = Buffer.from(await pdf.save());
  const vid = await visitId(w, w.orgA, "knee");
  const visit = await within(w, w.orgA, (q) => getVisit(q, vid));
  noteId = (
    await within(w, w.orgA, async (q) => storeDraft(q, doc, visit, "soap", await getModel().draft(visit.transcript, "soap"), "test"))
  ).noteId;
  await within(w, w.orgA, (q) => signNote(q, doc, noteId, true));
});
afterAll(async () => {
  await w.db.close();
});

describe("a PDF form", () => {
  it("is read for its text fields; tick boxes are listed apart; a file with none is refused", async () => {
    expect(isPdf(form)).toBe(true);
    expect(await pdfFields(form)).toEqual({ text: FIELDS.map((f) => f.name), other: ["Urgent"] });
    const plain = Buffer.from(await (await PDFDocument.create()).save());
    await expect(within(w, w.orgA, (q) => addTemplate(q, admin, "No fields", "other", plain))).rejects.toThrow(/no text fields to fill/);
    await expect(within(w, w.orgA, (q) => addTemplate(q, admin, "Broken", "other", Buffer.from("%PDF-1.7 not really")))).rejects.toThrow(
      /could not be read/,
    );
  });

  it("is filled and read back: values land in their fields, long text keeps its lines, a length limit is respected, nothing else is touched", async () => {
    const { file: filled, tooLong } = await fillPdf(form, {
      PatientName: "Casey Brook (demo)",
      ClinicalSummary: "line one\nline two",
      "Member ID": "EX-000112-and-far-too-long",
      NotAField: "ignored",
    });
    // The form says "Member ID" allows 12 characters. The value is written whole, and the field is named for a person to check.
    expect(tooLong).toEqual([{ field: "Member ID", allowed: 12, length: 26 }]);
    expect(await readPdfFields(filled)).toMatchObject({
      PatientName: "Casey Brook (demo)",
      ClinicalSummary: "line one\nline two",
      "Member ID": "EX-000112-and-far-too-long",
      Insurer: "",
      PayerCaseNumber: "",
    });
    expect((await PDFDocument.load(filled)).getForm().getCheckBox("Urgent").isChecked()).toBe(false);
    expect((await fillPdf(form, { "Member ID": "EX-000112" })).tooLong).toEqual([]);
  });

  it("standard field names are mapped whatever their spelling; the rest are left for a person or for the admin to map", () => {
    expect(standardPdfMap(FIELDS.map((f) => f.name))).toEqual({
      PatientName: "patient.fullName",
      date_of_birth: "patient.dateOfBirth",
      "Member ID": "patient.memberId",
      Insurer: "patient.insurerName",
      ServiceRequested: "plan.priorAuth.service",
      ClinicalSummary: "note.clinicalSummary",
      ClinicianName: "clinician.name",
    });
  });
});

describe("a PDF form as a template", () => {
  let tid: number, did: number;
  it("is uploaded by an admin, shows its fields for mapping, and the map can be changed", async () => {
    tid = await within(w, w.orgA, (q) => addTemplate(q, admin, "Made-up plan PA form", "prior_authorization_letter", form));
    const t = await within(w, w.orgA, (q) => getTemplate(q, tid));
    expect(t).toMatchObject({ file_type: "pdf", untouched: ["Urgent"] });
    expect(t.tokens).toEqual(FIELDS.map((f) => f.name));
    expect(Object.keys(t.blank_map)).toHaveLength(7);
    await within(w, w.orgA, (q) => mapTemplate(q, admin, tid, { ...t.blank_map, ClinicianName: "clinician.name" }));
  });

  it("fills from the signed note with a source on every field; the unmapped field blocks approval until a person types it", async () => {
    did = await within(w, w.orgA, async (q) => createDocument(q, staff, await loadContext(q, noteId), tid));
    let d = await within(w, w.orgA, (q) => getDocument(q, did));
    expect(d.fileType).toBe("pdf");
    const by = Object.fromEntries(d.fields.map((f) => [f.token, f]));
    expect(by.PatientName).toMatchObject({ value: "Casey Brook (demo)", source: "record", source_ref: "patients.given_name, family_name" });
    expect(by.ServiceRequested).toMatchObject({ value: "MRI of the right knee without contrast", source: "note" });
    expect(by.ServiceRequested.source_words).toContain("Your insurer will need a prior authorization for that");
    expect(d.check).toMatchObject({ problems: 1, readyToApprove: false });
    expect(d.check.rows[0]).toMatchObject({ token: "PayerCaseNumber", state: "missing" });
    expect(d.text).toContain("ServiceRequested: MRI of the right knee without contrast");
    expect(d.text).toContain("PayerCaseNumber: (empty)");
    await expect(within(w, w.orgA, (q) => approveDocument(q, doc, did, true))).rejects.toThrow(/still blank/);
    await expect(within(w, w.orgA, (q) => exportDocument(q, staff, did))).rejects.toThrow(/has not approved/);
    await within(w, w.orgA, (q) => editField(q, staff, by.PayerCaseNumber.id, "not yet assigned"));
    // A value longer than a field allows is never cut: it is written whole and the page says so.
    await within(w, w.orgA, (q) => editField(q, staff, by["Member ID"].id, "EX-000112-with-a-long-suffix"));
    const long = await within(w, w.orgA, (q) => getDocument(q, did));
    expect(long.warnings).toEqual([
      '"Member ID" holds 28 characters and the form says that field allows 12. The whole value was written. Open the PDF and check that it fits on the page.',
    ]);
    expect((await readPdfFields(long.file))["Member ID"]).toBe("EX-000112-with-a-long-suffix");
    await within(w, w.orgA, (q) => editField(q, staff, by["Member ID"].id, "EX-000112"));
    d = await within(w, w.orgA, (q) => getDocument(q, did));
    expect(d.check.readyToApprove).toBe(true);
  });

  it("after a clinician approves, the download is the payer's own PDF with every field filled", async () => {
    await within(w, w.orgA, (q) => approveDocument(q, doc, did, true));
    const out = await within(w, w.orgA, (q) => exportDocument(q, staff, did));
    expect(out.fileName).toMatch(/^made-up-plan-pa-form-\d+\.pdf$/);
    expect(isPdf(out.file)).toBe(true);
    const got = await readPdfFields(out.file);
    expect(got).toMatchObject({
      PatientName: "Casey Brook (demo)",
      date_of_birth: "1971-09-30",
      "Member ID": "EX-000112",
      Insurer: "Example Health Plan",
      ServiceRequested: "MRI of the right knee without contrast",
      ClinicianName: "Dr. Robin Vale",
      PayerCaseNumber: "not yet assigned",
    });
    expect(got.ClinicalSummary.split("\n")).toHaveLength(9);
    expect(got.ClinicalSummary).toContain("Tender along the inner joint line.");
  });

  it("over HTTP: an admin uploads the PDF, and the approved document downloads as a PDF", async () => {
    await loadSecret(w.db);
    const server: Server = createApp(w.db).listen(0);
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const sign = async (email: string) => {
      const r = await fetch(`${base}/login`, {
        method: "POST",
        redirect: "manual",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ email, password: DEMO_PASSWORD }),
      });
      const cookie = (r.headers.get("set-cookie") ?? "").split(";")[0];
      return {
        cookie,
        csrf: (await (await fetch(`${base}/account`, { headers: { cookie } })).text()).match(/name="_csrf" value="([^"]+)"/)![1],
      };
    };
    const a = await sign("admin@harbor.demo");
    const body = new FormData();
    body.append("_csrf", a.csrf);
    body.append("name", "Uploaded PA form");
    body.append("kind", "prior_authorization_letter");
    body.append("file", new Blob([new Uint8Array(form)], { type: "application/pdf" }), "form.pdf");
    const up = await fetch(`${base}/templates`, { method: "POST", redirect: "manual", headers: { cookie: a.cookie }, body });
    expect(up.status).toBe(302);
    const page = await (await fetch(base + up.headers.get("location")!.split("?")[0], { headers: { cookie: a.cookie } })).text();
    expect(page).toContain("<code>ServiceRequested</code>");
    expect(page).toContain("tick boxes or choices that Scribe does not fill: Urgent.");
    expect(await (await fetch(`${base}/templates`, { headers: { cookie: a.cookie } })).text()).toContain("PDF form");
    const s = await sign("staff@harbor.demo");
    const file = await fetch(`${base}/documents/${did}/download`, { headers: { cookie: s.cookie } });
    expect([file.status, file.headers.get("content-type")]).toEqual([200, "application/pdf"]);
    expect(await (await fetch(`${base}/documents/${did}`, { headers: { cookie: s.cookie } })).text()).toContain("Download PDF");
    await new Promise((r) => server.close(r));
  });
});
