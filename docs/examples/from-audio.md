# Example: from a recording to a note

> Everything on this page is made up for the demo: the organisation, the people, the patient and the visit. It was produced by the stand-in, which is not a model. The clinician reviews and signs every note and approves every document.

## 1. A recording, through a transcriber

The made-up demo recording `asthmaCheck.wav` is one second of a plain tone, not speech. It was given to: **stand-in (not speech recognition)**, which knows the demo recordings and hands back that demo visit's made-up transcript. A real transcriber (any server with the OpenAI audio API, including one on your own network) takes its place by a setting. No real transcriber has been run by the builders.

The transcript that came back (14 lines), first three lines:

```text
Clinician: Hello. We are checking in on your asthma today. How has your breathing been?
Patient: Mostly fine, but I have been waking up coughing about two nights a week for the past month.
Clinician: How often are you using the albuterol inhaler?
```

From here it is an ordinary visit. Drafted as a Progress note, 9 lines, each found in the transcript:

- Waking up coughing about two nights a week for the past month.
- Using albuterol inhaler about four times a week, two puffs each time, with relief.
- No smoking and no smoke at home.
- Oxygen saturation 98 percent, heart rate 80.
- Faint wheeze at the end of breathing out on both sides.
- Asthma not well controlled at the moment, as stated by the clinician.
- Start daily fluticasone inhaler, two puffs twice a day. Rinse mouth after each use.
- Keep albuterol for use as needed.
- Follow up in four weeks.

## 2. A telehealth caption file, with times and speakers

A made-up caption file (.vtt) as a video call would save it:

```text
WEBVTT

00:00:01.000 --> 00:00:04.000
<v Speaker 1>What brings you in today?

00:00:05.500 --> 00:00:09.000
<v Speaker 2>My ankle has hurt since Tuesday after a fall.

00:01:12.000 --> 00:01:20.000
<v Speaker 1>Your blood pressure is 118 over 76. I think this is a sprain.

00:02:03.250 --> 00:02:08.000
<v Speaker 1>Let us follow up in two weeks.
```

Read into a transcript with one line per caption. The file calls the speakers "Speaker 1" and "Speaker 2"; a person names them before drafting, and only the labels change:

```text
Clinician: What brings you in today?
Patient: My ankle has hurt since Tuesday after a fall.
Clinician: Your blood pressure is 118 over 76. I think this is a sprain.
Clinician: Let us follow up in two weeks.
```

The stand-in has no recording for this made-up call, so it drafts nothing from it: that needs a model. What the caption file already gives, before any model, is the time each line was said:

| Said at | Line of the transcript |
|---|---|
| 0:01 | Clinician: What brings you in today? |
| 0:05 | Patient: My ankle has hurt since Tuesday after a fall. |
| 1:12 | Clinician: Your blood pressure is 118 over 76. I think this is a sprain. |
| 2:03 | Clinician: Let us follow up in two weeks. |

A note line drafted from this transcript carries the time of the words it points at. When the recording itself is kept, clicking a line plays it from that time.
