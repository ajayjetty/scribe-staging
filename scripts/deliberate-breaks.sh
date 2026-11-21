#!/bin/sh
# C4: three deliberate breaks. Each changes one line of a core module, runs the whole test suite, prints the
# tests that went red, and puts the file back from git. Run from the repository root with a clean tree.
set -u
if [ -n "$(git status --porcelain)" ]; then echo "tree not clean"; exit 1; fi

one() { # name, file, sed expression
  echo "== BREAK: $1"
  sed -i '' "$3" "$2"
  git diff --stat -- "$2" | tail -1
  git diff -U0 -- "$2" | grep '^[-+][^-+]'
  nice -n 10 npx vitest run 2>&1 | grep -E "^ +(×|✗|FAIL)|^ FAIL|Test Files|Tests " | cut -c1-230 | sort -u
  git checkout -- "$2"
}

one "the wall always opens organisation 1" server/wall.ts \
  "s|await q(\"SELECT set_config('app.org_id', \$1, true)\", \[String(orgId)\]);|await q(\"SELECT set_config('app.org_id', \$1, true)\", [\"1\"]);|"
one "words not in the transcript count as found" server/provenance.ts \
  "s|  if (i < 0) return null;|  if (i < 0) return { start: 0, end: 1 };|"
one "a signed note is always called intact" server/notes.ts \
  "s|  full.intact = note.status === \"draft\" \|\| noteFingerprint(full) === note.signed_hash;|  full.intact = true;|"
git status --porcelain
echo "== done, tree as before"
