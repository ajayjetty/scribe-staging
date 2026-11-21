/**
 * Session cookie settings: Secure and SameSite follow whether the request arrived over https.
 * Copied from the OpenJetty engine (MIT). See server/engine/README.md.
 */
import type { CookieOptions, Request } from "express";
function isSecureRequest(req: Request) {
    if (req.protocol === "https")
        return true;
    const forwardedProto = req.headers["x-forwarded-proto"];
    if (!forwardedProto)
        return false;
    const protoList = Array.isArray(forwardedProto)
        ? forwardedProto
        : forwardedProto.split(",");
    return protoList.some(proto => proto.trim().toLowerCase() === "https");
}
export function getSessionCookieOptions(req: Request): Pick<CookieOptions, "domain" | "httpOnly" | "path" | "sameSite" | "secure"> {
    const isSecure = isSecureRequest(req);
    return {
        httpOnly: true,
        path: "/",
        sameSite: isSecure ? "none" : "lax",
        secure: isSecure,
    };
}
