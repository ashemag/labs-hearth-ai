import { getDeveloperSession, withDevelopmentAuth } from "@/server/auth/development";

// The iOS simulator sends no browser Origin header.
export const POST = withDevelopmentAuth(getDeveloperSession, { allowMissingOrigin: true });
