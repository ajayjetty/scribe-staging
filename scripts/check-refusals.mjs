// B6: EVERY REFUSAL A PERSON CAN BE SHOWN IS TRIGGERED BY A TEST.
//
// Reads each sentence thrown as Refused, NotValid, NotFound, CannotTranscribe, ModelDeclined-style errors
// from the code's syntax. Each must appear in a test file (its fixed opening words, up to the first
// value filled in), or be on the short list in quality/refusals.json with the reason it has no test.
//
//   node scripts/check-refusals.mjs          check
//   node scripts/check-refusals.mjs --list   print the sentences no test names
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const CLASSES = new Set(["Refused", "NotValid", "NotFound", "CannotTranscribe", "StandinCannot"]);
const files = (dir) =>
  fs.readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    return fs.statSync(p).isDirectory() ? files(p) : p.endsWith(".ts") ? [p] : [];
  });

const sentences = new Map();
for (const file of files("server")) {
  const src = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const visit = (node) => {
    if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && CLASSES.has(node.expression.text)) {
      const a = node.arguments?.[0];
      const text = a && (ts.isStringLiteralLike(a) ? a.text : ts.isTemplateExpression(a) ? a.head.text : null);
      if (text && text.trim().length >= 8) sentences.set(text.trim(), file);
    }
    ts.forEachChild(node, visit);
  };
  visit(src);
}

const tests = files("tests")
  .map((f) => fs.readFileSync(f, "utf8"))
  .join("\n")
  .replace(/\\/g, "");
const excused = JSON.parse(fs.readFileSync("quality/refusals.json", "utf8")).noTestYet;
const missing = [...sentences.keys()].filter((s) => !tests.includes(s)).sort();
if (process.argv.includes("--list")) {
  console.log(missing.map((s) => `${sentences.get(s)}: ${s}`).join("\n"));
  process.exit(0);
}
const problems = [
  ...missing.filter((s) => !excused[s]).map((s) => `no test names this refusal: "${s}" (${sentences.get(s)})`),
  ...Object.keys(excused)
    .filter((s) => !missing.includes(s))
    .map((s) => `quality/refusals.json excuses "${s}", which now has a test or is gone. Remove it`),
];
if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`\ncheck-refusals: ${problems.length} problem(s)`);
  process.exit(1);
}
console.log(
  `check-refusals: ${sentences.size} refusal sentences, ${sentences.size - missing.length} named by a test, ${missing.length} excused with a reason`,
);
