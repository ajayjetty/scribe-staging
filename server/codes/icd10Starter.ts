/**
 * A STARTER LIST OF ICD-10-CM CODES for the demo and for tests.
 *
 * ICD-10-CM is published for free download by the US National Center for Health Statistics
 * (https://www.cdc.gov/nchs/icd/icd-10-cm/files.html). Its exact reuse terms were not verified by the builders.
 * This is a short list of common codes, not the code set. Check every code against the current
 * official release before use. `terms` are the plain words that make the stand-in suggest a code;
 * a real model reads the note instead.
 *
 * CPT codes are not included: that code set is owned by the American Medical Association and needs a licence.
 */
import type { CatalogCode } from "../model/types";

export const ICD10_STARTER: CatalogCode[] = [
  { code: "I10", description: "Essential (primary) hypertension", terms: ["high blood pressure", "hypertension"] },
  { code: "E11.9", description: "Type 2 diabetes mellitus without complications", terms: ["type 2 diabetes"] },
  { code: "J02.9", description: "Acute pharyngitis, unspecified", terms: ["sore throat", "pharyngitis"] },
  { code: "J06.9", description: "Acute upper respiratory infection, unspecified", terms: ["upper respiratory infection", "common cold"] },
  { code: "J45.909", description: "Unspecified asthma, uncomplicated", terms: ["asthma"] },
  { code: "M25.561", description: "Pain in right knee", terms: ["right knee pain", "pain in the right knee"] },
  { code: "M25.562", description: "Pain in left knee", terms: ["left knee pain", "pain in the left knee"] },
  { code: "M54.50", description: "Low back pain, unspecified", terms: ["low back pain", "lower back pain"] },
  { code: "R51.9", description: "Headache, unspecified", terms: ["headache"] },
  { code: "R05.9", description: "Cough, unspecified", terms: ["cough"] },
  { code: "E78.5", description: "Hyperlipidemia, unspecified", terms: ["high cholesterol", "hyperlipidemia"] },
  { code: "K21.9", description: "Gastro-esophageal reflux disease without esophagitis", terms: ["acid reflux", "reflux disease", "gerd"] },
  { code: "N39.0", description: "Urinary tract infection, site not specified", terms: ["urinary tract infection", "bladder infection"] },
  { code: "F41.1", description: "Generalized anxiety disorder", terms: ["generalized anxiety"] },
  { code: "G47.00", description: "Insomnia, unspecified", terms: ["insomnia"] },
  { code: "R53.83", description: "Other fatigue", terms: ["fatigue"] },
];
