/**
 * PDF FORMS. A payer's or an agency's PDF form already has named fields. Those fields are the blanks:
 * each is mapped to a Scribe field and filled from the signed note or the record, exactly as the blanks
 * of a Word template are. Only text fields are filled; tick boxes and choices are left for a person.
 */
import { PDFDocument, PDFTextField } from "pdf-lib";

export const isPdf = (bytes: Buffer): boolean => bytes.subarray(0, 1024).toString("latin1").includes("%PDF-");

/** The names of a PDF form's text fields, in the form's own order, and the fields of other kinds that are left alone. */
export async function pdfFields(bytes: Buffer): Promise<{ text: string[]; other: string[] }> {
  const pdf = await PDFDocument.load(bytes);
  const text: string[] = [],
    other: string[] = [];
  for (const f of pdf.getForm().getFields()) (f instanceof PDFTextField ? text : other).push(f.getName());
  return { text, other };
}

export type TooLong = { field: string; allowed: number; length: number };

/**
 * Fill the named text fields and hand back the PDF. A field with no value is left empty, never guessed.
 * A value longer than the form says the field allows is written whole: the field's limit is lifted, never
 * used to cut the value, and the field is named in `tooLong` so a person can check that it still fits on the page.
 */
export async function fillPdf(bytes: Buffer, values: Record<string, string>): Promise<{ file: Buffer; tooLong: TooLong[] }> {
  const pdf = await PDFDocument.load(bytes);
  const tooLong: TooLong[] = [];
  for (const f of pdf.getForm().getFields()) {
    if (!(f instanceof PDFTextField)) continue;
    const v = values[f.getName()];
    if (v == null) continue;
    if (v.includes("\n")) f.enableMultiline();
    const max = f.getMaxLength();
    if (max != null && v.length > max) {
      tooLong.push({ field: f.getName(), allowed: max, length: v.length });
      f.setMaxLength(undefined);
    }
    f.setText(v);
  }
  return { file: Buffer.from(await pdf.save()), tooLong };
}

/** What the filled text fields of a PDF hold now, by field name. Used to read a filled form back. */
export async function readPdfFields(bytes: Buffer): Promise<Record<string, string>> {
  const pdf = await PDFDocument.load(bytes);
  const out: Record<string, string> = {};
  for (const f of pdf.getForm().getFields()) if (f instanceof PDFTextField) out[f.getName()] = f.getText() ?? "";
  return out;
}

/** A made-up PDF form for tests and demos: a title and one labelled text field per name. */
export async function makePdfForm(
  title: string,
  fields: Array<{ name: string; label: string; lines?: number; maxLength?: number }>,
): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([612, 792]);
  const form = pdf.getForm();
  page.drawText(title, { x: 50, y: 740, size: 16 });
  let y = 700;
  for (const f of fields) {
    const h = 18 * (f.lines ?? 1);
    page.drawText(f.label, { x: 50, y, size: 10 });
    const field = form.createTextField(f.name);
    if (f.maxLength) field.setMaxLength(f.maxLength);
    if ((f.lines ?? 1) > 1) field.enableMultiline();
    field.addToPage(page, { x: 200, y: y - h + 12, width: 360, height: h });
    y -= h + 14;
  }
  return Buffer.from(await pdf.save());
}
