// A5: THE OLD PATH GOES WITH THE NEW.
//
// quality/replaced.json records the exact text of every path that was replaced. This fails the build if any
// of that text is found again in the code or the tests. It is a plain search for the recorded text, not a
// judgement: it can only catch a replaced path that someone wrote down.
//
//   node scripts/check-replaced.mjs
import fs from "node:fs";
import path from "node:path";

const { replaced } = JSON.parse(fs.readFileSync("quality/replaced.json", "utf8"));
const files = [];
const walk = (dir) => {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (p.endsWith(".ts") || p.endsWith(".mjs")) files.push(p);
  }
};
["server", "scripts", "eval", "tests"].forEach(walk);

const problems = [];
for (const r of replaced) {
  if (!r.old || r.old.length < 8 || !r.was || !r.now) {
    problems.push(`quality/replaced.json: an entry needs "old" (8 characters or more), "was" and "now": ${JSON.stringify(r.old)}`);
    continue;
  }
  for (const file of files) {
    if (file === "scripts/check-replaced.mjs") continue;
    const lines = fs.readFileSync(file, "utf8").split("\n");
    lines.forEach((line, i) => {
      if (line.includes(r.old)) problems.push(`${file}:${i + 1}: "${r.old}" was replaced and is back. ${r.now}`);
    });
  }
}
if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`\ncheck-replaced: ${problems.length} problem(s)`);
  process.exit(1);
}
console.log(`check-replaced: ${replaced.length} replaced paths, none found in ${files.length} files`);
