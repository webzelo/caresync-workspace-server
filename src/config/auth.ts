import { APIError } from "better-auth";
import { betterAuth } from "better-auth/minimal";
import { jwt } from "better-auth/plugins/jwt";
import { connectBetterAuthDatabase, createBetterAuthAdapterFactory } from "./better-auth-db.js";
import { env, getTrustedOrigins, isGoogleOAuthConfigured } from "./env.js";
import { getPasswordPolicyErrors, isAllowedRegistrationRole } from "./auth-policy.js";

interface BetterAuthDatabaseAdapter {
  (options: unknown): unknown;
}

let authInstancePromise: Promise<ReturnType<typeof betterAuth>> | null = null;

function getSignUpRole(body: unknown): "USER" | "OPERATOR" {
  const rawRole = (body as { role?: unknown } | undefined)?.role;

  if (rawRole === undefined) {
    return "USER";
  }

  if (!isAllowedRegistrationRole(rawRole)) {
    throw new APIError("BAD_REQUEST", {
      message: "Role must be USER or OPERATOR during registration",
    });
  }

  return rawRole;
}

function enforcePasswordPolicy(body: unknown): void {
  const password = (body as { password?: unknown } | undefined)?.password;

  if (typeof password !== "string") {
    return;
  }

  const errors = getPasswordPolicyErrors(password);
  if (errors.length > 0) {
    throw new APIError("BAD_REQUEST", {
      message: errors[0],
    });
  }
}

export async function createAuth() {
  await connectBetterAuthDatabase();

  const database = createBetterAuthAdapterFactory() as unknown as BetterAuthDatabaseAdapter;
  const trustedOrigins = getTrustedOrigins();

  return betterAuth({
    appName: "CareSync",
    baseURL: env.BETTER_AUTH_BASE_URL,
    basePath: "/api/auth",
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins,
    database,
    advanced: {
      // The frontend and API are deployed on different Vercel domains, so OAuth
      // state/PKCE cookies must be sent on cross-site callback requests.
      useSecureCookies: env.NODE_ENV === "production",
      defaultCookieAttributes: {
        sameSite: env.NODE_ENV === "production" ? "none" : "lax",
        secure: env.NODE_ENV === "production",
        httpOnly: true,
        path: "/",
      },
    },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 6,
      maxPasswordLength: 128,
      autoSignIn: true,
    },
    socialProviders: isGoogleOAuthConfigured()
      ? {
          google: {
            clientId: env.GOOGLE_CLIENT_ID as string,
            clientSecret: env.GOOGLE_CLIENT_SECRET as string,
            prompt: "select_account",
          },
        }
      : {},
    user: {
      additionalFields: {
        role: {
          type: ["ADMIN", "OPERATOR", "USER"],
          required: true,
          defaultValue: "USER",
          input: false, // prevent role from being set via profile update endpoints
        },
        isActive: {
          type: "boolean",
          required: true,
          defaultValue: true,
          input: false,
        },
        profileCompleted: {
          type: "boolean",
          required: true,
          defaultValue: false,
          input: false,
        },
        profileImageUrl: {
          type: "string",
          required: false,
          input: false,
        },
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user, context) => {
            const path = context?.path;
            const isSignUp = path === "/sign-up/email";
            const isSocial = path?.startsWith("/callback/") || path?.startsWith("/sign-in/social");

            if (isSignUp) {
              enforcePasswordPolicy(context?.body);
              const role = getSignUpRole(context?.body);

              const body = (context?.body ?? {}) as Record<string, unknown>;
              const profileImageUrl =
                typeof body.image === "string" && body.image.trim().length > 0
                  ? body.image.trim()
                  : undefined;

              return {
                data: {
                  ...user,
                  role,
                  isActive: true,
                  profileCompleted: false,
                  ...(profileImageUrl ? { image: profileImageUrl, profileImageUrl } : {}),
                },
              };
            }

            if (isSocial) {
              return {
                data: {
                  ...user,
                  role: "USER",
                  isActive: true,
                  profileCompleted: Boolean((user as { name?: unknown }).name),
                },
              };
            }

            // Any other user-creation path (e.g. admin API in future): force safe defaults.
            return {
              data: {
                ...user,
                role: "USER",
                isActive: true,
                profileCompleted: false,
              },
            };
          },
        },
      },
      session: {
        create: {
          before: async (session) => {
            const userId = (session as { userId?: unknown }).userId;
            if (typeof userId !== "string") {
              return { data: session };
            }

            const mongo = (await connectBetterAuthDatabase()).db(env.BETTER_AUTH_DB_NAME);
            const user = await mongo.collection("user").findOne<{ isActive?: boolean }>({ id: userId });
            if (user?.isActive === false) {
              return false;
            }

            return { data: session };
          },
        },
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7, // 7 days
      updateAge: 60 * 60 * 24, // 1 day
      cookieCache: {
        enabled: false,
      },
    },
    plugins: [
      jwt({
        jwks: {
          keyPairConfig: {
            alg: "EdDSA",
            crv: "Ed25519",
          },
        },
        jwt: {
          issuer: env.JWT_ISSUER ?? env.BETTER_AUTH_BASE_URL,
          audience: env.JWT_AUDIENCE ?? env.BETTER_AUTH_BASE_URL,
          expirationTime: "15m",
          definePayload: async ({ user }) => ({
            sub: user.id,
            role: (user as { role?: string }).role ?? "USER",
            email: user.email,
            name: user.name,
            isActive: (user as { isActive?: boolean }).isActive ?? true,
          }),
        },
      }),
    ],
  });
}

export async function getAuth() {
  if (!authInstancePromise) {
    authInstancePromise = createAuth();
  }
  return authInstancePromise;
}

export type BetterAuthInstance = Awaited<ReturnType<typeof getAuth>>;
