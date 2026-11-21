# State of the art: AI scribes, clinical documentation and healthcare administrative automation

Researched 2026-11-20 and 2026-11-21 from public pages. Every fact has a link. Where something could not be verified it says "unknown". No figures are invented; vendor statistics were left out on purpose. This is a map for building, not advice of any kind.

How to read the "Source" notes: **primary** means the organisation's own page or a standards body; **secondary** means press or an analysis, which should be checked again before it is repeated in public.

## 1. Paid AI scribes

Read from each vendor's own home page on 2026-11-20 (primary). "Not stated" means the page does not say it.

| Product | Capture, as the page puts it | Outputs the page states | Open source or self-hosted | Price published | Page |
|---|---|---|---|---|---|
| Abridge | "Captures the conversation in real time" | notes, coding, orders, patient summaries | not stated | no | [abridge.com](https://www.abridge.com/) |
| Microsoft Dragon Copilot | ambient capture of multi-party, multilingual conversations, or on-demand recordings | customizable notes, coding suggestions, referral letters, after-visit summaries | not stated | no | [microsoft.com](https://www.microsoft.com/en-us/health-solutions/clinical-workflow/dragon-copilot) |
| Suki | captures the patient conversation; voice-enabled editing | notes, patient instructions, orders, coding | not stated | no | [suki.ai](https://www.suki.ai/) |
| Nabla | captures the patient-clinician conversation; separate dictation product | structured notes, E/M and ICD-10 coding suggestions; referral letter and patient summary listed on the French section | not stated; mentions API access | no | [nabla.com](https://www.nabla.com/) |
| Freed | turns patient conversations into notes; says it does not store recordings | notes, ICD-10 and CPT coding suggestions, patient instructions and letters | not stated | yes | [getfreed.ai](https://www.getfreed.ai/) |
| Heidi | live capture, dictation, telehealth audio | notes, referrals and letters, patient recap, insurer forms, prior-authorization flags | not stated | yes | [heidihealth.com](https://www.heidihealth.com/) |
| DeepScribe | ambient capture | documentation, automated coding (E/M, ICD-10, HCC) | not stated | no | [deepscribe.ai](https://www.deepscribe.ai/) |
| Ambience Healthcare | "ambient AI" | notes, orders, instructions, coding classifications | not stated | no | [ambiencehealthcare.com](https://www.ambiencehealthcare.com/) |

What the paid field has in common, from those pages: capture of the live conversation, notes shaped to specialty, coding suggestions, and writing into the record system. None of the eight pages states that the product is open source or can be self-hosted.

**The record-system vendors now ship their own.** Epic made its own "AI Charting" broadly available to its customers on 2026-02-04, after announcing it in August 2025; it listens during the visit and drafts notes and orders inside the record. Customers can keep third-party scribes. Its price is not public. Source: secondary ([HLTH](https://hlth.com/insights/news/epic-releases-native-ai-charting-for-integrated-clinical-documentation-2026-02-06), [STAT](https://www.statnews.com/2026/02/04/epic-ai-charting-ambient-scribe-abridge-microsoft/)). Canvas Medical, a record-system vendor, released Hyperscribe as an open-source AI copilot in March 2025; secondary ([Fierce Healthcare](https://www.fiercehealthcare.com/ai-and-machine-learning/emr-company-canvas-medical-launches-hyperscribe-open-source-ai-copilot)). Its licence: unknown (not checked).

## 2. Open-source scribes

| Project | What it is | Licence | Notes | Source |
|---|---|---|---|---|
| Berta | Modular platform for AI clinical documentation, built with Alberta Health Services. A peer-reviewed implementation report covers nine months of use by emergency physicians. The health-system deployment itself was closed and tied to the system's own data cloud; refinements went into the open release. | Apache 2.0 | The strongest evidence base of the open projects | [JMIR Med Inform 2026](https://medinform.jmir.org/2026/1/e105385), [arXiv](https://arxiv.org/abs/2603.23513), [code](https://github.com/phairlab/berta-ai-scribe) |
| OpenScribe | Records, transcribes and drafts structured notes | MIT (as listed by search; not re-checked) | Uses hosted model services by default | [GitHub](https://github.com/Pl4tt/OpenScribe) |
| Open Medical Scribe | Web, desktop and command-line scribe that positions itself as fully local; says notes are drafts needing clinical review | unknown | | [project page](https://birgermoell.github.io/open-medical-scribe/) |
| FreeScribe | SOAP notes from a conversation using local Whisper and a local model runner | unknown | | [GitHub](https://github.com/ClinicianFOCUS/FreeScribe) |
| AI-Scribe | Local scribe by a practising clinician | unknown | | [GitHub](https://github.com/1984Doc/AI-Scribe) |

What was not found in any open project's public description: a wall between organisations, an audit trail, signing enforced in the database, a checked source for every line of the note, or paperwork (referral, prior authorization, patient summary) filled into an organisation's own forms. Whether any of them has these is unknown: the code of each was not read. Activity and adoption of each project: unknown.

A paid vendor's view, for balance: Suki argues that building a scribe from open models is harder than it looks, mainly because general models were not built for clinical documentation ([Suki blog](https://www.suki.ai/blog/why-building-your-own-ambient-scribe-with-open-source-llms-is-harder-than-it-looks/)). That is the risk Scribe answers with a checked source on every line and a clinician's signature.

## 3. Speech to text that can run on your own servers

| Library | Use | Licence | Source |
|---|---|---|---|
| whisper.cpp | Whisper speech recognition in C/C++, runs on a laptop or server with no outside call | MIT (Debian lists the main code as Expat, the same terms; some bundled parts carry other licences) | [Debian copyright file](https://tracker.debian.org/media/packages/w/whisper.cpp/copyright-1.8.6dfsg-2) |
| faster-whisper | Whisper reimplemented on CTranslate2, by SYSTRAN | MIT | [README](https://github.com/SYSTRAN/faster-whisper) |
| pyannote.audio | Who spoke when (speaker diarization) | Toolkit MIT; the pretrained pipelines are gated and need acceptance of their own terms and an access token | [setup notes](https://github.com/Softcatala/whisper-ctranslate2) (secondary) |

Accuracy of any of these on clinical speech: unknown here. It has to be measured on made-up recordings before any claim.

## 4. Standards for getting data in and out of record systems

**FHIR and US Core.** Clinical notes are exchanged as FHIR R4 `DocumentReference` resources. The US Core guide requires note types to use LOINC codes and requires support for a set of common clinical note types. Guidance for *writing* notes into a record system (create with POST, update with PUT, SMART scopes for create and update) is new in the US Core 9.0.0 ballot, so write support across record systems should be assumed uneven until tested. Source: primary ([US Core, writing clinical notes](https://hl7.org/fhir/us/core/2026Jan/writing-clinical-notes.html), [DocumentReference profile](https://www.hl7.org/fhir/us/core/StructureDefinition-us-core-documentreference.html)).

**Prior authorization.** The CMS Interoperability and Prior Authorization final rule (CMS-0057-F) requires affected payers to offer a Prior Authorization API; operational requirements started 2026-01-01. The API compliance date is reported as 2027-01-01 by a secondary source; confirm against the rule text. CMS names three HL7 Da Vinci guides: Coverage Requirements Discovery (is authorization needed), Documentation Templates and Rules (gather what the payer asks for), and Prior Authorization Support (send the request and get the decision). A separate proposal (CMS-0062-P, April 2026) would extend electronic prior authorization to drugs under the medical benefit; it was a proposal when read. Sources: primary ([CMS fact sheet](https://www.cms.gov/newsroom/fact-sheets/cms-interoperability-and-prior-authorization-final-rule-cms-0057-f), [CMS workflow](https://www.cms.gov/files/document/prior-authorization-api-workflow-cms-0057-f.pdf), [CMS list of guides](https://www.cms.gov/priorities/key-initiatives/burden-reduction/implementation-guides-standards/application-programming-interfaces-apis-and-relevant-standards-and-implementation-guides-igs)).

**Other formats.** HL7 version 2 messages and C-CDA documents are still widely used between systems. Nothing was verified about them for this document: unknown, to be researched when that work starts.

**Open platforms to test against.**

| Project | What it is | Licence | Source |
|---|---|---|---|
| Medplum | FHIR-native developer platform (server, SDKs, components) | Apache 2.0 for most of it; some services are commercial | [medplum.com/open-source](https://www.medplum.com/open-source) |
| OpenEMR | A complete record and practice management system | GPL | secondary ([overview](https://www.mindbowser.com/open-source-ehr/)) |
| HAPI FHIR | Java library for building FHIR servers | unknown (not verified here) | secondary, same overview |
| OpenMRS | A complete record system used widely in global health | unknown (not verified here) | secondary, same overview |
| Synthea | Generator of synthetic patients with whole made-up histories; exports FHIR R4 | Apache 2.0; its synthetic data is described as public domain | [Synthea wiki](https://github.com/synthetichealth/synthea/wiki/DPG), [FHIR export](https://github.com/synthetichealth/synthea/wiki/HL7-FHIR) |

Synthea matters for this project: it gives longitudinal made-up patients, so analysis features can be built and demonstrated with no real data.

## 5. Code sets and their terms

| Code set | Terms | Source |
|---|---|---|
| ICD-10-CM | Published for free download by the US National Center for Health Statistics, created under authorization by the World Health Organization. An explicit reuse licence for the code files was not found: treat exact terms as unknown and link to the official files instead of claiming a status. | [CDC NCHS files](https://www.cdc.gov/nchs/icd/icd-10-cm/files.html) |
| CPT | Owned by the American Medical Association. Any product that contains CPT codes and is distributed needs a distribution licence, however few codes it uses. A royalty-free development licence exists for building and testing. | [AMA licensing](https://www.ama-assn.org/practice-management/cpt/ama-cpt-licensing-overview), [AMA developer program](https://www.ama-assn.org/practice-management/cpt/cpt-developer-program) |
| SNOMED CT | Free to use in the United States and other member countries through the UMLS licence; fees may apply elsewhere | [NLM UMLS](https://www.nlm.nih.gov/databases/umls.html) |
| RxNorm | The codes are public domain as a US government work; the full release needs a free UMLS licence and includes other sources with their own terms | [RxNorm terms](https://www.nlm.nih.gov/research/umls/rxnorm/docs/termsofservice.html) |
| LOINC | No cost, under the licence published by LOINC | [HL7 terminology licence page](https://terminology.hl7.org/license.html) |

Consequence for an MIT project: ship no CPT content. Let the deploying organisation load its own licensed files. Scribe already does this.

## 6. Libraries behind real enterprise work

Each row names a library, a real use, and the proof Scribe would need before saying it works. Every analysis output is shown as an **association for a clinician or analyst to review, never as a diagnosis or a causal claim**.

| Library | Licence | Enterprise use case | Proof needed in Scribe |
|---|---|---|---|
| statsmodels (`MixedLM`, GEE) | BSD 3-clause ([docs](https://www.statsmodels.org/stable/mixed_linear.html), [licence copy](https://docs.oracle.com/cd/G42403_01/license-oas/statsmodels-version-0.13.0.html)) | Trends across visits with repeated measures per patient: for example how a measured value moves over visits across a cohort, with each patient as their own baseline. Its documentation describes mixed models as the tool for longitudinal designs with several observations per subject. | A test on Synthea patients where a known planted trend is recovered, and a screen that says "association, not cause" |
| lifelines | MIT on current releases ([PyPI](https://pypi.org/project/lifelines/), [paper](https://joss.theoj.org/papers/10.21105/joss.01317.pdf)) | Time-to-event questions in operations and quality: time from referral to completed appointment, time from prior-authorization request to decision, time to follow up | A test with planted delays on made-up referrals; the curve shown with its counts |
| OHDSI OMOP common data model and ATLAS | ATLAS: Apache 2.0 ([Mount Sinai description](https://labs.icahn.mssm.edu/msdw/about-atlas/)) | Cohort definition and characterization on a standard model shared across institutions; a cohort there is a set of people meeting criteria over a span of time | An export of Scribe's typed facts to OMOP tables that loads into a stock OMOP database |
| Synthea | Apache 2.0 (above) | Made-up longitudinal patients for demos, tests and benchmarks | A loader that imports a Synthea FHIR bundle into Scribe's typed tables |
| pdf-lib | MIT ([npm](https://www.npmjs.com/package/pdf-lib)) | Filling fixed PDF forms that payers and agencies publish: prior-authorization forms, referral forms, claim forms | A made-up PDF form filled from a signed note, with the same source-per-blank table Word documents have |
| pandas, scikit-learn, DuckDB | unknown here (not verified in this research) | Tabular work, simple models and fast local queries behind operational and quality reports | To be verified when the analysis work starts |
| Scribe's own Word form filler (`server/engine/docx.ts`) | MIT | Referral letters, prior-authorization letters and summaries in the organisation's own letterhead | Done: tests and examples in `docs/examples/` |

**Form filling is the centre of the administrative work.** The paid pages above list letters and insurer forms as outputs, and the CMS rule is moving prior authorization to structured requests. Scribe's position is to fill the form from typed fields with a source on every blank, and to hold it for a clinician's approval.

## 7. Regulation, read carefully and claimed never

The US Food and Drug Administration reissued its guidance on clinical decision support software in January 2026. It addresses which decision-support functions fall outside the definition of a device. Law-firm summaries say the agency has previously treated software that only helps with clinical documentation as administrative support, and that the 2026 guidance does not speak to generative AI. How this applies to any particular scribe: unknown, and a question for the deploying organisation's own counsel. Sources: primary ([FDA guidance page](https://www.fda.gov/regulatory-information/search-fda-guidance-documents/clinical-decision-support-software)); secondary ([Covington](https://www.cov.com/en/news-and-insights/insights/2026/01/5-key-takeaways-from-fdas-revised-clinical-decision-support-cds-software-guidance)).

Scribe's wording stays as it is: it gives no medical advice, makes no diagnosis, is not a medical device, and makes no claim of any compliance or certification. Features are designed to stay on the documentation and administration side: it writes down what was said, fills forms from the signed note, and shows associations in data for a person to review.

## 8. Gap list: Scribe against the state of the art

"Have" means built and tested in this repository today.

| Area | State of the art | Scribe today | Gap |
|---|---|---|---|
| Capture | Live ambient audio, telehealth audio, dictation | Typed, pasted or uploaded transcript | **Largest gap.** No audio at all |
| Speaker separation | Multi-party conversations | Speaker labels only if the transcript has them | No diarization |
| Note formats | Specialty-specific, customizable per clinician | Four fixed formats | No specialty templates, no per-clinician style |
| Source of each line | Stated by few; not verifiable from public pages | Every line carries checked transcript words; untraced lines block signing | **Ahead**, as far as public pages show |
| Clinician sign-off | Stated unevenly on vendor pages | Enforced in the app and in the database | **Ahead** in enforcement |
| Orders | Several vendors draft orders | Plan items only, no orders | Not built |
| Coding | ICD-10, E/M, CPT, HCC suggestions | ICD-10-CM suggestions from a short starter list, with source words | Full code set load, E/M support, bring-your-own CPT, HCC |
| Referral letters | Listed by Microsoft, Heidi, Nabla | Filled into the organisation's own Word file with a source per blank | PDF forms, tracking after sending |
| Prior authorization | Heidi lists flags; payers moving to FHIR APIs | A filled letter | Payer forms in PDF, Da Vinci drafts, status tracking, appeals |
| Patient summaries | Listed by most | Filled summary, approval required | Plain-language rewrite not yet run on a live model; no other languages; no patient delivery |
| Record-system integration | Deep, vendor by vendor; Epic ships its own | None | FHIR export, SMART launch, write-back |
| Open source and self-hosting | Not stated by any paid vendor | MIT, self-hosted, local model possible | **Ahead** |
| Wall between organisations, audit trail | Not visible on public pages | Row rules with no off switch; audit trail the app cannot rewrite | **Ahead** among open projects, as far as their descriptions show |
| Longitudinal analysis | Not a scribe feature on the pages read; done in separate tools such as OHDSI | None | Timeline, trends, cohorts, operational and quality reports |
| Administrative work queues | Partly (Heidi lists tasks and forms) | None | Queues for referrals and authorizations, reminders, deadlines |
| Enterprise sign-in | Expected | Password only | Single sign-on, second factor, password reset |
| Languages | Multilingual capture stated by Microsoft | English only | Other languages |
| Evidence | Berta has a peer-reviewed report | None; no clinician has reviewed output | An evaluation set and a clinician review |
| Deployment proof | Hosted products | Runs from a fresh clone and on PostgreSQL 17; Docker compose never run | Run compose; publish a deploy guide |

The roadmap in `ROADMAP.md` closes these gaps in order of what a clinic feels first: audio, then model quality, then paperwork depth, coding, integration, prior authorization, staff work queues, analysis, enterprise controls, patients and languages, and a hardened 1.0.
