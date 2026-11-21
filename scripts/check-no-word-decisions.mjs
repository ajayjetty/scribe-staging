// A4: NO REGEX OR WORD MATCHING DECIDES MEANING.
//
// Lists every place in the product code that looks at text with a pattern or a word test: every regular
// expression, and every call to includes, startsWith, endsWith, match, matchAll, test, search, indexOf
// or localeCompare. Each file that has any must be on the reviewed list (quality/word-decisions.json) with
// the exact number found and a sentence saying why every one of them is about FORMAT (the shape of a date,
// a file name, a line of markup, an exact quote) and never about what a person's or a model's words mean.
//
// The check fails when a file has patterns and is not on the list, or when its count has changed since it
// was reviewed. A changed count means someone must read the file again and update the list on purpose.
//
//   node scripts/check-no-word-decisions.mjs          check
//   node scripts/check-no-word-decisions.mjs --list   print what was found, to review
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const ROOTS = ["server", "eval"];
const CALLS = new Set(["includes", "startsWith", "endsWith", "match", "matchAll", "test", "search", "indexOf", "localeCompare"]);
const files = [];
const walk = (dir) => {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (p.endsWith(".ts")) files.push(p);
  }
};
ROOTS.forEach(walk);

const found = {};
for (const file of files.sort()) {
  const src = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const hits = [];
  const visit = (node) => {
    if (node.kind === ts.SyntaxKind.RegularExpressionLiteral) hits.push(node.getText(src));
    else if (ts.isNewExpression(node) && node.expression.getText(src) === "RegExp") hits.push("new RegExp(...)");
    else if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && CALLS.has(node.expression.name.text))
      hits.push(`.${node.expression.name.text}(`);
    ts.forEachChild(node, visit);
  };
  visit(src);
  if (hits.length) found[file] = hits;
}

if (process.argv.includes("--list")) {
  for (const [f, hits] of Object.entries(found)) console.log(`${String(hits.length).padStart(4)}  ${f}`);
  process.exit(0);
}

const reviewed = JSON.parse(fs.readFileSync("quality/word-decisions.json", "utf8"));
const problems = [];
for (const [f, hits] of Object.entries(found)) {
  const r = reviewed[f];
  if (!r) problems.push(`${f}: ${hits.length} pattern or word test(s), and the file is not on the reviewed list`);
  else if (r.count !== hits.length)
    problems.push(`${f}: reviewed with ${r.count}, now has ${hits.length}. Read it again and update quality/word-decisions.json`);
  else if (!r.formatOnly || r.formatOnly.length < 20) problems.push(`${f}: no sentence saying why its patterns are format only`);
}
for (const f of Object.keys(reviewed))
  if (!found[f]) problems.push(`${f}: on the reviewed list but has no patterns now. Remove it from the list`);
if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`\ncheck-no-word-decisions: ${problems.length} problem(s)`);
  process.exit(1);
}
console.log(
  `check-no-word-decisions: ${Object.keys(found).length} files with patterns, ${Object.values(found).reduce((n, h) => n + h.length, 0)} patterns, all on the reviewed list as format only`,
);
