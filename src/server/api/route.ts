import { NextRequest, NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";
import { createBearerClient, createClient } from "@/lib/supabase/server";
import { getAccess } from "@/server/auth/access";

export type ServerSupabaseClient = Awaited<ReturnType<typeof createClient>>;

export interface AuthenticatedRouteContext {
    supabase: ServerSupabaseClient;
    user: User;
}

export class ApiError extends Error {
    constructor(
        message: string,
        public readonly status: number,
        public readonly body?: Record<string, unknown>
    ) {
        super(message);
        this.name = "ApiError";
    }
}

export function apiError(message: string, status: number, body?: Record<string, unknown>) {
    return NextResponse.json(body || { error: message }, { status, headers: { "Cache-Control": "private, no-store" } });
}

export function badRequest(message: string): never {
    throw new ApiError(message, 400);
}

export function serverError(message: string): never {
    throw new ApiError(message, 500);
}

type RouteParams = Record<string, string | string[]>;

interface RouteAccessOptions {
    requirePayment?: boolean;
    allowBearer?: boolean;
    unauthorizedRedirect?: "/sign-in";
}

const accessErrors = {
    anonymous: ["Unauthorized", 401],
    forbidden: ["Forbidden", 403],
    unpaid: ["Payment required", 402],
    unavailable: ["Could not verify account access. Please try again.", 503],
} as const;

export function withUser<Params extends RouteParams = RouteParams>(
    handler: (
        req: NextRequest,
        ctx: AuthenticatedRouteContext,
        route: { params: Params }
    ) => Promise<NextResponse>,
    { requirePayment = true, allowBearer = false, unauthorizedRedirect }: RouteAccessOptions = {}
) {
    return async function authenticatedRoute(req: NextRequest, route: { params: Promise<Params> }) {
        const authorization = allowBearer ? req.headers.get("authorization") : null;
        const token = authorization?.match(/^Bearer ([^\s]+)$/i)?.[1];
        if (authorization !== null && !token) {
            return apiError("Unauthorized", 401);
        }

        const supabase = token ? createBearerClient(token) : await createClient();
        const access = await getAccess(supabase, { token, requirePayment });
        if (access.status !== "authorized") {
            if (unauthorizedRedirect && access.status === "anonymous") {
                return NextResponse.redirect(new URL(unauthorizedRedirect, req.url));
            }
            const [message, status] = accessErrors[access.status];
            return apiError(message, status);
        }

        try {
            const response = await handler(req, { supabase, user: access.user }, { params: await route.params });
            response.headers.set("Cache-Control", "private, no-store");
            return response;
        } catch (error) {
            if (error instanceof ApiError) {
                return apiError(error.message, error.status, error.body);
            }

            console.error("Unexpected API route error", { method: req.method, type: error instanceof Error ? error.name : "unknown" });
            return apiError("Internal server error", 500);
        }
    };
}

export async function readJsonObject(req: NextRequest) {
    let body: unknown;

    try {
        body = await req.json();
    } catch {
        badRequest("Invalid JSON body");
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
        badRequest("JSON body must be an object");
    }

    return body as Record<string, unknown>;
}

export function requiredNumber(value: unknown, name: string) {
    const parsed = typeof value === "number" ? value : Number(value);

    if (!Number.isFinite(parsed) || parsed <= 0) {
        badRequest(`${name} is required`);
    }

    return parsed;
}

export function requiredString(value: unknown, name: string) {
    if (typeof value !== "string" || value.trim().length === 0) {
        badRequest(`${name} is required`);
    }

    return value.trim();
}

export function requiredEnum<T extends readonly string[]>(
    value: unknown,
    allowed: T,
    name: string
): T[number] {
    if (typeof value !== "string" || !allowed.includes(value)) {
        badRequest(`${name} must be one of: ${allowed.join(", ")}`);
    }

    return value as T[number];
}

export function optionalString(value: unknown) {
    if (value === undefined || value === null) {
        return undefined;
    }

    if (typeof value !== "string") {
        return String(value);
    }

    return value;
}

export function optionalNullableString(value: unknown) {
    if (value === null) {
        return null;
    }

    return optionalString(value);
}
