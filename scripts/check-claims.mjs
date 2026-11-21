// L1: EVERY CLAIM IN THE README HAS A PROOF.
//
// quality/CLAIMS.md has one row per numbered step and per bullet of README.md. This fails when:
//   - a README item has no row (the row's first cell must be how the item starts);
//   - a row matches no README item;
//   - a file named in a proof does not exist;
//   - a test name in double quotes is not found in any test file named in the same proof.
// It cannot tell whether the test really proves the claim. That is for a person reading the table.
//
//   node scripts/check-claims.mjs
import fs from "node:fs";

const plain = (s) => s.replace(/\*\*/g, "").trim();
const items = fs
  .readFileSync("README.md", "utf8")
  .split("\n")
  .map((l) => l.match(/^(?:> )?(?:- |\d+\. )(.*)$/))
  .filter(Boolean)
  .map((m) => plain(m[1]));

const rows = fs
  .readFileSync("quality/CLAIMS.md", "utf8")
  .split("\n")
  .filter((l) => l.startsWith("| ") && !l.startsWith("| README item starts") && !l.startsWith("|---"))
  .map((l) => {
    const cells = l.split(" | ");
    return { starts: plain(cells[0].slice(2)), proof: cells.slice(1).join(" | ").replace(/ \|$/, "") };
  });

const problems = [];
const top = new Set(fs.readdirSync("."));
let tests = 0,
  notProven = 0;
for (const item of items)
  if (!rows.some((r) => item.startsWith(r.starts))) problems.push(`README item has no row in quality/CLAIMS.md: "${item.slice(0, 70)}"`);
for (const r of rows) {
  if (!items.some((i) => i.startsWith(r.starts))) problems.push(`row matches no README item: "${r.starts}"`);
  if (r.proof.trim().length < 10) problems.push(`row has no proof: "${r.starts}"`);
  if (r.proof.includes("ot proven") || r.proof.includes("ot been run")) notProven++;
  const paths = [...r.proof.matchAll(/`([^`\n ]+)`/g)].map((m) => m[1]).filter((p) => top.has(p.split("/")[0]));
  for (const p of paths) if (!fs.existsSync(p)) problems.push(`"${r.starts}": names ${p}, which does not exist`);
  const testFiles = paths.filter((p) => p.startsWith("tests/") && fs.existsSync(p)).map((p) => fs.readFileSync(p, "utf8"));
  for (const m of r.proof.matchAll(/"([^"]{12,})"/g)) {
    tests++;
    if (!testFiles.some((t) => t.includes(`"${m[1]}"`)))
      problems.push(`"${r.starts}": no test named "${m[1].slice(0, 60)}..." in the test files it names`);
  }
}

if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`\ncheck-claims: ${problems.length} problem(s)`);
  process.exit(1);
}
console.log(
  `check-claims: ${items.length} README items, each with a row; ${tests} test names found in the files named; ${notProven} rows say plainly that part is not proven`,
);
