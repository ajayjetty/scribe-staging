/**
 * A RECORDING IN PARTS: the one place that writes `uploads` and `upload_parts`.
 *
 * The browser says how long the recording is and its SHA-256, then sends it part by part, in order. After a dropped
 * connection it asks how much arrived and goes on from there. The whole is used only when every byte is there and the
 * SHA-256 matches. Only the person who began an upload can go on with it or use it.
 */
import { createHash } from "node:crypto";
import type { Db, Q, Row } from "./db";
import { Refused } from "./approvals";
import { NotFound, NotValid } from "./kinds";
import type { User } from "./notes";
import { isAudio, MAX_AUDIO_MB } from "./transcribe";

export const PART_BYTES = 1024 * 1024;

const receivedOf = async (q: Q, id: number): Promise<number> =>
  Number((await q("SELECT coalesce(sum(length), 0) AS n FROM upload_parts WHERE upload_id = $1", [id]))[0].n);

async function mine(q: Q, user: User, id: number): Promise<Row> {
  const u = (await q("SELECT * FROM uploads WHERE id = $1 AND created_by = $2 AND emptied_at IS NULL", [id, user.id]))[0];
  if (!u) throw new NotFound("That upload was not found, or is finished.");
  return u;
}

/** Begin an upload, or go on with the same recording this person already began. Says how many bytes are here. */
export async function beginUpload(
  q: Q,
  user: User,
  input: Record<string, unknown>,
): Promise<{ id: number; received: number; part: number }> {
  if (user.role === "admin") throw new Refused("You may not do this.");
  const name = String(input.name ?? "").trim(),
    mime = String(input.mime ?? "").trim(),
    size = Number(input.size),
    sha = String(input.sha256 ?? "");
  if (!name || name.length > 200 || !isAudio(name, mime)) throw new NotValid("Only a recording can be uploaded in parts.");
  if (!Number.isInteger(size) || size < 1) throw new NotValid("The size of the recording is needed.");
  if (size > MAX_AUDIO_MB * 1024 * 1024) throw new NotValid(`That recording is larger than ${MAX_AUDIO_MB} MB.`);
  if (!/^[0-9a-f]{64}$/.test(sha)) throw new NotValid("The fingerprint of the recording is needed.");
  const begun = (
    await q(
      "SELECT id FROM uploads WHERE created_by = $1 AND sha256 = $2 AND total_bytes = $3 AND emptied_at IS NULL ORDER BY id DESC LIMIT 1",
      [user.id, sha, size],
    )
  )[0];
  if (begun) return { id: begun.id, received: await receivedOf(q, begun.id), part: PART_BYTES };
  const id = (
    await q("INSERT INTO uploads (org_id, created_by, file_name, mime_type, total_bytes, sha256) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id", [
      user.orgId,
      user.id,
      name,
      mime || "application/octet-stream",
      size,
      sha,
    ])
  )[0].id as number;
  return { id, received: 0, part: PART_BYTES };
}

/** Keep one part. It must start where the last one ended; one that already arrived is not kept twice. */
export async function addPart(q: Q, user: User, id: number, start: number, bytes: Buffer): Promise<{ received: number }> {
  const u = await mine(q, user, id);
  await q("SELECT 1 FROM uploads WHERE id = $1 FOR UPDATE", [id]); // two parts at once wait for each other
  const received = await receivedOf(q, id);
  if (!bytes.length || bytes.length > PART_BYTES) throw new NotValid("A part of a recording is between 1 byte and 1 MB.");
  if (!Number.isInteger(start) || start > received || start < 0 || start + bytes.length > u.total_bytes)
    throw new NotValid("That part does not follow the one before it.");
  if (start < received) return { received };
  await q("INSERT INTO upload_parts (org_id, upload_id, start_byte, length, bytes) VALUES ($1,$2,$3,$4,$5)", [
    user.orgId,
    id,
    start,
    bytes.length,
    bytes,
  ]);
  return { received: received + bytes.length };
}

/** The whole recording, when every byte is here and it is the one that was promised. */
export async function wholeUpload(
  q: Q,
  user: User,
  id: number,
): Promise<{ originalname: string; mimetype: string; buffer: Buffer; size: number }> {
  const u = await mine(q, user, id);
  const parts = await q("SELECT bytes FROM upload_parts WHERE upload_id = $1 ORDER BY start_byte", [id]);
  const buffer = Buffer.concat(parts.map((p) => Buffer.from(p.bytes)));
  if (buffer.length !== u.total_bytes) throw new NotValid("The recording has not all arrived yet. Go on with the upload.");
  if (createHash("sha256").update(buffer).digest("hex") !== u.sha256)
    throw new NotValid("The recording that arrived is not the one that was sent. Upload it again.");
  return { originalname: u.file_name, mimetype: u.mime_type, buffer, size: buffer.length };
}

/** The visit is saved: the audio leaves the upload. Whether a recording is kept is the organisation's own rule. */
export async function emptyUpload(q: Q, id: number): Promise<void> {
  await q("UPDATE upload_parts SET bytes = ''::bytea WHERE upload_id = $1", [id]);
  await q("UPDATE uploads SET emptied_at = now() WHERE id = $1", [id]);
}

/** Empties uploads nobody finished within a day. Runs across organisations as the app's own login. */
export async function emptyOldUploads(db: Db): Promise<number> {
  return db.tx(async (q) => {
    const old = await q(
      "UPDATE uploads SET emptied_at = now() WHERE emptied_at IS NULL AND created_at < now() - interval '1 day' RETURNING id",
    );
    for (const u of old) await q("UPDATE upload_parts SET bytes = ''::bytea WHERE upload_id = $1", [u.id]);
    return old.length;
  });
}
