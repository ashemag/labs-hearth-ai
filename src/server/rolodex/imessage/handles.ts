export function normalizePhone(phone: string) {
    const digits = phone.replace(/\D/g, "");
    return digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
}

export function normalizeEmail(email: string) {
    return email.toLowerCase().trim();
}

export function parseHandle(handle: string) {
    return handle.includes("@")
        ? { type: "email" as const, value: normalizeEmail(handle) }
        : { type: "phone" as const, value: normalizePhone(handle) };
}

// Contact edits save digits only. Earlier iMessage imports also kept a leading
// plus and the US calling code. Compare all forms before creating another row.
export function storedHandleValues({ type, value }: ReturnType<typeof parseHandle>) {
    if (type === "email") return [value];
    const variants = [value, `+${value}`];
    if (value.length === 10) variants.push(`1${value}`, `+1${value}`);
    return variants;
}
