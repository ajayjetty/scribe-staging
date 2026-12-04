/**
 * A MADE-UP MEETING for the demo and the tests: a morning huddle at the demo clinic. Every name, number and plan
 * is invented. `recorded` is what the stand-in replays for this exact text, with people and patients given by
 * name; the stand-in turns each name into the id it was handed for that name, and nothing else.
 */
export type RecordedMeetingItem = {
  kind: "task" | "follow_up" | "record_update";
  text: string;
  assignee: string | null;
  patient: string | null;
  field: "phone" | "insurer_name" | "member_id" | null;
  newValue: string | null;
  quote: string;
};

export const DEMO_MEETINGS = {
  huddle: {
    kind: "huddle" as const,
    title: "Morning huddle (demo)",
    patients: ["HS-0001", "HS-0002"],
    transcript: `Sam Ortega: Jordan Avery called this morning. Her new phone number is 555-0199.
Dr. Robin Vale: Thanks. Sam, please call her back to book a throat swab recheck next week.
Sam Ortega: Will do. Casey Brook's insurer changed, the new plan is Sample Mutual, member id SM-000777.
Dr. Robin Vale: Please send Casey's knee referral again once the new insurance is on file.
Dr. Robin Vale: I will check on Morgan's blood sugar log at the visit next month.
Pat Lindqvist: The fax machine needs paper by Friday.`,
    recorded: [
      {
        kind: "record_update",
        text: "Update Jordan Avery's phone number to 555-0199",
        assignee: null,
        patient: "Jordan Avery (demo)",
        field: "phone",
        newValue: "555-0199",
        quote: "Her new phone number is 555-0199.",
      },
      {
        kind: "task",
        text: "Call Jordan Avery back to book a throat swab recheck next week",
        assignee: "Sam Ortega",
        patient: "Jordan Avery (demo)",
        field: null,
        newValue: null,
        quote: "Sam, please call her back to book a throat swab recheck next week.",
      },
      {
        kind: "record_update",
        text: "Update Casey Brook's insurer to Sample Mutual",
        assignee: null,
        patient: "Casey Brook (demo)",
        field: "insurer_name",
        newValue: "Sample Mutual",
        quote: "the new plan is Sample Mutual",
      },
      {
        kind: "record_update",
        text: "Update Casey Brook's member id to SM-000777",
        assignee: null,
        patient: "Casey Brook (demo)",
        field: "member_id",
        newValue: "SM-000777",
        quote: "member id SM-000777",
      },
      {
        kind: "task",
        text: "Send Casey Brook's knee referral again once the new insurance is on file",
        assignee: null,
        patient: "Casey Brook (demo)",
        field: null,
        newValue: null,
        quote: "Please send Casey's knee referral again once the new insurance is on file.",
      },
      {
        kind: "follow_up",
        text: "Check Morgan's blood sugar log at the visit next month",
        assignee: "Dr. Robin Vale",
        patient: null,
        field: null,
        newValue: null,
        quote: "I will check on Morgan's blood sugar log at the visit next month.",
      },
      {
        kind: "task",
        text: "Put paper in the fax machine by Friday",
        assignee: null,
        patient: null,
        field: null,
        newValue: null,
        quote: "The fax machine needs paper by Friday.",
      },
    ] satisfies RecordedMeetingItem[],
  },
};
