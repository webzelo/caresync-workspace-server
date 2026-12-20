import { env, getTrustedOrigins, isGoogleOAuthConfigured } from "./env.js";

export const PASSWORD_MIN_LENGTH = 6;
export const PASSWORD_UPPERCASE_PATTERN = /[A-Z]/;
export const PASSWORD_LOWERCASE_PATTERN = /[a-z]/;
export const ALLOWED_REGISTRATION_ROLES = ["USER", "OPERATOR"] as const;
export type RegistrationRole = (typeof ALLOWED_REGISTRATION_ROLES)[number];

export function isAllowedRegistrationRole(value: unknown): value is RegistrationRole {
  return value === "USER" || value === "OPERATOR";
}

export function getPasswordPolicyErrors(password: string): string[] {
  const errors: string[] = [];

  if (password.length < PASSWORD_MIN_LENGTH) {
    errors.push(`Password must be at least ${PASSWORD_MIN_LENGTH} characters long`);
  }

  if (!PASSWORD_UPPERCASE_PATTERN.test(password)) {
    errors.push("Password must contain at least one uppercase letter");
  }

  if (!PASSWORD_LOWERCASE_PATTERN.test(password)) {
    errors.push("Password must contain at least one lowercase letter");
  }

  return errors;
}

export function getAuthConfigSummary() {
  return {
    baseURL: env.BETTER_AUTH_BASE_URL,
    trustedOrigins: getTrustedOrigins(),
    googleOAuthConfigured: isGoogleOAuthConfigured(),
    jwt: {
      issuer: env.JWT_ISSUER ?? env.BETTER_AUTH_BASE_URL,
      audience: env.JWT_AUDIENCE ?? env.BETTER_AUTH_BASE_URL,
      jwksPath: "/api/auth/jwks",
    },
  };
}
