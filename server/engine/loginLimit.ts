/**
 * A limit on wrong passwords: tries are counted per email and address, per address, and per email, in a fifteen minute window.
 * Copied from the OpenJetty engine (MIT). See server/engine/README.md.
 */
export const LOGIN_WINDOW_MS = 15 * 60000;
export const MAX_PER_PAIR = 10;
export const MAX_PER_ADDRESS = 30;
export const MAX_PER_EMAIL = 100;
export const EMAIL_MAX = 320;
const MAX_KEYS = 20000;
const fails = new Map<string, number[]>();
const recent = (key: string, now: number): number[] => (fails.get(key) ?? []).filter((t) => now - t < LOGIN_WINDOW_MS);
const counted = (email: string, address: string): Array<[
    string,
    number,
    "email" | "address"
]> => [
    [`p:${email}|${address}`, MAX_PER_PAIR, "email"],
    [`a:${address}`, MAX_PER_ADDRESS, "address"],
    [`e:${email}`, MAX_PER_EMAIL, "email"],
];
export function addressOf(req: { ip?: string }): string {
    return req.ip || "unknown";
}
export type LoginGate = {
    blocked: false;
} | {
    blocked: true;
    minutes: number;
    by: "email" | "address";
};
export function loginGate(email: string, address: string, now = Date.now()): LoginGate {
    for (const [key, max, by] of counted(email, address)) {
        const at = recent(key, now);
        if (at.length >= max) {
            const minutes = Math.max(1, Math.ceil((at[at.length - max] + LOGIN_WINDOW_MS - now) / 60000));
            return { blocked: true, minutes, by };
        }
    }
    return { blocked: false };
}
export function countLoginTry(email: string, address: string, now = Date.now()): boolean {
    if (fails.size >= MAX_KEYS)
        fails.forEach((at, k) => { if (!at.some((t) => now - t < LOGIN_WINDOW_MS))
            fails.delete(k); });
    let tripped = false;
    for (const [key, max] of counted(email, address)) {
        if (!fails.has(key) && fails.size >= MAX_KEYS)
            continue;
        const at = [...recent(key, now), now];
        fails.set(key, at);
        if (at.length === max)
            tripped = true;
    }
    return tripped;
}
export function noteLoginSuccess(email: string, address = ""): void {
    fails.delete(`p:${email}|${address}`);
    for (const key of [`a:${address}`, `e:${email}`]) {
        const at = fails.get(key);
        if (!at)
            continue;
        at.pop();
        if (at.length)
            fails.set(key, at);
        else
            fails.delete(key);
    }
}
export function maskEmail(email: string): string {
    const [name, domain] = email.split("@");
    return (domain ? `${name.slice(0, 2)}***@${domain}` : `${email.slice(0, 2)}***`).slice(0, 80);
}
