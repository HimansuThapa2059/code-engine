import { createHash } from "crypto";
import { IncomingMessage } from "http";
import { config } from "../config";
import { getNetwork } from "../utils/network";

function getAddress(req: IncomingMessage): string {
  if (config.trustProxy) {
    // Only the last address was added by our own proxy, the rest can be faked
    const forwarded = req.headers["x-forwarded-for"];
    const address = String(forwarded ?? "").split(",").at(-1)?.trim();
    if (address) return address;
  }
  return req.socket.remoteAddress ?? "unknown";
}

// There is no login, so people are told apart by their network address
export function getPerson(req: IncomingMessage): string {
  return createHash("sha256").update(getNetwork(getAddress(req))).digest("hex").slice(0, 16);
}
