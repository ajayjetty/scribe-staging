// L4: EVERY SETTING IS DOCUMENTED, AND THE LIST MATCHES THE CODE.
//
// Reads the settings the code reads and the settings .env.example documents, and fails when:
//   - server/env.ts reads a setting that .env.example does not list, or the other way round;
//   - a setting in .env.example has no comment above it saying Required or Optional;
//   - any other file reads process.env, unless it is listed below with its reason.
//
//   node scripts/check-settings.mjs
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

// Read from the command line for one run and never kept in a file, so not part of .env.example.
const NOT_SETTINGS = {
  "scripts/create-admin.ts": ["ADMIN_PASSWORD"], // the new admin's password, given once so it stays out of the shell history
};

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
const read = new Set();
for (const file of files.sort()) {
  const src = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const at = (node) => `${file}:${src.getLineAndCharacterOfPosition(node.getStart(src)).line + 1}`;
  const isProcessEnv = (n) =>
    ts.isPropertyAccessExpression(n) && n.name.text === "env" && ts.isIdentifier(n.expression) && n.expression.text === "process";
  const visit = (node) => {
    if (file === "server/env.ts") {
      // In env.ts every setting is read as str("NAME") or str("NAME", fallback).
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "str") {
        const first = node.arguments[0];
        if (first && ts.isStringLiteral(first)) read.add(first.text);
        else problems.push(`${at(node)}: a setting read under a name worked out at run time`);
      }
    } else if (ts.isPropertyAccessExpression(node) && isProcessEnv(node.expression)) {
      if (!(NOT_SETTINGS[file] ?? []).includes(node.name.text))
        problems.push(`${at(node)}: reads process.env.${node.name.text}. Settings are read in server/env.ts only`);
    } else if (ts.isElementAccessExpression(node) && isProcessEnv(node.expression)) {
      problems.push(`${at(node)}: reads process.env[...]. Settings are read in server/env.ts only`);
    }
    ts.forEachChild(node, visit);
  };
  visit(src);
}

const documented = new Map(); // name -> the comment lines above it
let comment = [];
for (const line of fs.readFileSync(".env.example", "utf8").split("\n")) {
  const setting = line.match(/^(?:# )?([A-Z][A-Z0-9_]*)=/);
  if (setting) {
    documented.set(setting[1], comment.join(" "));
    comment = [];
  } else if (line.startsWith("#")) comment.push(line.slice(1).trim());
  else comment = [];
}

// Settings the compose file reads for itself (the database password), not the app.
const composeOnly = new Set(
  [...fs.readFileSync("docker-compose.yml", "utf8").matchAll(/\$\{([A-Z][A-Z0-9_]*)[:}-]/g)].map((m) => m[1]).filter((n) => !read.has(n)),
);
for (const name of read) if (!documented.has(name)) problems.push(`.env.example does not list ${name}, which server/env.ts reads`);
for (const name of composeOnly)
  if (!documented.has(name)) problems.push(`.env.example does not list ${name}, which docker-compose.yml reads`);
for (const [name, said] of documented) {
  if (!read.has(name) && !composeOnly.has(name))
    problems.push(`.env.example lists ${name}, which neither server/env.ts nor docker-compose.yml reads`);
  if (!/\b(Required|Optional)\b/.test(said)) problems.push(`.env.example: ${name} has no comment above it saying Required or Optional`);
}

// The one-command start must hand every setting to the app, or a value set in .env would be ignored in silence.
const NOT_IN_COMPOSE = {
  DATA_DIR: "only used with no DATABASE_URL; the compose file always gives the app its database service",
  PORT: "inside the container the app always listens on 3000; the compose file uses PORT for the address on the host",
};
const compose = fs.readFileSync("docker-compose.yml", "utf8");
for (const name of read) {
  const passed = new RegExp(`^\\s+${name}:`, "m").test(compose);
  if (!passed && !NOT_IN_COMPOSE[name])
    problems.push(`docker-compose.yml does not pass ${name} to the app, so setting it in .env would do nothing`);
  if (passed && NOT_IN_COMPOSE[name])
    problems.push(`docker-compose.yml passes ${name}, which this check lists as not passed. Update the list`);
}

if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`\ncheck-settings: ${problems.length} problem(s)`);
  process.exit(1);
}
console.log(
  `check-settings: ${read.size} settings read by the app and ${composeOnly.size} by the compose file, all ${documented.size} in .env.example, each marked required or optional`,
);
