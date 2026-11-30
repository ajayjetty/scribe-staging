/** Task 46: word error rate, and a run over a folder of recordings. */
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { wordErrors } from "../eval/wer";
import { runAudioEval, spoken } from "../scripts/eval-audio";
import { CannotTranscribe, type Transcriber } from "../server/transcribe";

describe("word error rate", () => {
  it("counts a wrong word, a missing word and an added word, and ignores case and punctuation", () => {
    expect(wordErrors("Take ten milligrams a day.", "take TEN milligrams a day")).toEqual({ words: 5, wrong: 0, rate: 0 });
    expect(wordErrors("take ten milligrams a day", "take two milligrams a day").wrong).toBe(1);
    expect(wordErrors("take ten milligrams a day", "take milligrams a day").wrong).toBe(1);
    expect(wordErrors("take ten milligrams a day", "take ten milligrams twice a day").wrong).toBe(1);
    expect(wordErrors("a1c is 7.1 percent", "a1c is 71 percent").wrong).toBe(1); // a figure that moved is wrong
    expect(wordErrors("one two three four", "").rate).toBe(1);
    expect(wordErrors("", "words nobody said").rate).toBe(1);
  });

  it("is added up over a folder; one that fails, or has no words beside it, is counted apart and never as a score", async () => {
    const dir = mkdtempSync(join(tmpdir(), "scribe-audio-"));
    for (const n of ["good", "bad", "broken"]) {
      writeFileSync(join(dir, `${n}.wav`), n);
      writeFileSync(join(dir, `${n}.txt`), "one two three four");
    }
    writeFileSync(join(dir, "alone.wav"), "x");
    const tr: Transcriber = {
      name: "made up",
      leavesServer: false,
      async transcribe(audio) {
        if (audio.toString() === "broken") throw new CannotTranscribe("made up failure");
        return { text: audio.toString() === "good" ? "One two three four." : "one two five" };
      },
    };
    const r = await runAudioEval(dir, tr);
    expect([r.done, r.notDone]).toEqual([2, 2]);
    expect(r.table).toContain("| good.wav | 4 | 0 | 0.0% |");
    expect(r.table).toContain("| bad.wav | 4 | 2 | 50.0% |");
    expect(r.table).toContain("| broken.wav | | | not transcribed |");
    expect(r.table).toContain("| alone.wav | | | no .txt beside it |");
    expect(r.table).toContain("| **all 2** | 8 | 2 | 25.0% |");
    expect((await runAudioEval(join(dir, "none"), tr)).table).toContain("nothing measured");
  });

  it("a visit is read aloud without its speaker labels", () => {
    expect(spoken("Clinician: Hello: how are you?\nPatient: Fine.")).toBe("Hello: how are you?\nFine.");
  });
});
