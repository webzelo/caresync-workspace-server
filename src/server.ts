import { createApp } from "./app.js";
import { env } from "./config/env.js";

const app = createApp();

const server = app.listen(env.PORT, () => {
  console.log(`CareSync server listening on http://localhost:${env.PORT}`);
});

function shutdown(signal: string): void {
  console.log(`Received ${signal}. Closing CareSync server.`);
  server.close(() => {
    process.exit(0);
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
