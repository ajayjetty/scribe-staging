/**
 * MADE-UP DEMO VISITS. Every person, organisation, number and conversation here is invented for
 * the demo. None of it is, or is based on, a real patient or a real visit.
 *
 * Each visit has a transcript and a recorded draft: what a model handed back for that transcript,
 * kept as a file so the demo runs with no model key. The recorded draft goes through the same
 * checks as a live one, so a line whose words are not in the transcript would still be flagged.
 */
import type { Draft } from "../model/types";

export type DemoVisit = {
  key: string;
  visitType: string;
  reason: string;
  transcript: string;
  recorded: RecordedDraft;
  /** Recorded code picks for the recorded draft's assessment lines: a code from the starter list and the note's words it rests on. */
  recordedCodes: Array<{ code: string; quote: string }>;
};
/** Recorded in the four parts every format has; the stand-in places each line in the chosen format's section. */
export type RecordedDraft = Omit<Draft, "items"> & {
  items: Array<{ part: "history" | "exam" | "assessment" | "plan"; text: string; quote: string }>;
};

const soreThroat = `Clinician: Good morning. What brings you in today?
Patient: My throat has been sore for about three days and it hurts to swallow.
Clinician: Any fever or cough?
Patient: I had a low fever on the first night. No cough, but my nose is a bit runny.
Clinician: Has anyone at home been sick?
Patient: My daughter had a cold last week.
Clinician: Are you taking anything for it?
Patient: Just ibuprofen 400 milligrams when it gets bad, maybe twice a day.
Clinician: Any allergies to medicines?
Patient: No, none that I know of.
Clinician: Let me take a look. Your temperature is 99.1 and your heart rate is 78. The back of your throat is red with no white patches. Your neck glands are not swollen and your lungs are clear.
Clinician: I did a rapid strep test and it came back negative.
Clinician: I think this is a viral sore throat. It should get better on its own in a few days.
Clinician: Keep using the ibuprofen as you have been, drink plenty of fluids, and try warm salt water gargles.
Clinician: If you are not better in a week, or if you get a high fever or trouble swallowing liquids, come back and see me.
Patient: Okay, thank you.`;

const kneePain = `Clinician: Hi, good to see you again. How is the right knee doing?
Patient: Not good. It has been hurting for about six weeks now, since I twisted it stepping off a ladder.
Clinician: Where does it hurt the most?
Patient: On the inside of the knee. It catches sometimes and it gave way on the stairs twice last week.
Clinician: What have you tried so far?
Patient: I did the physical therapy you sent me to, four weeks of it, and I have been taking naproxen 500 milligrams twice a day. Neither has helped much.
Clinician: Any swelling?
Patient: It swells up by the evening most days.
Clinician: Let me examine it. There is a small amount of swelling in the right knee. It is tender along the inner joint line. Bending is limited to about 110 degrees and the twisting test brings on the pain with a click.
Clinician: Your blood pressure today is 126 over 80.
Clinician: My assessment is right knee pain with mechanical symptoms, and I am concerned about a tear of the medial meniscus.
Clinician: I would like to order an MRI of the right knee without contrast. Your insurer will need a prior authorization for that, so my staff will send the request.
Clinician: I am also going to refer you to orthopedics for an evaluation of the knee.
Clinician: Keep taking the naproxen with food, and avoid squatting and twisting until we know more.
Clinician: Let us follow up in two weeks, after the MRI.
Patient: That sounds good. Thank you.`;

const chronicFollowUp = `Clinician: Welcome back. We are following up on your diabetes and your blood pressure today. How have you been?
Patient: Pretty good overall. I have been walking for thirty minutes most mornings.
Clinician: Are you taking the metformin 1000 milligrams twice a day?
Patient: Yes, every day with breakfast and dinner. No stomach upset.
Clinician: And the lisinopril 10 milligrams once a day?
Patient: Yes, every morning. I have not missed any.
Clinician: Any dizziness, chest pain, or numbness in your feet?
Patient: No, none of those.
Clinician: Have you been checking your sugar at home?
Patient: Most mornings. It is usually between 110 and 130 before breakfast.
Clinician: Good. Your blood pressure today is 142 over 88 and your heart rate is 72. Your weight is 198 pounds, which is down four pounds since the last visit.
Clinician: Your feet look healthy, with normal sensation and good pulses.
Clinician: The lab result from last week shows an A1c of 7.1 percent.
Clinician: My assessment is that your type 2 diabetes is well controlled, and your high blood pressure is above goal today.
Clinician: I am going to increase the lisinopril to 20 milligrams once a day.
Clinician: Keep taking the metformin the same way, and keep up the walking.
Clinician: Please check your blood pressure at home a few times a week and write the numbers down.
Clinician: I am ordering a kidney function blood test before your next visit.
Clinician: I will see you again in three months.
Patient: Sounds good. Thank you, doctor.`;

const asthmaCheck = `Clinician: Hello. We are checking in on your asthma today. How has your breathing been?
Patient: Mostly fine, but I have been waking up coughing about two nights a week for the past month.
Clinician: How often are you using the albuterol inhaler?
Patient: About four times a week, two puffs each time. It helps.
Clinician: Any visits to urgent care or the emergency room for your breathing?
Patient: No.
Clinician: Do you smoke, or is there smoke at home?
Patient: No, nobody smokes.
Clinician: Let me listen. Your oxygen saturation is 98 percent and your heart rate is 80. I hear a faint wheeze at the end of breathing out on both sides.
Clinician: My assessment is that your asthma is not well controlled at the moment.
Clinician: I am going to start a daily fluticasone inhaler, two puffs twice a day. Rinse your mouth after each use.
Clinician: Keep the albuterol for when you need it.
Clinician: Let us follow up in four weeks to see how you are doing.
Patient: Okay, thank you.`;

export const DEMO_VISITS: Record<string, DemoVisit> = {
  soreThroat: {
    key: "soreThroat",
    visitType: "office",
    reason: "Sore throat",
    transcript: soreThroat,
    recordedCodes: [{ code: "J02.9", quote: "sore throat" }],
    recorded: {
      items: [
        {
          part: "history",
          text: "Sore throat for about three days, with pain on swallowing.",
          quote: "My throat has been sore for about three days and it hurts to swallow.",
        },
        {
          part: "history",
          text: "Low fever on the first night. No cough. Runny nose.",
          quote: "I had a low fever on the first night. No cough, but my nose is a bit runny.",
        },
        { part: "history", text: "Daughter had a cold last week.", quote: "My daughter had a cold last week." },
        {
          part: "history",
          text: "Taking ibuprofen 400 mg as needed, about twice a day.",
          quote: "Just ibuprofen 400 milligrams when it gets bad, maybe twice a day.",
        },
        { part: "history", text: "No known medicine allergies.", quote: "No, none that I know of." },
        { part: "exam", text: "Temperature 99.1, heart rate 78.", quote: "Your temperature is 99.1 and your heart rate is 78." },
        { part: "exam", text: "Back of throat red, no white patches.", quote: "The back of your throat is red with no white patches." },
        {
          part: "exam",
          text: "Neck glands not swollen. Lungs clear.",
          quote: "Your neck glands are not swollen and your lungs are clear.",
        },
        { part: "exam", text: "Rapid strep test negative.", quote: "I did a rapid strep test and it came back negative." },
        { part: "assessment", text: "Viral sore throat, as stated by the clinician.", quote: "I think this is a viral sore throat." },
        {
          part: "plan",
          text: "Continue ibuprofen as before, plenty of fluids, warm salt water gargles.",
          quote: "Keep using the ibuprofen as you have been, drink plenty of fluids, and try warm salt water gargles.",
        },
        {
          part: "plan",
          text: "Return if not better in a week, or with high fever or trouble swallowing liquids.",
          quote: "If you are not better in a week, or if you get a high fever or trouble swallowing liquids, come back and see me.",
        },
      ],
      medications: [
        {
          name: "ibuprofen",
          doseValue: 400,
          doseUnit: "mg",
          route: "oral",
          frequency: "as needed, about twice a day",
          quote: "Just ibuprofen 400 milligrams when it gets bad, maybe twice a day.",
        },
      ],
      vitals: [
        { kind: "temperature", value: 99.1, value2: null, unit: "F", quote: "Your temperature is 99.1" },
        { kind: "heart_rate", value: 78, value2: null, unit: "bpm", quote: "your heart rate is 78" },
      ],
      problems: [{ description: "Viral sore throat", quote: "I think this is a viral sore throat." }],
      planItems: [
        {
          kind: "instruction",
          description: "Continue ibuprofen, fluids, warm salt water gargles",
          target: null,
          quote: "Keep using the ibuprofen as you have been, drink plenty of fluids, and try warm salt water gargles.",
        },
        {
          kind: "follow_up",
          description: "Return if not better in a week, or with high fever or trouble swallowing liquids",
          target: null,
          quote: "If you are not better in a week, or if you get a high fever or trouble swallowing liquids, come back and see me.",
        },
      ],
    },
  },
  kneePain: {
    key: "kneePain",
    visitType: "follow_up",
    reason: "Right knee pain",
    transcript: kneePain,
    recordedCodes: [{ code: "M25.561", quote: "Right knee pain" }],
    recorded: {
      items: [
        {
          part: "history",
          text: "Right knee pain for about six weeks after twisting it stepping off a ladder.",
          quote: "It has been hurting for about six weeks now, since I twisted it stepping off a ladder.",
        },
        {
          part: "history",
          text: "Pain on the inside of the knee. Catching. Gave way on the stairs twice last week.",
          quote: "On the inside of the knee. It catches sometimes and it gave way on the stairs twice last week.",
        },
        {
          part: "history",
          text: "Completed four weeks of physical therapy. Taking naproxen 500 mg twice a day. Little benefit from either.",
          quote:
            "I did the physical therapy you sent me to, four weeks of it, and I have been taking naproxen 500 milligrams twice a day. Neither has helped much.",
        },
        { part: "history", text: "Swelling by the evening most days.", quote: "It swells up by the evening most days." },
        {
          part: "exam",
          text: "Small amount of swelling in the right knee.",
          quote: "There is a small amount of swelling in the right knee.",
        },
        { part: "exam", text: "Tender along the inner joint line.", quote: "It is tender along the inner joint line." },
        {
          part: "exam",
          text: "Bending limited to about 110 degrees. Twisting test brings on pain with a click.",
          quote: "Bending is limited to about 110 degrees and the twisting test brings on the pain with a click.",
        },
        { part: "exam", text: "Blood pressure 126/80.", quote: "Your blood pressure today is 126 over 80." },
        {
          part: "assessment",
          text: "Right knee pain with mechanical symptoms. Clinician is concerned about a tear of the medial meniscus.",
          quote: "My assessment is right knee pain with mechanical symptoms, and I am concerned about a tear of the medial meniscus.",
        },
        {
          part: "plan",
          text: "MRI of the right knee without contrast. Prior authorization needed from the insurer.",
          quote:
            "I would like to order an MRI of the right knee without contrast. Your insurer will need a prior authorization for that, so my staff will send the request.",
        },
        {
          part: "plan",
          text: "Referral to orthopedics for evaluation of the knee.",
          quote: "I am also going to refer you to orthopedics for an evaluation of the knee.",
        },
        {
          part: "plan",
          text: "Continue naproxen with food. Avoid squatting and twisting.",
          quote: "Keep taking the naproxen with food, and avoid squatting and twisting until we know more.",
        },
        { part: "plan", text: "Follow up in two weeks, after the MRI.", quote: "Let us follow up in two weeks, after the MRI." },
      ],
      medications: [
        {
          name: "naproxen",
          doseValue: 500,
          doseUnit: "mg",
          route: "oral",
          frequency: "twice a day",
          quote: "naproxen 500 milligrams twice a day",
        },
      ],
      vitals: [{ kind: "blood_pressure", value: 126, value2: 80, unit: "mmHg", quote: "Your blood pressure today is 126 over 80." }],
      problems: [
        {
          description: "Right knee pain with mechanical symptoms; concern for a tear of the medial meniscus",
          quote: "My assessment is right knee pain with mechanical symptoms, and I am concerned about a tear of the medial meniscus.",
        },
      ],
      planItems: [
        {
          kind: "prior_authorization",
          description: "MRI of the right knee without contrast",
          target: "MRI of the right knee without contrast",
          quote: "I would like to order an MRI of the right knee without contrast. Your insurer will need a prior authorization for that",
        },
        {
          kind: "referral",
          description: "Evaluation of the right knee",
          target: "Orthopedics",
          quote: "I am also going to refer you to orthopedics for an evaluation of the knee.",
        },
        {
          kind: "instruction",
          description: "Continue naproxen with food; avoid squatting and twisting",
          target: null,
          quote: "Keep taking the naproxen with food, and avoid squatting and twisting until we know more.",
        },
        {
          kind: "follow_up",
          description: "Follow up in two weeks, after the MRI",
          target: null,
          quote: "Let us follow up in two weeks, after the MRI.",
        },
      ],
    },
  },
  chronicFollowUp: {
    key: "chronicFollowUp",
    visitType: "follow_up",
    reason: "Diabetes and blood pressure follow up",
    transcript: chronicFollowUp,
    recordedCodes: [
      { code: "E11.9", quote: "Type 2 diabetes" },
      { code: "I10", quote: "High blood pressure" },
    ],
    recorded: {
      items: [
        {
          part: "history",
          text: "Feeling well overall. Walking thirty minutes most mornings.",
          quote: "Pretty good overall. I have been walking for thirty minutes most mornings.",
        },
        {
          part: "history",
          text: "Taking metformin 1000 mg twice a day with meals. No stomach upset.",
          quote: "metformin 1000 milligrams twice a day?\nPatient: Yes, every day with breakfast and dinner. No stomach upset.",
        },
        {
          part: "history",
          text: "Taking lisinopril 10 mg once a day, no missed doses.",
          quote: "lisinopril 10 milligrams once a day?\nPatient: Yes, every morning. I have not missed any.",
        },
        { part: "history", text: "Denies dizziness, chest pain, and numbness in the feet.", quote: "No, none of those." },
        {
          part: "history",
          text: "Home fasting sugar usually between 110 and 130.",
          quote: "It is usually between 110 and 130 before breakfast.",
        },
        {
          part: "exam",
          text: "Blood pressure 142/88, heart rate 72.",
          quote: "Your blood pressure today is 142 over 88 and your heart rate is 72.",
        },
        {
          part: "exam",
          text: "Weight 198 pounds, down four pounds since the last visit.",
          quote: "Your weight is 198 pounds, which is down four pounds since the last visit.",
        },
        {
          part: "exam",
          text: "Feet healthy, normal sensation, good pulses.",
          quote: "Your feet look healthy, with normal sensation and good pulses.",
        },
        { part: "exam", text: "A1c 7.1 percent on last week's lab.", quote: "The lab result from last week shows an A1c of 7.1 percent." },
        {
          part: "assessment",
          text: "Type 2 diabetes well controlled, as stated by the clinician.",
          quote: "your type 2 diabetes is well controlled",
        },
        {
          part: "assessment",
          text: "High blood pressure above goal today, as stated by the clinician.",
          quote: "your high blood pressure is above goal today",
        },
        {
          part: "plan",
          text: "Increase lisinopril to 20 mg once a day.",
          quote: "I am going to increase the lisinopril to 20 milligrams once a day.",
        },
        {
          part: "plan",
          text: "Continue metformin unchanged. Continue walking.",
          quote: "Keep taking the metformin the same way, and keep up the walking.",
        },
        {
          part: "plan",
          text: "Check blood pressure at home a few times a week and write the numbers down.",
          quote: "Please check your blood pressure at home a few times a week and write the numbers down.",
        },
        {
          part: "plan",
          text: "Kidney function blood test before the next visit.",
          quote: "I am ordering a kidney function blood test before your next visit.",
        },
        { part: "plan", text: "Follow up in three months.", quote: "I will see you again in three months." },
      ],
      medications: [
        {
          name: "metformin",
          doseValue: 1000,
          doseUnit: "mg",
          route: "oral",
          frequency: "twice a day",
          quote: "metformin 1000 milligrams twice a day",
        },
        {
          name: "lisinopril",
          doseValue: 10,
          doseUnit: "mg",
          newDoseValue: 20,
          newDoseUnit: "mg",
          newDoseQuote: "increase the lisinopril to 20 milligrams once a day",
          route: "oral",
          frequency: "once a day",
          quote: "lisinopril 10 milligrams once a day",
        },
      ],
      vitals: [
        { kind: "blood_pressure", value: 142, value2: 88, unit: "mmHg", quote: "Your blood pressure today is 142 over 88" },
        { kind: "heart_rate", value: 72, value2: null, unit: "bpm", quote: "your heart rate is 72" },
        { kind: "weight", value: 198, value2: null, unit: "lb", quote: "Your weight is 198 pounds" },
      ],
      problems: [
        { description: "Type 2 diabetes, well controlled", quote: "your type 2 diabetes is well controlled" },
        { description: "High blood pressure, above goal today", quote: "your high blood pressure is above goal today" },
      ],
      planItems: [
        {
          kind: "medication_change",
          description: "Increase lisinopril to 20 mg once a day",
          target: "lisinopril",
          quote: "I am going to increase the lisinopril to 20 milligrams once a day.",
        },
        {
          kind: "instruction",
          description: "Check blood pressure at home a few times a week and write the numbers down",
          target: null,
          quote: "Please check your blood pressure at home a few times a week and write the numbers down.",
        },
        {
          kind: "test",
          description: "Kidney function blood test before the next visit",
          target: null,
          quote: "I am ordering a kidney function blood test before your next visit.",
        },
        { kind: "follow_up", description: "Follow up in three months", target: null, quote: "I will see you again in three months." },
      ],
    },
  },
  asthmaCheck: {
    key: "asthmaCheck",
    visitType: "follow_up",
    reason: "Asthma check",
    transcript: asthmaCheck,
    recordedCodes: [{ code: "J45.909", quote: "Asthma" }],
    recorded: {
      items: [
        {
          part: "history",
          text: "Waking up coughing about two nights a week for the past month.",
          quote: "I have been waking up coughing about two nights a week for the past month.",
        },
        {
          part: "history",
          text: "Using albuterol inhaler about four times a week, two puffs each time, with relief.",
          quote: "About four times a week, two puffs each time. It helps.",
        },
        { part: "history", text: "No smoking and no smoke at home.", quote: "No, nobody smokes." },
        {
          part: "exam",
          text: "Oxygen saturation 98 percent, heart rate 80.",
          quote: "Your oxygen saturation is 98 percent and your heart rate is 80.",
        },
        {
          part: "exam",
          text: "Faint wheeze at the end of breathing out on both sides.",
          quote: "I hear a faint wheeze at the end of breathing out on both sides.",
        },
        {
          part: "assessment",
          text: "Asthma not well controlled at the moment, as stated by the clinician.",
          quote: "your asthma is not well controlled at the moment",
        },
        {
          part: "plan",
          text: "Start daily fluticasone inhaler, two puffs twice a day. Rinse mouth after each use.",
          quote: "I am going to start a daily fluticasone inhaler, two puffs twice a day. Rinse your mouth after each use.",
        },
        { part: "plan", text: "Keep albuterol for use as needed.", quote: "Keep the albuterol for when you need it." },
        { part: "plan", text: "Follow up in four weeks.", quote: "Let us follow up in four weeks to see how you are doing." },
      ],
      medications: [
        {
          name: "albuterol inhaler",
          doseValue: 2,
          doseUnit: "puff",
          route: "inhaled",
          frequency: "as needed, about four times a week",
          quote: "About four times a week, two puffs each time.",
        },
        {
          name: "fluticasone inhaler",
          doseValue: 2,
          doseUnit: "puff",
          route: "inhaled",
          frequency: "twice a day",
          quote: "a daily fluticasone inhaler, two puffs twice a day",
        },
      ],
      vitals: [
        { kind: "oxygen_saturation", value: 98, value2: null, unit: "percent", quote: "Your oxygen saturation is 98 percent" },
        { kind: "heart_rate", value: 80, value2: null, unit: "bpm", quote: "your heart rate is 80" },
      ],
      problems: [{ description: "Asthma, not well controlled at the moment", quote: "your asthma is not well controlled at the moment" }],
      planItems: [
        {
          kind: "medication_change",
          description: "Start daily fluticasone inhaler, two puffs twice a day",
          target: "fluticasone inhaler",
          quote: "I am going to start a daily fluticasone inhaler, two puffs twice a day.",
        },
        {
          kind: "follow_up",
          description: "Follow up in four weeks",
          target: null,
          quote: "Let us follow up in four weeks to see how you are doing.",
        },
      ],
    },
  },
};
