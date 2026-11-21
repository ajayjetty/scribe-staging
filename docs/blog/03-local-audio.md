# Audio in an open scribe: what is built, what is not, and why the transcriber is a plug

**DRAFT. Not published. For the owner to edit. Every recording and visit mentioned is made up.**

The paid AI scribes listen to the visit as it happens. That is the feature people picture when they hear "AI scribe", and it was the biggest hole in ours. This post is an honest account of how far the open one has got.

## What works today

- **Record in the browser.** On the new-visit page: start, pause, resume, stop, discard. The recording stays in the page until you save the visit. Beside the button is a reminder in your organisation's own words about telling patients and getting their agreement; Scribe supplies no legal wording of its own.
- **Or upload.** A recording, or the caption file a video call saves.
- **A transcriber you choose.** Any server that speaks the common audio transcription API, which includes an open speech model running on your own hardware. The top of every page says which transcriber is in use and whether recordings leave your server.
- **One at a time.** Transcription is the heaviest thing the server does, so recordings wait their turn instead of starving everything else.
- **Speakers.** When the transcriber or the caption file labels voices "Speaker 1" and "Speaker 2", a person says who each one is before the note is drafted. Only the labels change, never the words.
- **Times.** When the times are known, each line of the note shows when its words were said.
- **Your word list.** Names of medicines, clinics and people, as you spell them. It is given to the transcriber as a hint and applied afterwards to fix letter case.
- **Your rule for recordings.** Do not keep them (the default), keep them for a number of days, or keep them. Removal is automatic, and every playback is in the audit trail.
- **Dictation.** A clinician can speak the note itself, with headings, instead of recording the visit.

After the transcript exists, a recorded visit is an ordinary visit. Every line of the note still has to point at words in the transcript, and the clinician still reviews and signs.

## What is not done, plainly

- **No real transcriber has been run by us yet.** The code path is tested against a stand-in server. The built-in stand-in is not speech recognition at all: it recognises a handful of demo recordings, which are plain tones, and refuses everything else in plain words.
- **Browser recording was tested with a synthetic tone,** not a microphone and not on a phone's own browser.
- **No accuracy numbers.** We have not measured any speech model on clinical speech and will not quote one until we have, on made-up recordings anyone can re-run.
- **Scribe does not separate voices itself.** It relies on the transcriber or the caption file for that.
- **A recording lives in the page until saved.** Close the tab and it is gone. Resumable upload for long visits is on the list.

## Why the transcriber is a plug and not a feature

Speech models improve every few months, and the right one for a clinic depends on its hardware, its languages and its rules about where audio may go. Baking one in would be out of date by the time you read this.

So Scribe draws the line after the transcript. Whatever produced the words, the same checks run: each line of the note must point at words that are really there, anything that does not is marked, and nothing is final until a clinician signs.

That also keeps the promise that matters most to the people who run it. With a transcriber and a model on your own network, the recording, the transcript and the note never leave the building, and the page tells you so.

Scribe gives no medical advice, makes no diagnosis and is not a medical device.
