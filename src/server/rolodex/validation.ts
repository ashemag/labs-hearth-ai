import { badRequest } from "@/server/api/route";

// Contacts, lists, members, and stages use PostgreSQL SERIAL keys.
export function isRolodexId(value: unknown): value is number {
    return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 2_147_483_647;
}

export function requiredRolodexId(value: unknown, name: string) {
    const id = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
    if (!isRolodexId(id)) badRequest(`Invalid ${name}`);
    return id;
}

export function nullableText(value: unknown, field: string) {
    if (value === undefined || value === null) return value;
    if (typeof value !== "string") badRequest(`Invalid ${field}`);
    return value.trim() || null;
}
