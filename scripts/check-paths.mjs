// A1: EVERY PATH THE ARCHITECTURE PAGE NAMES EXISTS.
//
// Takes every piece of code-formatted text in ARCHITECTURE.md that names a file or folder of this
// repository (it starts with one of the top-level folders, or is a top-level file with an extension) and
// fails when one is not there. Text in backticks that is not a path (a command, a setting, a word) is left alone.
//
//   node scripts/check-paths.mjs
import fs from "node:fs";

const text = fs.readFileSync("ARCHITECTURE.md", "utf8");
const top = new Set(fs.readdirSync("."));
const problems = [];
let checked = 0;
for (const m of text.matchAll(/`([^`\n]+)`/g)) {
  const said = m[1];
  if (said.includes(" ")) continue; // a command or a phrase
  const first = said.split("/")[0];
  const looksLikePath = said.includes("/") ? top.has(first) || first.startsWith(".") : /^[A-Za-z_.-]+\.[a-z]{2,5}$/.test(said);
  if (!looksLikePath) continue;
  checked++;
  if (!fs.existsSync(said)) problems.push(`ARCHITECTURE.md names ${said}, which does not exist`);
}
if (checked < 20) problems.push(`only ${checked} paths were found in ARCHITECTURE.md; the page or this check is broken`);
if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`\ncheck-paths: ${problems.length} problem(s)`);
  process.exit(1);
}
console.log(`check-paths: ${checked} paths named in ARCHITECTURE.md, all exist`);
