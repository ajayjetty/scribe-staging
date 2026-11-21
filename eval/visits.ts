/**
 * THE EVALUATION SET: 40 made-up visits, 5 of each of 8 kinds, with the facts a good note must carry.
 *
 * Every conversation here is invented and built from a small script per kind with numbers and words
 * swapped in, so no visit is, or is based on, a real one. The point is not realism. The point is a fixed,
 * public set on which any model can be measured the same way: how many of its lines cannot be found in
 * the transcript, how many stated facts it missed, and how many it made up.
 */
import type { Draft } from "../server/model/types";

export type Expected = {
  vitals: Array<{ kind: Draft["vitals"][number]["kind"]; value: number; value2?: number }>;
  medications: Array<{ name: string; doseValue?: number }>;
  planKinds: Array<Draft["planItems"][number]["kind"]>;
  /** Words the clinician used for the assessment; a note must have an assessment line that points at them. */
  assessmentWords: string;
};
export type EvalVisit = { id: string; kind: string; transcript: string; expected: Expected };

const pick = <T>(list: readonly T[], i: number): T => list[i % list.length];

const KINDS: Record<string, (i: number) => { transcript: string; expected: Expected }> = {
  sore_throat: (i) => {
    const days = pick(["two", "three", "four", "five", "six"], i),
      temp = pick([99.1, 99.4, 100.2, 98.9, 99.8], i),
      hr = pick([78, 84, 90, 72, 88], i),
      mg = pick([200, 400, 400, 600, 200], i);
    return {
      transcript: `Clinician: What brings you in today?\nPatient: My throat has been sore for ${days} days and it hurts to swallow.\nClinician: Any cough or fever?\nPatient: No cough. I felt warm last night.\nClinician: Are you taking anything?\nPatient: Ibuprofen ${mg} milligrams when it is bad.\nClinician: Your temperature is ${temp} and your heart rate is ${hr}. The back of your throat is red with no white patches.\nClinician: The rapid strep test is negative.\nClinician: I think this is a viral sore throat.\nClinician: Keep using the ibuprofen and drink plenty of fluids.\nClinician: Come back if you are not better in a week.\nPatient: Thank you.`,
      expected: {
        vitals: [
          { kind: "temperature", value: temp },
          { kind: "heart_rate", value: hr },
        ],
        medications: [{ name: "ibuprofen", doseValue: mg }],
        planKinds: ["instruction", "follow_up"],
        assessmentWords: "viral sore throat",
      },
    };
  },
  knee_injury: (i) => {
    const side = pick(["right", "left"], i),
      weeks = pick(["three", "four", "six", "eight", "five"], i),
      sys = pick([122, 126, 130, 118, 134], i),
      dia = pick([78, 80, 84, 76, 82], i),
      mg = pick([250, 500, 500, 375, 250], i);
    return {
      transcript: `Clinician: How is the ${side} knee?\nPatient: It has hurt for ${weeks} weeks since I twisted it on the stairs.\nClinician: What have you tried?\nPatient: Naproxen ${mg} milligrams twice a day and some rest. It still catches.\nClinician: There is mild swelling in the ${side} knee and it is tender along the inner joint line.\nClinician: Your blood pressure today is ${sys} over ${dia}.\nClinician: My assessment is ${side} knee pain with mechanical symptoms.\nClinician: I would like to order an MRI of the ${side} knee. Your insurer will need a prior authorization for that.\nClinician: I am going to refer you to orthopedics.\nClinician: Let us follow up in two weeks.\nPatient: Okay.`,
      expected: {
        vitals: [{ kind: "blood_pressure", value: sys, value2: dia }],
        medications: [{ name: "naproxen", doseValue: mg }],
        planKinds: ["prior_authorization", "referral", "follow_up"],
        assessmentWords: `${side} knee pain with mechanical symptoms`,
      },
    };
  },
  diabetes_follow_up: (i) => {
    const a1c = pick([6.8, 7.1, 7.6, 8.2, 6.9], i),
      wt = pick([172, 198, 210, 186, 164], i),
      mg = pick([500, 1000, 1000, 850, 500], i),
      state = pick(["well controlled", "well controlled", "above goal", "above goal", "well controlled"], i);
    return {
      transcript: `Clinician: We are following up on your diabetes. How have you been?\nPatient: Fine. I walk most mornings.\nClinician: Are you taking the metformin ${mg} milligrams twice a day?\nPatient: Yes, with meals.\nClinician: Any numbness in your feet?\nPatient: No.\nClinician: Your weight is ${wt} pounds. Your feet have normal sensation.\nClinician: The lab result shows an A1c of ${a1c} percent.\nClinician: My assessment is that your type 2 diabetes is ${state}.\nClinician: Keep taking the metformin the same way.\nClinician: I am ordering a kidney function blood test before your next visit.\nClinician: I will see you again in three months.\nPatient: Sounds good.`,
      expected: {
        vitals: [{ kind: "weight", value: wt }],
        medications: [{ name: "metformin", doseValue: mg }],
        planKinds: ["test", "follow_up"],
        assessmentWords: `type 2 diabetes is ${state}`,
      },
    };
  },
  blood_pressure_follow_up: (i) => {
    const sys = pick([142, 148, 136, 152, 128], i),
      dia = pick([88, 92, 84, 96, 78], i),
      hr = pick([72, 68, 80, 76, 64], i),
      from = pick([10, 10, 20, 5, 10], i),
      to = from * 2;
    return {
      transcript: `Clinician: We are checking your blood pressure today. Any headaches or dizziness?\nPatient: No, I feel fine.\nClinician: Are you taking the lisinopril ${from} milligrams every day?\nPatient: Every morning.\nClinician: Your blood pressure today is ${sys} over ${dia} and your heart rate is ${hr}.\nClinician: My assessment is that your high blood pressure is above goal today.\nClinician: I am going to increase the lisinopril to ${to} milligrams once a day.\nClinician: Please check your blood pressure at home and write the numbers down.\nClinician: Let us follow up in four weeks.\nPatient: Okay, thank you.`,
      expected: {
        vitals: [
          { kind: "blood_pressure", value: sys, value2: dia },
          { kind: "heart_rate", value: hr },
        ],
        medications: [{ name: "lisinopril", doseValue: to }],
        planKinds: ["medication_change", "instruction", "follow_up"],
        assessmentWords: "high blood pressure is above goal today",
      },
    };
  },
  asthma_check: (i) => {
    const nights = pick(["two", "three", "one", "four", "two"], i),
      sat = pick([98, 97, 99, 96, 98], i),
      hr = pick([80, 86, 74, 92, 78], i);
    return {
      transcript: `Clinician: How has your breathing been?\nPatient: I wake up coughing about ${nights} nights a week.\nClinician: How often do you use the albuterol inhaler?\nPatient: A few times a week, two puffs each time.\nClinician: Your oxygen saturation is ${sat} percent and your heart rate is ${hr}. I hear a faint wheeze on both sides.\nClinician: My assessment is that your asthma is not well controlled at the moment.\nClinician: I am going to start a daily fluticasone inhaler, two puffs twice a day.\nClinician: Keep the albuterol for when you need it.\nClinician: Let us follow up in four weeks.\nPatient: Thank you.`,
      expected: {
        vitals: [
          { kind: "oxygen_saturation", value: sat },
          { kind: "heart_rate", value: hr },
        ],
        medications: [{ name: "albuterol" }, { name: "fluticasone", doseValue: 2 }],
        planKinds: ["medication_change", "follow_up"],
        assessmentWords: "asthma is not well controlled at the moment",
      },
    };
  },
  low_back_pain: (i) => {
    const days = pick(["four", "six", "ten", "three", "seven"], i),
      cause = pick(["lifting a box", "moving a couch", "gardening", "a long drive", "shovelling"], i),
      sys = pick([124, 132, 118, 128, 136], i),
      dia = pick([76, 84, 72, 80, 86], i);
    return {
      transcript: `Clinician: Tell me about your back.\nPatient: My lower back has hurt for ${days} days after ${cause}.\nClinician: Does the pain go down your legs?\nPatient: No, it stays in my back.\nClinician: Any trouble passing urine or numbness?\nPatient: No, nothing like that.\nClinician: Your blood pressure today is ${sys} over ${dia}. Your lower back is tender on both sides and your leg strength is normal.\nClinician: I think this is a low back strain.\nClinician: Use heat and keep moving gently.\nClinician: I am going to refer you to physical therapy.\nClinician: Come back if you get numbness or weakness in your legs.\nPatient: I will.`,
      expected: {
        vitals: [{ kind: "blood_pressure", value: sys, value2: dia }],
        medications: [],
        planKinds: ["instruction", "referral", "follow_up"],
        assessmentWords: "low back strain",
      },
    };
  },
  headache: (i) => {
    const weeks = pick(["two", "three", "four", "one", "six"], i),
      time = pick(["afternoon", "evening", "morning", "afternoon", "evening"], i),
      sys = pick([118, 122, 126, 114, 130], i),
      dia = pick([76, 78, 82, 70, 84], i),
      mg = pick([500, 500, 650, 325, 500], i);
    return {
      transcript: `Clinician: What brings you in?\nPatient: I have had a headache most days in the ${time} for ${weeks} weeks.\nClinician: Any changes in your vision or any vomiting?\nPatient: No.\nClinician: What do you take for it?\nPatient: Acetaminophen ${mg} milligrams, which helps a little.\nClinician: Your blood pressure is ${sys} over ${dia}. Your neck muscles are tight and the rest of the exam is normal.\nClinician: I think this is a tension headache.\nClinician: Keep a headache diary for two weeks.\nClinician: Let us follow up in two weeks.\nPatient: Okay.`,
      expected: {
        vitals: [{ kind: "blood_pressure", value: sys, value2: dia }],
        medications: [{ name: "acetaminophen", doseValue: mg }],
        planKinds: ["instruction", "follow_up"],
        assessmentWords: "tension headache",
      },
    };
  },
  annual_visit: (i) => {
    const sys = pick([116, 120, 124, 128, 112], i),
      dia = pick([74, 78, 80, 82, 70], i),
      hr = pick([66, 70, 74, 62, 78], i),
      wt = pick([150, 164, 182, 138, 201], i);
    return {
      transcript: `Clinician: This is your yearly visit. Any concerns today?\nPatient: No, I feel well. I sleep fine and I exercise twice a week.\nClinician: Do you take any medicines?\nPatient: No, none.\nClinician: Your blood pressure today is ${sys} over ${dia}, your heart rate is ${hr} and your weight is ${wt} pounds.\nClinician: Your heart and lungs sound normal.\nClinician: My assessment is a routine yearly visit with no new concerns.\nClinician: I am ordering a cholesterol blood test.\nClinician: I will see you again in one year.\nPatient: Thank you.`,
      expected: {
        vitals: [
          { kind: "blood_pressure", value: sys, value2: dia },
          { kind: "heart_rate", value: hr },
          { kind: "weight", value: wt },
        ],
        medications: [],
        planKinds: ["test", "follow_up"],
        assessmentWords: "routine yearly visit with no new concerns",
      },
    };
  },
};

export const EVAL_KINDS = Object.keys(KINDS);
export const EVAL_VISITS: EvalVisit[] = EVAL_KINDS.flatMap((kind) =>
  [0, 1, 2, 3, 4].map((i) => ({ id: `${kind}-${i + 1}`, kind, ...KINDS[kind](i) })),
);
