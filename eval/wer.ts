/** Word error rate: how many words a transcript got wrong against the words known to be in the recording. Pure. */

/** Words as they are compared: lower case, without punctuation. Figures stay as written. A format rule, not a reading. */
const wordsOf = (text: string): string[] =>
  text
    .toLowerCase()
    .replace(/[’]/g, "'")
    .split(/[^a-z0-9'.%/]+/)
    .map((w) => w.replace(/^['.]+|['.]+$/g, ""))
    .filter(Boolean);

export type Wer = { words: number; wrong: number; rate: number };

/** The fewest words to change, add or drop to turn what was heard into what was said. */
export function wordErrors(said: string, heard: string): Wer {
  const a = wordsOf(said),
    b = wordsOf(heard);
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  const wrong = row[b.length];
  return { words: a.length, wrong, rate: a.length ? wrong / a.length : b.length ? 1 : 0 };
}
