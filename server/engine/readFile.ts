/**
 * Reading the text out of an uploaded file: PDF, Word (.docx) or plain text.
 * Cut down from the OpenJetty engine (MIT), server/documents.ts. See server/engine/README.md.
 * A file that cannot be read is refused with a plain sentence, never with a library's own error.
 */
import { PDFParse } from "pdf-parse";
import { wordText } from "./docx";
import { changesSection, trackedChanges } from "./redline";

export const MAX_FILE_MB = 20;

const extOf = (fileName: string): string => (fileName.split(".").pop() ?? "").toLowerCase();

function looksLikePlainText(buffer: Buffer): boolean {
  const head = buffer.subarray(0, 4096);
  if (!head.length) return false;
  let odd = 0;
  for (const b of head) if (b === 0 || b < 9 || (b > 13 && b < 32)) odd++;
  return odd / head.length < 0.02;
}

export async function extractText(fileName: string, mimeType: string | undefined, buffer: Buffer): Promise<string> {
  return (await extractRaw(fileName, mimeType, buffer)).replace(/\u0000/g, "");
}

async function extractRaw(fileName: string, mimeType: string | undefined, buffer: Buffer): Promise<string> {
  const ext = extOf(fileName);
  if (mimeType === "application/pdf" || ext === "pdf") {
    const hasPdfHeader = buffer.subarray(0, 1024).toString("latin1").includes("%PDF-");
    if (!hasPdfHeader && looksLikePlainText(buffer)) return buffer.toString("utf8").trim();
    try {
      const parser = new PDFParse({ data: buffer });
      const result = await parser.getText();
      const text = (result.text || "").replace(/\n{3,}/g, "\n\n").trim();
      if (!text) throw new Error("empty");
      return text;
    } catch {
      throw new Error(
        hasPdfHeader
          ? `"${fileName}" could not be read. It may be a scanned page with no text, or damaged. Paste the transcript instead.`
          : `"${fileName}" has a .pdf name but is not a readable PDF. If it is text, save it as .txt and upload it again.`,
      );
    }
  }
  if (ext === "docx" || mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
    try {
      const value = wordText(buffer, "stored");
      const changes = changesSection(trackedChanges(buffer));
      return [(value || "").replace(/\n{3,}/g, "\n\n").trim(), changes].filter(Boolean).join("\n\n");
    } catch {
      throw new Error(`"${fileName}" could not be read: the Word file seems damaged. Save it again from Word and upload that.`);
    }
  }
  if (ext === "doc") throw new Error(`"${fileName}" is an older Word file (.doc), which cannot be read. Save it as .docx and upload that.`);
  if (mimeType?.startsWith("text/") || ["txt", "md", "vtt", "srt"].includes(ext)) return buffer.toString("utf8").trim();
  throw new Error(`"${fileName}" is not a file type Scribe reads. Upload a .txt, .docx or .pdf file, or paste the transcript.`);
}
