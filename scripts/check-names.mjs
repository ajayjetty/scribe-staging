// H4: NO REAL CUSTOMER, PERSON, ADDRESS, PHONE NUMBER OR EMAIL IS IN THE REPOSITORY.
//
// Searches every tracked file and every commit message for the words on a list that is kept OUTSIDE the
// repository: the names that must never appear. The list comes in the NAME_GUARD_WORDS variable, one word
// or phrase per line (in CI, a repository secret; by hand, the owner's own file). The search ignores case.
//
// A hit prints where it is and which line of the list matched, never the word itself, so the list stays
// out of the logs. With no list this does not pass: it says NOT RUN and exits 0, so that people without
// the list can still build. Whether it ran is in the output, and `quality/EVIDENCE.md` records the last run.
//
//   NAME_GUARD_WORDS="$(cat ~/private/names.txt)" node scripts/check-names.mjs
import { execFileSync } from "node:child_process";
import fs from "node:fs";

const words = (process.env.NAME_GUARD_WORDS ?? "")
  .split("\n")
  .map((w) => w.trim().toLowerCase())
  .filter((w) => w.length >= 3);
if (!words.length) {
  console.log("check-names: NOT RUN. No word list was given (NAME_GUARD_WORDS is empty). Nothing was searched.");
  process.exit(0);
}

const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
const hits = [];
const files = git("ls-files", "-z").split("\0").filter(Boolean);
let searched = 0;
for (const file of files) {
  const bytes = fs.readFileSync(file);
  if (bytes.includes(0)) continue; // not text
  searched++;
  bytes
    .toString("utf8")
    .toLowerCase()
    .split("\n")
    .forEach((line, i) => {
      words.forEach((w, n) => {
        if (line.includes(w)) hits.push(`${file}:${i + 1}: matches line ${n + 1} of the list`);
      });
    });
  words.forEach((w, n) => {
    if (file.toLowerCase().includes(w)) hits.push(`${file}: the file name matches line ${n + 1} of the list`);
  });
}
const commits = git("log", "--format=%H%x00%an <%ae>%x00%B%x01")
  .split("\x01")
  .filter((c) => c.trim());
for (const c of commits) {
  const [hash, , message = ""] = c.trim().split("\0");
  words.forEach((w, n) => {
    if (message.toLowerCase().includes(w)) hits.push(`commit ${hash.slice(0, 7)}: the message matches line ${n + 1} of the list`);
  });
}

if (hits.length) {
  console.error(hits.join("\n"));
  console.error(`\ncheck-names: ${hits.length} place(s) match the list`);
  process.exit(1);
}
console.log(`check-names: ${words.length} words searched for in ${searched} text files and ${commits.length} commit messages, none found`);
