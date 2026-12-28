import { Request } from "express";
import { isIPv6 } from "net";

// One person usually has a whole /64 network of IPv6 addresses, so those
// count as one
export function getNetwork(ip: string): string {
  const address = ip.replace(/^::ffff:/i, "");
  if (!isIPv6(address)) return address;

  const [start = "", end = ""] = address.split("::");
  const first = start.split(":").filter(Boolean);
  const last = end.split(":").filter(Boolean);
  const zeros = Array(8 - first.length - last.length).fill("0");

  return [...first, ...(address.includes("::") ? zeros : []), ...last]
    .slice(0, 4)
    .map((part) => parseInt(part, 16).toString(16))
    .join(":");
}

// There are no accounts, so clients are told apart by their address
export const getClient = (req: Request): string =>
  getNetwork(req.ip ?? "unknown");
