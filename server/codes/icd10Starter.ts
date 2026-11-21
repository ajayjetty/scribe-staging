/**
 * A STARTER LIST OF ICD-10-CM CODES for the demo and for tests.
 *
 * ICD-10-CM is published for free download by the US National Center for Health Statistics
 * (https://www.cdc.gov/nchs/icd/icd-10-cm/files.html). Its exact reuse terms were not verified by the builders.
 * This is a short list of common codes, not the code set. Check every code against the current
 * official release before use. A model reads the signed note and picks from this list; code only checks
 * that a picked code is on the list and that its quoted words are in the note.
 *
 * CPT codes are not included: that code set is owned by the American Medical Association and needs a licence.
 */
import type { CatalogCode } from "../model/types";

export const ICD10_STARTER: CatalogCode[] = [
  { code: "I10", description: "Essential (primary) hypertension" },
  { code: "E11.9", description: "Type 2 diabetes mellitus without complications" },
  { code: "J02.9", description: "Acute pharyngitis, unspecified" },
  { code: "J06.9", description: "Acute upper respiratory infection, unspecified" },
  { code: "J45.909", description: "Unspecified asthma, uncomplicated" },
  { code: "M25.561", description: "Pain in right knee" },
  { code: "M25.562", description: "Pain in left knee" },
  { code: "M54.50", description: "Low back pain, unspecified" },
  { code: "R51.9", description: "Headache, unspecified" },
  { code: "R05.9", description: "Cough, unspecified" },
  { code: "E78.5", description: "Hyperlipidemia, unspecified" },
  { code: "K21.9", description: "Gastro-esophageal reflux disease without esophagitis" },
  { code: "N39.0", description: "Urinary tract infection, site not specified" },
  { code: "F41.1", description: "Generalized anxiety disorder" },
  { code: "G47.00", description: "Insomnia, unspecified" },
  { code: "R53.83", description: "Other fatigue" },
];
