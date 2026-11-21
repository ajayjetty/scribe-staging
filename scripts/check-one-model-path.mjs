// A6: ONE PLACE CALLS THE MODEL.
//
// Two rules, both read from the code's syntax tree and checked against quality/model-paths.json:
//   1. Only the listed files reach a service over the network: an import of a model SDK or a call to `fetch`.
//   2. Outside server/model/, every call to a drafting model (`.draft(`, `.plain(`, `.codes(`) sits inside a
//      call to `logged`, which records it and checks the monthly ceiling. The only files excused are the
//      command-line scripts listed with their reason; nothing under server/ can be excused.
//
//   node scripts/check-one-model-path.mjs
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const list = JSON.parse(fs.readFileSync("quality/model-paths.json", "utf8"));
const MODEL_METHODS = new Set(["draft", "plain", "codes"]);
const SDKS = ["@anthropic-ai/sdk", "openai"];

const files = [];
const walk = (dir) => {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (p.endsWith(".ts")) files.push(p);
  }
};
["server", "scripts", "eval"].forEach(walk);

const problems = [];
const reaches = new Set();
const unlogged = new Set();
let loggedCalls = 0;
for (const file of files.sort()) {
  const src = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const at = (node) => `${file}:${src.getLineAndCharacterOfPosition(node.getStart(src)).line + 1}`;
  const visit = (node, insideLogged) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const from = node.moduleSpecifier.text;
      if (SDKS.some((s) => from === s || from.startsWith(`${s}/`))) reaches.add(file);
    }
    if (ts.isCallExpression(node)) {
      if (ts.isIdentifier(node.expression) && node.expression.text === "fetch") reaches.add(file);
      if (ts.isIdentifier(node.expression) && node.expression.text === "logged") insideLogged = true;
      if (
        ts.isPropertyAccessExpression(node.expression) &&
        MODEL_METHODS.has(node.expression.name.text) &&
        !file.startsWith("server/model/")
      ) {
        if (insideLogged) loggedCalls++;
        else {
          unlogged.add(file);
          if (file.startsWith("server/")) problems.push(`${at(node)}: the app calls the model outside \`logged\``);
          else if (!list.calledOutsideTheApp[file])
            problems.push(`${at(node)}: calls the model outside \`logged\`, and the file is not listed with a reason`);
        }
      }
    }
    ts.forEachChild(node, (child) => visit(child, insideLogged));
  };
  visit(src, false);
}
for (const f of reaches) if (!list.reachesAService[f]) problems.push(`${f}: reaches a service over the network and is not on the list`);
for (const f of Object.keys(list.reachesAService))
  if (!reaches.has(f)) problems.push(`${f}: listed as reaching a service but does not. Remove it from the list`);
for (const f of Object.keys(list.calledOutsideTheApp))
  if (!unlogged.has(f)) problems.push(`${f}: listed as calling the model outside \`logged\` but does not. Remove it from the list`);

if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`\ncheck-one-model-path: ${problems.length} problem(s)`);
  process.exit(1);
}
console.log(
  `check-one-model-path: ${reaches.size} files reach a service, ${loggedCalls} model calls in the app, each inside \`logged\`; ${unlogged.size} command-line scripts excused by name`,
);
