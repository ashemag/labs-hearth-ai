import { cleanUpTestUsers, createTestUser, withDevelopmentAuth } from "@/server/auth/development";

export const POST = withDevelopmentAuth(createTestUser);
export const DELETE = withDevelopmentAuth(cleanUpTestUsers);
