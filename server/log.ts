/**
 * THE SERVER LOG: one line of JSON per event, so a log collector can read it without guessing.
 *
 * Every line has `at` (when), `level`, `event` (a fixed name to search and alert on) and `msg` (plain words).
 * A line never carries content: no transcript, no note, no patient's name. For a request or a background
 * job it never carries what the error says either, because an error's own words can repeat what it was
 * given: only the kind of error and the place in the code. The one exception is a failure to start, whose
 * message is about settings, the schema or the database and is needed to fix it. A failed request carries
 * its request id, the same one sent back in X-Request-Id and stored on the audit rows of that request.
 */
type Fields = Record<string, string | number | boolean | null | undefined>;

function logLine(level: "info" | "error", event: string, msg: string, fields: Fields = {}): string {
  return JSON.stringify({ at: new Date().toISOString(), level, event, msg, ...fields });
}

export const log = {
  info: (event: string, msg: string, fields?: Fields): void => console.log(logLine("info", event, msg, fields)),
  error: (event: string, msg: string, fields?: Fields): void => console.error(logLine("error", event, msg, fields)),
};
