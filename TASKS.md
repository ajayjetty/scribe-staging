# Tasks

Exactly 200 tasks toward the roadmap in `ROADMAP.md`, grouped by month. Each has a proof that makes "done" checkable.

A task is ticked only when its proof exists in this repository. Dates are targets, not promises. The owner changes this list as he goes; when it changes, `ROADMAP.md` changes with it.

Tasks are done one version at a time (`VERSIONS.md`): V1 is tasks 1 to 20, V2 is 21 to 68, V3 is 69 to 151, V4 is 152 to 200. A tick outside the current version is marked "early": the work exists and is kept, it does not count, and it is checked again against its proof when its version becomes current.

Rules that hold for every task: made-up data only; the clinician reviews and signs every note; no medical advice and no diagnosis; not a medical device; no claim of any compliance or certification; analysis is shown as association for a person to review.

## December 2026: Proven foundations and audio in

1. [x] Stand-in transcriber and a transcriber interface (`server/transcribe/`). Proof: test: a made-up audio file becomes the recorded transcript with no key.
2. [x] Audio upload on the new-visit form (wav, mp3, m4a, webm; size limit). Proof: HTTP test uploads a made-up recording and lands on a visit with source `audio`.
3. [x] Keep the recording only until the transcript is saved, with a setting to keep it. Proof: test: file gone after save when the setting is off.
4. [x] OpenAI-compatible transcription provider (any server with `/audio/transcriptions`, including a local one). Proof: test with a fake server; page says whether audio leaves the server.
5. [x] Show the transcriber in use at the top of the page, like the model. Proof: page test.
6. [x] Walk every step of `MANUAL_TEST.md` in a browser at desktop width and fix what breaks. Proof: each step recorded in `docs/manual-test-runs/`.
7. [x] Walk it again at phone width; make the visit, document and audit pages usable on a phone. Proof: screenshots at 375 px in `docs/`.
8. [x] Use-case walk-throughs in `docs/use-cases/`: clinic, hospital department, builder. Proof: three files, each following a made-up person through real screens.
9. [x] Walk-through of the administrative angle: a referral coordinator's morning. Proof: `docs/use-cases/referral-coordinator.md` with example output.
10. [x] For startups and for enterprises pages in `docs/`. Proof: two files linked from the README.
11. [x] Draft launch post in the owner's voice (not published). Proof: `docs/launch-post-draft.md`.
12. [x] Password change for a signed-in person. Proof: HTTP test: old password stops working, other sessions end.
13. [x] Edit a patient and a visit's details before the note is signed. Proof: test: edit allowed before signing, refused after.
14. [x] Edit a typed fact in place. Proof: test: an edited fact is marked as the clinician's.
15. [x] Run `docker compose up` on a machine that has Docker, or in continuous integration. Proof: a green run recorded in `STATUS.md`; until then the README keeps saying it is unrun.
16. [x] Continuous integration file: type check, tests, PostgreSQL service. Proof: workflow file present; first green run recorded when the repo has CI minutes.
17. [x] Seed script for a larger made-up clinic (30 patients, 90 visits) for demos. Proof: `npm run seed:large` and a test that every recorded draft traces.
18. [x] Print view for a signed note. Proof: page test: no edit controls, signature block present.
19. [x] Export a signed note as a Word file with its source table. Proof: test opens the file and finds the signature line.
20. [x] Blog draft 1: why every line of a note should show its source. Proof: `docs/blog/01-show-the-source.md`.

## January 2027: A real model, measured

21. [ ] Run the Anthropic provider with a key the owner puts on file for this project. Proof: a recorded run in `docs/model-runs/`, with no patient data.
22. [ ] Run the OpenAI-compatible provider against a local model server. Proof: a recorded run naming the model and its untraced rate on the eval set.
23. [x] Evaluation set: 40 made-up visits across 8 visit kinds with expected facts. Proof: `eval/visits/` and a loader test. **(early, re-verify at V2; does not count yet)**
24. [x] Evaluation runner: untraced rate, missed facts, invented facts, per model. Proof: `npm run eval` prints a table; stand-in baseline committed. **(early, re-verify at V2; does not count yet)**
25. [x] Refusal and cut-off handling with a retry and a plain message. Proof: tests with a fake provider for each stop reason. **(early, re-verify at V2; does not count yet)**
26. [x] Long transcripts: split by turns, draft in parts, merge with sources intact. Proof: test on a 20,000 word made-up transcript. **(early, re-verify at V2; does not count yet)**
27. [x] Model call log per organisation: when, which model, sizes, never the content. Proof: table, admin page, test that no transcript text is stored in it. **(early, re-verify at V2; does not count yet)**
28. [x] Spend cap per organisation with a warning before the stop. Proof: test: draft refused at the cap with a plain message. **(early, re-verify at V2; does not count yet)**
29. [x] Specialty note templates: primary care, behavioural health, orthopedics, pediatrics, physical therapy. Proof: five formats in `server/kinds.ts`, each with a made-up example. **(early, re-verify at V2; does not count yet)**
30. [x] Custom note format builder for an admin (sections and their parts). Proof: test: a custom format drafts, signs and fills letters. **(early, re-verify at V2; does not count yet)**
31. [x] Per-clinician style settings (bullets or prose, length) applied in the prompt only. Proof: test: style never changes the source check. **(early, re-verify at V2; does not count yet)**
32. [x] Redraft one section without touching the others. Proof: test: other sections' ids and edits survive. **(early, re-verify at V2; does not count yet)**
33. [x] Show a side-by-side of what changed between a draft and the signed note. Proof: page test. **(early, re-verify at V2; does not count yet)**
34. [x] Flag sentences of the transcript that no line of the note uses. Proof: test: an unused clinician sentence is listed. **(early, re-verify at V2; does not count yet)**
35. [x] Blog draft 2: measuring a scribe without real patients. Proof: `docs/blog/02-eval-without-patients.md`. **(early, re-verify at V2; does not count yet)**
36. [x] Clinician review protocol: a form a clinician fills when reviewing eval output. Proof: `docs/clinician-review.md`; first review recorded when a clinician is available. **(early, re-verify at V2; does not count yet)**

## February 2027: Audio for real

37. [ ] Local Whisper transcriber through whisper.cpp or faster-whisper as an optional service. Proof: compose profile `transcribe`; test with a made-up recording.
38. [x] Timestamps on transcript lines, kept with each note line's source. Proof: clicking a line gives the time in the recording. **(early, re-verify at V2; does not count yet)**
39. [ ] Play the recording from a note line's source. Proof: browser test.
40. [x] Speaker labels from a diarization step, correctable by the clinician before drafting. Proof: test: relabelled speakers change the draft's sections. **(early, re-verify at V2; does not count yet)**
41. [x] Record in the browser with a visible recording state and a consent reminder the organisation words itself. Proof: browser test at desktop and phone width. **(early, re-verify at V2; does not count yet)**
42. [x] Pause, resume and discard a recording. Proof: browser test. **(early, re-verify at V2; does not count yet)**
43. [x] Chunked upload so a long recording survives a dropped connection. Proof: test resumes at the last chunk. **(early, re-verify at V2; does not count yet)**
44. [x] Dictation mode: the clinician speaks the note, not the visit. Proof: a format that treats the speaker as the author; test. **(early, re-verify at V2; does not count yet)**
45. [x] Telehealth: upload the call's audio or its caption file. Proof: tests for .vtt and .srt with speakers. **(early, re-verify at V2; does not count yet)**
46. [x] Word error rate harness on made-up recordings read by volunteers or synthetic voices. Proof: `npm run eval:audio` prints a table. **(early, re-verify at V2; does not count yet)**
47. [x] Medical vocabulary hints for the transcriber from the organisation's own list. Proof: test: a listed drug name is spelled as listed. **(early, re-verify at V2; does not count yet)**
48. [x] Transcript correction screen before drafting. Proof: test: corrections are logged with who and when. **(early, re-verify at V2; does not count yet)**
49. [x] Delete-the-audio policy per organisation (never keep, keep for N days, keep). Proof: scheduled job test. **(early, re-verify at V2; does not count yet)**
50. [x] Transcription queue so one job runs at a time on a modest server. Proof: test: second job waits; status shown. **(early, re-verify at V2; does not count yet)**
51. [ ] Phone-first recording page that works as an installed web app. Proof: manifest, offline shell, screenshot.
52. [x] Blog draft 3: an ambient scribe that never leaves the building. Proof: `docs/blog/03-local-audio.md`. **(early, re-verify at V2; does not count yet)**
53. [x] Example: full flow from a made-up recording to a signed note. Proof: `docs/examples/from-audio.md` produced by the real flow. **(early, re-verify at V2; does not count yet)**

## March 2027: Paperwork in depth

54. [x] Fill PDF forms (AcroForm fields) with the same source-per-blank table. Proof: test fills a made-up PDF form and reads the fields back. **(early, re-verify at V2; does not count yet)**
55. [x] Field mapping screen for PDF templates. Proof: admin maps each PDF field to a Scribe field; test. **(early, re-verify at V2; does not count yet)**
56. [x] Export a filled Word document as PDF. Proof: test: PDF text matches the preview. **(early, re-verify at V2; does not count yet)**
57. [x] More document kinds: work or school note, results letter, durable medical equipment order, lab requisition, records request. Proof: five default templates, each with a test and an example. **(early, re-verify at V2; does not count yet)**
58. [x] Underscore and bracket-free blanks in uploaded Word templates, named by the admin. Proof: test on a template with `Name: ______`. **(early, re-verify at V2; does not count yet)**
59. [x] Optional clauses in a template, included by a typed rule. Proof: test: clause appears only when a plan item of that kind exists. **(early, re-verify at V2; does not count yet)**
60. [x] Tables in documents (medication list, problem list) filled as real table rows. Proof: test opens the file and counts rows. **(early, re-verify at V2; does not count yet)**
61. [x] Letterhead check: header and footer of the organisation's file are never written into unless a blank is marked. Proof: test. **(early, re-verify at V2; does not count yet)**
62. [x] Batch: fill every document a signed note calls for in one step. Proof: test: referral and prior authorization both drafted from one note with both plan items. **(early, re-verify at V2; does not count yet)**
63. [x] Suggest which documents a signed note calls for, from its typed plan items. Proof: test: knee visit suggests referral and prior authorization. **(early, re-verify at V2; does not count yet)**
64. [x] Document versions: a refilled document keeps the earlier one, marked replaced. Proof: test. **(early, re-verify at V2; does not count yet)**
65. [x] Second approver rule an organisation can turn on for chosen document kinds. Proof: test: download refused until both yeses. **(early, re-verify at V2; does not count yet)**
66. [x] Recipient directory (specialists, payers) as typed records used by letters. Proof: kind in `server/kinds.ts`; letter fills the address. **(early, re-verify at V2; does not count yet)**
67. [x] Template library page with made-up examples a builder can copy. Proof: `docs/templates/`. **(early, re-verify at V2; does not count yet)**
68. [x] Blog draft 4: fill the form you already have. Proof: `docs/blog/04-your-own-forms.md`. **(early, re-verify at V2; does not count yet)**

## April 2027: Coding and billing support

69. [ ] Load the full ICD-10-CM release from the official files at install time, not shipped in the repo. Proof: `npm run codes:load`; test with a small fixture file.
70. [ ] Code search for a person reviewing suggestions. Proof: page test: search by word and by code.
71. [ ] Suggest codes at the most specific level the note's words support, and say what is missing for a more specific code. Proof: eval on made-up notes; each suggestion lists its words.
72. [ ] Bring-your-own CPT: load a licensed file the organisation supplies; nothing shipped. Proof: test with a made-up file in the same layout; README states the licence need.
73. [ ] Visit level support: list the documented elements a coder would look for, with their source lines, and never pick the level. Proof: page test; wording reviewed against the safety rules.
74. [ ] Risk-adjustment flags: conditions in the note that map to a category list the organisation loads. Proof: test with a made-up category file.
75. [ ] Coder role with its own queue of signed notes awaiting code review. Proof: role, queue page, tests.
76. [ ] Accept, reject or replace a suggestion with a reason. Proof: audit rows; test.
77. [ ] Code review export (CSV) for the billing system. Proof: test: only accepted codes, with who decided.
78. [ ] Claim draft fields (the data a professional claim needs) assembled from typed records, marked draft. Proof: test lists each field and its source.
79. [ ] Missing-documentation prompts to the clinician, as questions and never as suggested content. Proof: test: prompt appears, note is unchanged until the clinician acts.
80. [ ] Code suggestion evaluation: accuracy against a made-up gold set. Proof: `npm run eval:codes`.
81. [ ] Problem list across visits as typed records with first and last seen dates. Proof: kind, page, test.
82. [ ] Medication list across visits with changes marked. Proof: page test on the made-up diabetes patient.
83. [ ] Use-case walk-through: a coder's day. Proof: `docs/use-cases/coder.md`.
84. [ ] Blog draft 5: code suggestions that show their evidence. Proof: `docs/blog/05-codes-with-evidence.md`.

## May 2027: Record-system integration, part one

85. [ ] Export a signed note as a FHIR R4 DocumentReference with LOINC note type. Proof: test validates the resource shape against the US Core profile's required parts.
86. [ ] Export Patient, Encounter, Condition, MedicationStatement and Observation from typed facts. Proof: tests per resource.
87. [ ] Bundle download for one visit. Proof: test: bundle references resolve.
88. [ ] Import patients and histories from Synthea FHIR bundles. Proof: `npm run import:synthea`; 20 made-up patients load.
89. [ ] Read-only FHIR API over Scribe's own data, inside the wall. Proof: tests: another organisation's token sees nothing.
90. [ ] SMART on FHIR app launch from a record system's sandbox. Proof: recorded launch against a public sandbox, with made-up data.
91. [ ] Write a signed note back as a DocumentReference where the server allows create. Proof: test against a local open FHIR server.
92. [ ] Patient matching rule on import: exact identifiers only, otherwise ask. Proof: tests: no fuzzy match.
93. [ ] HL7 version 2 research and a minimal reader for patient and visit messages. Proof: `docs/` note with sources; fixture tests.
94. [ ] C-CDA research and a minimal export of the note section. Proof: `docs/` note with sources; fixture test.
95. [ ] Webhooks for signed note and approved document, signed, with retry, off by default. Proof: tests: nothing fires before the yes.
96. [ ] API keys per organisation with scopes, shown once. Proof: tests: revoked key stops at once.
97. [ ] API reference generated from the route list. Proof: `docs/api.md` checked by a test against the routes.
98. [ ] Integration guide for Medplum and for OpenEMR. Proof: two guides, each run once against a local instance.
99. [ ] Mapping table: every Scribe typed field to its FHIR element. Proof: `docs/fhir-mapping.md`, checked by a test.
100. [ ] Use-case walk-through: a hospital department connecting Scribe to its record system. Proof: `docs/use-cases/hospital-integration.md`.
101. [ ] Blog draft 6: getting a signed note into the record with open standards. Proof: `docs/blog/06-fhir-notes.md`.

## June 2027: Prior authorization from end to end

102. [ ] Prior-authorization request as a typed record: service, payer, status, dates, reference number. Proof: kind, table with wall, tests.
103. [ ] Status board for staff: drafted, approved by clinician, sent, pending, decided. Proof: page test.
104. [ ] Deadline and follow-up reminders on each request. Proof: scheduler test.
105. [ ] Payer requirement notes an organisation keeps per payer and service. Proof: kind; shown beside the request.
106. [ ] Checklist of what the payer asks for, ticked from the signed note with source lines, gaps listed. Proof: test: gap shown when the note lacks a listed item.
107. [ ] Draft a Da Vinci Prior Authorization Support request bundle from the typed record. Proof: test validates required parts of the bundle.
108. [ ] Coverage Requirements Discovery call: ask a payer endpoint whether authorization is needed. Proof: test against a local reference server.
109. [ ] Documentation Templates and Rules: fetch a questionnaire and prefill it from typed facts, each answer with its source. Proof: test with a made-up questionnaire.
110. [ ] Decision recording: approved, denied, more information asked, with the payer's reference. Proof: tests; audit rows.
111. [ ] Appeal letter template filled from the denial reason and the signed note. Proof: template, test, example.
112. [ ] Peer-to-peer preparation sheet for the clinician: the note's own facts on one page. Proof: document kind, test.
113. [ ] Time-to-decision report per payer, shown as counts and durations. Proof: test on made-up requests.
114. [ ] Send step stays a person's act: export packet as PDF bundle. Proof: test: no outbound call without approval.
115. [ ] Research note on the drug prior-authorization proposal and its status. Proof: `docs/` note with sources and date read.
116. [ ] Use-case walk-through: a prior-authorization specialist's week. Proof: `docs/use-cases/prior-authorization.md`.
117. [ ] Example packet for a made-up imaging request. Proof: `docs/examples/prior-authorization-packet.md`.
118. [ ] Blog draft 7: prior authorization without retyping the chart. Proof: `docs/blog/07-prior-auth.md`.

## July 2027: Administrative work for staff

119. [ ] Work queue per role: what is waiting for me. Proof: page test for clinician, staff, coder.
120. [ ] Referral tracker: sent, scheduled, seen, report received, closed. Proof: kind, board, tests.
121. [ ] Tasks tied to a visit, with owner and due date, closed by the event they wait for. Proof: tests.
122. [ ] Follow-up list from signed plan items (who is due back, when). Proof: page test on made-up visits.
123. [ ] Patient message drafts (appointment reminder, results ready) held for a person's yes. Proof: tests: nothing leaves without approval.
124. [ ] Incoming document inbox: upload a specialist's report, tie it to the referral, close the loop. Proof: test.
125. [ ] Read an uploaded report into typed facts with page sources, held for review. Proof: test with a made-up report.
126. [ ] Intake form builder: patient answers become typed facts marked as patient-reported. Proof: test: a new source kind, shown as such in the note.
127. [ ] Pre-visit summary for the clinician from earlier signed notes, each line linked to its note. Proof: page test.
128. [ ] Daily digest for a manager: counts of notes awaiting signature and documents awaiting approval. Proof: test.
129. [ ] Unsigned-note reminders to the clinician. Proof: scheduler test.
130. [ ] Bulk actions for staff with a confirmation that lists exactly what will happen. Proof: test.
131. [ ] Search across patients, visits and documents inside the wall. Proof: tests: no cross-organisation hit.
132. [ ] Keyboard-first review so a clinician can accept, edit and sign without the mouse. Proof: browser test.
133. [ ] Use-case walk-through: a front desk's day. Proof: `docs/use-cases/front-desk.md`.
134. [ ] Blog draft 8: the paperwork after the visit. Proof: `docs/blog/08-after-the-visit.md`.

## August 2027: Longitudinal analysis, shown as association

135. [ ] Patient timeline across visits: vitals, medications, problems, each point linked to its signed note. Proof: page test on Synthea patients.
136. [ ] Trend line for a measured value across visits, with the count of points and the dates. Proof: test: planted trend recovered.
137. [ ] Analysis service (Python, optional): statsmodels and lifelines behind a small local API. Proof: compose profile `analysis`; contract test.
138. [ ] Repeated-measures model across a cohort (mixed model), reported as association with its uncertainty. Proof: test recovers a planted effect on made-up data; page wording check.
139. [ ] Time-to-event curves for operations: referral to appointment, request to decision. Proof: test with planted delays.
140. [ ] Cohort builder over typed facts (age band, problem, medication, date range). Proof: tests; counts only below a small-cell threshold are hidden.
141. [ ] Every analysis page carries: association, not cause; for review by a clinician or analyst; not a diagnosis. Proof: wording test covers every analysis route.
142. [ ] Operational reports: notes per clinician, time to signature, documents per kind. Proof: tests on made-up data.
143. [ ] Quality report builder: a measure is a typed definition (who counts, what counts). Proof: two made-up measures computed; test.
144. [ ] Export typed facts to OMOP common data model tables. Proof: test loads the export into a stock schema.
145. [ ] Saved analyses with their definition, data date and author. Proof: kind; audit rows.
146. [ ] Chart rendering with accessible tables beside every chart. Proof: page test.
147. [ ] De-identified extract for analysts: dates shifted, names removed, described plainly with its limits. Proof: test: no name or record number in the extract.
148. [ ] Analysis access as its own role, off by default. Proof: tests.
149. [ ] Research note: libraries verified with licences (pandas, scikit-learn, DuckDB). Proof: update to `docs/STATE-OF-THE-ART.md` with sources.
150. [ ] Use-case walk-through: a quality lead's monthly report. Proof: `docs/use-cases/quality-lead.md`.
151. [ ] Blog draft 9: trends across visits without calling it a diagnosis. Proof: `docs/blog/09-association-not-cause.md`.

## September 2027: Enterprise controls

152. [ ] Single sign-on with OpenID Connect. Proof: test against a local identity server.
153. [ ] SAML sign-on. Proof: test against a local identity server.
154. [ ] Second sign-in factor (authenticator app). Proof: tests.
155. [ ] Password reset by an admin-issued one-time link. Proof: tests: link works once.
156. [ ] Session list and sign-out-everywhere for a person and for an admin. Proof: tests.
157. [ ] Departments inside an organisation with their own visibility rules. Proof: wall tests extended.
158. [ ] Break-the-glass access with a required reason and a loud audit row. Proof: tests.
159. [ ] Audit trail export and a filter by person, record and date. Proof: page and CSV tests.
160. [ ] Retention rules per record kind and a deletion tool for a patient's data with a signed record of what was removed. Proof: tests.
161. [ ] Field-level encryption option for transcripts and recordings with a key the organisation holds. Proof: tests: database dump shows no transcript text.
162. [ ] Backup and restore guide, run once end to end. Proof: `docs/backup-restore.md` with the run recorded.
163. [ ] Health, metrics and structured logs with no patient content. Proof: test scans logs for transcript words.
164. [ ] Kubernetes chart and a non-root, read-only container. Proof: chart lints; container scan recorded.
165. [ ] Rate limits and sign-in limits kept in the database so they hold across several app processes. Proof: test with two app instances.
166. [ ] Admin console: organisation settings, model and transcriber settings, spend, people. Proof: page tests.
167. [ ] Security review of every route against the role table. Proof: `docs/security-review.md`; a test generated from the table.
168. [ ] Blog draft 10: what self-hosted has to mean. Proof: `docs/blog/10-self-hosted.md`.

## October 2027: Patients and languages

169. [ ] Plain-language visit summary run on a live model and reviewed sentence by sentence against the note. Proof: eval table; untraced sentences block approval.
170. [ ] Reading-level check on patient documents, shown to the approver. Proof: test.
171. [ ] Spanish patient summary, each sentence tied to its English note line, approved by a clinician who reads it. Proof: test; example.
172. [ ] Language framework so a community can add languages. Proof: one more language added by following `docs/languages.md`.
173. [ ] Transcription in Spanish and mixed-language visits. Proof: audio eval on made-up recordings.
174. [ ] Patient access link to an approved summary: expiring, single patient, logged. Proof: tests: link dies on time, wrong patient never.
175. [ ] Caregiver summary variant approved separately. Proof: document kind, test.
176. [ ] Large-print and screen-reader friendly patient documents. Proof: accessibility check recorded.
177. [ ] Accessibility pass on the whole app (keyboard, contrast, labels). Proof: `docs/accessibility.md` with the checks run.
178. [ ] After-visit instructions per plan item from the organisation's own approved text library, never generated advice. Proof: test: only library text or the clinician's words appear.
179. [ ] Patient question intake before a visit, marked patient-reported. Proof: test.
180. [ ] Consumer angle page: what a patient gets from a clinic that runs Scribe. Proof: `docs/for-patients.md`.
181. [ ] Solo clinician quick start: one person as clinician and admin. Proof: guide run from a fresh clone.
182. [ ] Mobile review and sign flow polished. Proof: browser test at phone width, screenshots.
183. [ ] Use-case walk-through: a community clinic serving two languages. Proof: `docs/use-cases/community-clinic.md`.
184. [ ] Blog draft 11: a visit summary a patient can read. Proof: `docs/blog/11-patient-summary.md`.

## November 2027: Hardening and 1.0

185. [ ] Outside security review, findings fixed or listed. Proof: `SECURITY.md` updated with the date and scope.
186. [ ] Load test on a modest server: notes drafted per hour with a local model. Proof: numbers measured and published with the method.
187. [ ] Upgrade path: every migration from the first release runs on a copy of old data. Proof: test matrix.
188. [ ] Plugin points for a builder: new document kind, new fact kind, new provider, each in one file. Proof: three example plugins in `examples/`.
189. [ ] Builder guide: fork to a product in a day. Proof: `docs/builders.md`, followed once from scratch.
190. [ ] Documentation site built from `docs/`. Proof: site builds in CI.
191. [ ] Every feature has a made-up example produced by the real flow and pinned by a test. Proof: a test lists features and their example files.
192. [ ] Clinician review round on the evaluation set, results published with the reviewers' consent. Proof: `docs/clinician-review-results.md`.
193. [ ] Known issues triaged: each fixed, scheduled or stated as a limit. Proof: `KNOWN_ISSUES.md` dated.
194. [ ] Deployment guides for three common setups. Proof: each run once and recorded.
195. [ ] Comparison page against paid and open scribes, re-read from their sites that month. Proof: `docs/STATE-OF-THE-ART.md` refreshed with dates.
196. [ ] Licence and notice check of every dependency. Proof: `THIRD_PARTY.md` generated; test fails on a new copyleft dependency.
197. [ ] Release 1.0 checklist: the Jetty Standard, item by item. Proof: `docs/release-1.0.md` all ticked.
198. [ ] Case study drafts with made-up organisations for clinic, hospital and builder. Proof: three files.
199. [ ] Roadmap for year two written from what users asked for. Proof: `ROADMAP.md` extended.
200. [ ] Blog draft 12: one year of building an open scribe. Proof: `docs/blog/12-one-year.md`.
