import type { Request, Response } from "express";
import { createApp } from "../src/app.js";
import { connectApplicationDatabase, isApplicationDatabaseConfigured } from "../src/database/connection.js";
import { connectBetterAuthDatabase, isBetterAuthDatabaseConfigured } from "../src/config/better-auth-db.js";
import { getAuth } from "../src/config/auth.js";

let appPromise: Promise<import("express").Express> | null = null;

async function getApp() {
  if (!appPromise) {
    appPromise = (async () => {
      if (isApplicationDatabaseConfigured()) {
        await connectApplicationDatabase();
      }

      if (isBetterAuthDatabaseConfigured()) {
        await connectBetterAuthDatabase();
        await getAuth();
      }

      return createApp();
    })().catch((error: unknown) => {
      appPromise = null;
      throw error;
    });
  }

  return appPromise;
}

export default async function handler(req: Request, res: Response) {
  const app = await getApp();
  return app(req, res);
}
