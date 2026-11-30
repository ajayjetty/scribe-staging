# Files copied from the OpenJetty engine

These files were copied from the OpenJetty engine (MIT licensed, same owner) at commit `29c09d7` of its main branch, as plain files with no git history. Comments that described the engine's own history were removed. No data, names, keys or notes came with them.

| File here | Engine file | What changed |
|---|---|---|
| `docx.ts` | `server/templates/docx.ts` | Comments removed. Two dash characters in one pattern are written as escapes. Otherwise unchanged. |
| `redline.ts` | `server/redline.ts` | Comments removed. One change: a file that cannot be opened now throws, where it used to return "no tracked changes". |
| `loginLimit.ts` | `server/_core/loginLimit.ts` | Comments removed. The address of a request is read from `req.ip` only. |
| `cookies.ts` | `server/_core/cookies.ts` | Comments removed. Code unchanged. |
| `verify.ts` | `server/templates/verify.ts` | Sources renamed for clinical use (record, note, clinician, untraced). Same ordering rule: problems first. |
| `readFile.ts` | `server/documents.ts` | Cut down to PDF, Word and text. |

Patterns rewritten small from the engine, not copied: `server/wall.ts` (from `server/tenant.ts`), `server/approvals.ts` (from `shared/approvals.ts`, `shared/bands.ts`, `server/heldSteps.ts`), `server/kinds.ts` (from `server/entities/`).

On 2026-11-21 every function in these files that Scribe does not use was removed (`docx.ts`, `redline.ts`, `loginLimit.ts`), so they are now cut-down copies: a fix in the engine has to be carried across by hand, function by function. `npm run check:unused` keeps unused code from coming back.

On 2026-11-29 `docx.ts` gained `letterheadWords` and fills bracketed blanks in headers and footers; the engine itself does not.

The same day, optional blocks (`applyClauseBlocks`) were changed to replace each paragraph where it stands: before, an identical paragraph elsewhere in the file could be the one removed.

If you change `docx.ts`, run `npm test`: the template tests fill real Word files.
