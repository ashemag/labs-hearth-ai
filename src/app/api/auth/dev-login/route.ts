import { getDeveloperLink, withDevelopmentAuth } from "@/server/auth/development";

export const POST = withDevelopmentAuth(getDeveloperLink);
