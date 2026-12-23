import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { getAuth } from "../config/auth.js";
import { getPasswordPolicyErrors } from "../config/auth-policy.js";
import {
  connectBetterAuthDatabase,
  disconnectBetterAuthDatabase,
  getBetterAuthDb,
} from "../config/better-auth-db.js";

export async function bootstrapAdmin(): Promise<void> {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;

  if (!email || !password) {
    throw new Error(
      "Set ADMIN_EMAIL and ADMIN_PASSWORD in the environment before running db:bootstrap-admin",
    );
  }

  const policyErrors = getPasswordPolicyErrors(password);
  if (policyErrors.length > 0) {
    throw new Error(`Admin password policy: ${policyErrors.join("; ")}`);
  }

  await connectBetterAuthDatabase();
  const auth = await getAuth();
  const db = getBetterAuthDb();
  const existing = await db.collection("user").findOne({ email });

  if (!existing) {
    // Better Auth creates the user and its credential account with a hashed password.
    // Registration hooks intentionally restrict self-service ADMIN sign-up, so the
    // role is promoted here after the account exists.
    await auth.api.signUpEmail({
      body: {
        name: "CareSync Administrator",
        email,
        password,
      },
    });
  }

  const result = await db.collection("user").updateOne(
    { email },
    {
      $set: { role: "ADMIN", isActive: true, profileCompleted: true },
      $currentDate: { updatedAt: true },
    },
  );

  if (result.matchedCount === 0) {
    throw new Error("Admin account could not be verified after creation");
  }

  console.log(
    existing
      ? `Existing account ${email} confirmed as ADMIN (password unchanged).`
      : `Admin account ${email} created successfully.`,
  );
}

const invokedPath = process.argv[1];
const isCliInvocation = invokedPath
  ? resolve(invokedPath) === fileURLToPath(import.meta.url)
  : false;

if (isCliInvocation) {
  void bootstrapAdmin()
    .catch((error: unknown) => {
      console.error(error instanceof Error ? error.message : "Admin bootstrap failed");
      process.exitCode = 1;
    })
    .finally(async () => {
      await disconnectBetterAuthDatabase();
    });
}
