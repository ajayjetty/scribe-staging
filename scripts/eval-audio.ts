/**
 * Measure the configured transcriber on made-up recordings:  npm run eval:audio
 *
 * Reads eval/audio/: each recording (wav, mp3, m4a...) beside a .txt file holding the words said in it. The folder
 * is not tracked by git. On a Mac, `npm run eval:audio -- --make 8` first makes one recording of each kind of
 * evaluation visit with the system's own synthetic voices. Nobody's voice is recorded and nothing is downloaded.
 *
 * Prints a table and writes it to eval/results/audio-<transcriber>.md. A recording that could not be transcribed is
 * counted apart, never as a score. Synthetic voices are clear and unhurried: a good score here is a floor.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { EVAL_VISITS } from "../eval/visits";
import { wordErrors } from "../eval/wer";
import { getTranscriber, isAudio, type Transcriber } from "../server/transcribe";

const DIR = "eval/audio";

/** The words of a visit without the speaker labels, which nobody says aloud. */
export const spoken = (transcript: string): string =>
  transcript
    .split("\n")
    .map((l) => l.slice(l.indexOf(":") + 1).trim())
    .join("\n");

function make(count: number): void {
  mkdirSync(DIR, { recursive: true });
  const firsts = EVAL_VISITS.filter((v) => v.id.endsWith("-1")).slice(0, count);
  for (const v of firsts) {
    const base = path.join(DIR, v.id);
    writeFileSync(`${base}.txt`, `${spoken(v.transcript)}\n`);
    execFileSync("say", ["-o", `${base}.wav`, "--data-format=LEI16@16000", "-f", `${base}.txt`]);
    console.log(`made ${base}.wav`);
  }
}

export async function runAudioEval(dir: string, tr: Transcriber): Promise<{ table: string; done: number; notDone: number }> {
  const files = existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => isAudio(f))
        .sort()
    : [];
  const rows: string[] = [];
  let words = 0,
    wrong = 0,
    done = 0,
    notDone = 0;
  for (const f of files) {
    const text = path.join(dir, f.replace(/\.[^.]+$/, ".txt"));
    if (!existsSync(text)) {
      rows.push(`| ${f} | | | no .txt beside it |`);
      notDone++;
      continue;
    }
    try {
      const heard = await tr.transcribe(readFileSync(path.join(dir, f)), f);
      const r = wordErrors(readFileSync(text, "utf8"), heard.text);
      words += r.words;
      wrong += r.wrong;
      done++;
      rows.push(`| ${f} | ${r.words} | ${r.wrong} | ${(100 * r.rate).toFixed(1)}% |`);
    } catch {
      notDone++;
      rows.push(`| ${f} | | | not transcribed |`);
    }
  }
  const total = done ? `${((100 * wrong) / words).toFixed(1)}%` : "nothing measured";
  return {
    table: [
      "| Recording | Words said | Words wrong | Word error rate |",
      "|---|---|---|---|",
      ...rows,
      `| **all ${done}** | ${words} | ${wrong} | ${total} |`,
    ].join("\n"),
    done,
    notDone,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  if (process.argv[2] === "--make") make(Number(process.argv[3] ?? 8));
  const tr = getTranscriber();
  const { table, done, notDone } = await runAudioEval(DIR, tr);
  console.log(`${tr.name}\n\n${table}\n\n${done} measured, ${notDone} not.`);
  if (!done) {
    console.log(
      `Nothing was measured. Put recordings in ${DIR} (or use --make 8 on a Mac), and set a transcriber in .env (TRANSCRIBE_PROVIDER).`,
    );
    process.exit(1);
  }
  const name = tr.name.replace(/[^A-Za-z0-9.-]+/g, "-").toLowerCase();
  writeFileSync(
    `eval/results/audio-${name}.md`,
    `# Word error rate: ${tr.name}\n\nMade-up visits read by synthetic voices.\n\n${table}\n\n${done} measured, ${notDone} not.\n`,
  );
}
