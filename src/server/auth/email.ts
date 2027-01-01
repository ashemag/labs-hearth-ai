import { badRequest } from "@/server/api/route";

export function parseEmail(input: unknown) {
  const email = typeof input === "string" ? input.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(email)) {
    badRequest("Enter a valid email address.");
  }
  return email;
}
