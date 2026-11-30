# Every limit in the code (check J4)

Reviewed 2026-11-21. The rule: cost and size are measured and warned about. They are never used to cut off a person's work part way, and nothing is shortened without saying so. A limit that refuses does so before any work starts, in plain words.

| Limit | Value | Where | What happens at the limit |
|---|---|---|---|
| Transcript or template file | 20 MB | `server/engine/readFile.ts`, upload settings in `server/app.ts` | Refused before reading, with the size named |
| Recording | 50 MB | `server/transcribe/index.ts` | Refused before transcription, with the size named |
| Pasted form text | 1 MB | `server/app.ts` | Refused by the web server. The message is the web server's own and is not yet in Scribe's plain words |
| Transcript sent to a model in one call | 24,000 characters | `server/model/llm.ts` (`PART_CHARS`) | Not a cut: a longer visit is drafted in parts, between speakers' turns, and joined. `tests/model.test.ts` "a long visit" |
| Model calls in a month | Set by the organisation's admin; none by default | `server/modelCalls.ts` | A warning on every page from four fifths; at the limit a new draft is refused before any call, with the reason and who can raise it. A call already running is never stopped. Notes can still be written and signed by hand |
| Time one request to the model may take | 300 seconds, or `MODEL_TIMEOUT_SECONDS` | `server/model/llm.ts` | The person is told the model did not answer within that many seconds and that nothing was drafted. Not sent again. Logged as timed out |
| One part of a recording | 1 MB | `server/uploads.ts` | A larger part is refused with the reason. The page sends parts of the size the server asks for |
| An upload nobody finishes | 1 day | `server/uploads.ts` | Its audio is emptied; the person uploads again |
| Time one recording may take to transcribe | 600 seconds, or `TRANSCRIBE_TIMEOUT_SECONDS` | `server/transcribe/index.ts` | The person is told the server did not answer within that many seconds and that nothing was saved |
| Word list for the transcriber | 500 entries | `server/routes/admin.ts` | Saving a longer list is refused with the count. The whole saved list is sent as the hint; nothing is trimmed |
| Reminder beside the record button | 600 characters | `server/routes/admin.ts` | Saving a longer one is refused with the count |
| A speaker's name | 40 characters | `server/routes/visits.ts` | Refused with the name |
| A note format | 2 to 12 sections; names up to 80 characters | `server/kinds.ts` | Refused with the reason |
| A field length set by a PDF form | Whatever the form says | `server/pdfForms.ts` | Never used to cut: the whole value is written, the field's limit is lifted, and the document page names the field so a person can check it fits |
| Password | At least 10 characters | `server/auth.ts` | Refused with the reason |
| Wrong passwords | 10 per email and address, 30 per address, 100 per email, in 15 minutes | `server/engine/loginLimit.ts` | Sign-in is refused with the minutes to wait |
| Rows shown on a list page | 200 visits, 500 patients, 300 model calls, 500 audit rows | `server/routes/`, `server/views/pages.ts` | The newest (or first by name) are shown, and when the list is full the page says so and where the rest can be found. There is no search or paging yet (`KNOWN_ISSUES.md`) |
| Letters a plain PDF can draw | The built-in font's alphabet | `server/pdfText.ts` | Others are written as "?", counted, and the count is printed in the PDF |

Not limits: file names and values are stored whole. Nothing is truncated for display without the full value being one click away.
