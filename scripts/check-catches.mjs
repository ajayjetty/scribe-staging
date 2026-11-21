// B5: NOTHING FAILS QUIETLY.
//
// Lists every place the product code catches a failure: each `catch` clause and each `.catch(` call. Every
// file that has any must be on the reviewed list (quality/catches.json) with the exact number found and a
// sentence saying what each one does with the failure: rethrows it in plain words, hands back a typed result
// the caller must deal with, or reports it. An empty catch is never allowed.
//
// A changed count means someone must read the file again and update the list on purpose.
//
//   node scripts/check-catches.mjs          check
//   node scripts/check-catches.mjs --list   print what was found, to review
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const files = [];
const walk = (dir) => {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (p.endsWith(".ts")) files.push(p);
  }
};
["server", "scripts", "eval"].forEach(walk);

const found = {};
const problems = [];
for (const file of files.sort()) {
  const src = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  let n = 0;
  const visit = (node) => {
    if (ts.isCatchClause(node)) {
      n++;
      if (node.block.statements.length === 0)
        problems.push(`${file}:${src.getLineAndCharacterOfPosition(node.getStart(src)).line + 1}: an empty catch`);
    } else if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === "catch") n++;
    ts.forEachChild(node, visit);
  };
  visit(src);
  if (n) found[file] = n;
}

if (process.argv.includes("--list")) {
  for (const [f, n] of Object.entries(found)) console.log(`${String(n).padStart(3)}  ${f}`);
  process.exit(0);
}

const reviewed = JSON.parse(fs.readFileSync("quality/catches.json", "utf8"));
for (const [f, n] of Object.entries(found)) {
  const r = reviewed[f];
  if (!r) problems.push(`${f}: ${n} catch(es), and the file is not on the reviewed list`);
  else if (r.count !== n) problems.push(`${f}: reviewed with ${r.count}, now has ${n}. Read it again and update quality/catches.json`);
  else if (!r.whatHappens || r.whatHappens.length < 20) problems.push(`${f}: no sentence saying what each catch does with the failure`);
}
for (const f of Object.keys(reviewed))
  if (!found[f]) problems.push(`${f}: on the reviewed list but catches nothing now. Remove it from the list`);
if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`\ncheck-catches: ${problems.length} problem(s)`);
  process.exit(1);
}
console.log(
  `check-catches: ${Object.values(found).reduce((a, b) => a + b, 0)} catches in ${Object.keys(found).length} files, none empty, all on the reviewed list`,
);
