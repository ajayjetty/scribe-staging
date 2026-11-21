/**
 * A document's text as a plain PDF: for sending a Word letter to someone who wants a PDF. The layout is simple
 * (the text, wrapped, page after page); the organisation's own letterhead lives in the Word file.
 */
import { PDFDocument, StandardFonts } from "pdf-lib";

export async function textToPdf(title: string, text: string): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const size = 11,
    lead = 15,
    left = 72,
    top = 720,
    bottom = 72,
    width = 612 - 2 * left;
  // The built-in font knows Western letters only. Anything else is written as "?", counted, and said at the end of the PDF.
  let undrawn = 0;
  const safe = (s: string): string =>
    [...s.replace(/\t/g, "    ")]
      .map((ch) => {
        try {
          font.encodeText(ch);
          return ch;
        } catch {
          undrawn++;
          return "?";
        }
      })
      .join("");
  let page = pdf.addPage([612, 792]),
    y = top;
  const put = (line: string): void => {
    if (y < bottom) {
      page = pdf.addPage([612, 792]);
      y = top;
    }
    if (line) page.drawText(line, { x: left, y, size, font });
    y -= lead;
  };
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of safe(para).split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (line && font.widthOfTextAtSize(next, size) > width) {
        put(line);
        line = word;
      } else line = next;
    }
    put(line);
  }
  if (undrawn) {
    put("");
    put(
      `Note: ${undrawn} character${undrawn === 1 ? "" : "s"} could not be drawn in this plain PDF and ${undrawn === 1 ? "is" : "are"} shown as "?".`,
    );
    put("The Word file of this document is complete.");
  }
  return Buffer.from(await pdf.save());
}
