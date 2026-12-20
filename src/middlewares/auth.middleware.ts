import type { NextFunction, Request, Response } from "express";
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";
import { ObjectId } from "mongodb";
import { env } from "../config/env.js";
import { getBetterAuthDb } from "../config/better-auth-db.js";
import type { ApiResponse } from "../utils/http-response.js";

export type AuthRole = "ADMIN" | "OPERATOR" | "USER";

export interface AuthenticatedUser {
  id: string;
  role: AuthRole;
  email?: string;
  name?: string;
  isActive: boolean;
  sessionId?: string;
}

declare module "express-serve-static-core" {
  interface Request {
    authUser?: AuthenticatedUser;
  }
}

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;
let jwksUrl: string | null = null;

function getJwks() {
  const url = `${env.BETTER_AUTH_BASE_URL}/api/auth/jwks`;
  if (!jwks || jwksUrl !== url) {
    jwks = createRemoteJWKSet(new URL(url), {
      cooldownDuration: 0,
      cacheMaxAge: 60_000,
    });
    jwksUrl = url;
  }
  return jwks;
}

function resetJwksCache(): void {
  jwks = null;
  jwksUrl = null;
}

function extractBearerToken(request: Request): string | null {
  const header = request.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    return null;
  }

  const token = header.slice("Bearer ".length).trim();
  return token.length > 0 ? token : null;
}

function toRole(value: unknown): AuthRole | null {
  return value === "ADMIN" || value === "OPERATOR" || value === "USER" ? value : null;
}

function payloadToAuthUser(payload: JWTPayload): AuthenticatedUser | null {
  const id = typeof payload.sub === "string" ? payload.sub : null;
  const role = toRole(payload.role);

  if (!id || !role) {
    return null;
  }

  return {
    id,
    role,
    email: typeof payload.email === "string" ? payload.email : undefined,
    name: typeof payload.name === "string" ? payload.name : undefined,
    isActive: typeof payload.isActive === "boolean" ? payload.isActive : true,
    sessionId: typeof payload.sid === "string" ? payload.sid : undefined,
  };
}

function unauthorized(res: Response, message = "Authentication required"): void {
  const body: ApiResponse<null> = { success: false, message, data: null };
  res.status(401).json(body);
}

function forbidden(res: Response, message = "You do not have access to this resource"): void {
  const body: ApiResponse<null> = { success: false, message, data: null };
  res.status(403).json(body);
}

async function verifyToken(token: string): Promise<AuthenticatedUser | null> {
  const verified = await jwtVerify(token, getJwks(), {
    issuer: env.JWT_ISSUER ?? env.BETTER_AUTH_BASE_URL,
    audience: env.JWT_AUDIENCE ?? env.BETTER_AUTH_BASE_URL,
  });
  return payloadToAuthUser(verified.payload);
}

function authIdFilter(id: string): Record<string, unknown> {
  const or: Record<string, unknown>[] = [{ id }, { _id: id }];
  if (ObjectId.isValid(id) && id.length === 24) {
    or.push({ _id: new ObjectId(id) });
  }
  return { ["$" + "or"]: or };
}

async function hydrateFromDb(user: AuthenticatedUser): Promise<AuthenticatedUser | null> {
  try {
    const db = getBetterAuthDb();
    const doc = await db.collection("user").findOne(authIdFilter(user.id), {
      projection: { role: 1, isActive: 1, email: 1, name: 1 },
    });
    if (!doc) return user;
    const role = toRole((doc as Record<string, unknown>).role) ?? user.role;
    const isActive = typeof (doc as Record<string, unknown>).isActive === "boolean"
      ? ((doc as Record<string, unknown>).isActive as boolean)
      : user.isActive;
    return {
      ...user,
      role,
      isActive,
      email: typeof (doc as Record<string, unknown>).email === "string" ? ((doc as Record<string, unknown>).email as string) : user.email,
      name: typeof (doc as Record<string, unknown>).name === "string" ? ((doc as Record<string, unknown>).name as string) : user.name,
    };
  } catch {
    return user;
  }
}

export async function requireAuth(request: Request, res: Response, next: NextFunction): Promise<void> {
  const token = extractBearerToken(request);

  if (!token) {
    unauthorized(res, "Missing Bearer token");
    return;
  }

  try {
    const authUser = await verifyToken(token);
    if (!authUser) {
      unauthorized(res, "Invalid authentication token");
      return;
    }
    const hydrated = await hydrateFromDb(authUser);
    if (!hydrated) {
      unauthorized(res, "Invalid authentication token");
      return;
    }
    if (!hydrated.isActive) {
      forbidden(res, "Your account is inactive");
      return;
    }
    request.authUser = hydrated;
    next();
  } catch {
    try {
      resetJwksCache();
      const authUser = await verifyToken(token);
      if (!authUser) {
        unauthorized(res, "Invalid authentication token");
        return;
      }
      const hydrated = await hydrateFromDb(authUser);
      if (!hydrated) {
        unauthorized(res, "Invalid authentication token");
        return;
      }
      if (!hydrated.isActive) {
        forbidden(res, "Your account is inactive");
        return;
      }
      request.authUser = hydrated;
      next();
    } catch {
      unauthorized(res, "Invalid or expired authentication token");
    }
  }
}

export function requireRole(...allowedRoles: AuthRole[]) {
  return (request: Request, res: Response, next: NextFunction): void => {
    const authUser = request.authUser;

    if (!authUser) {
      unauthorized(res, "Authentication required");
      return;
    }

    if (!allowedRoles.includes(authUser.role)) {
      forbidden(res, "Insufficient role permissions");
      return;
    }

    next();
  };
}



