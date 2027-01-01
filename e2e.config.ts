import { web } from "@e2e-dev/web"
import { defineConfig } from "e2e"

import { databaseUrl, siteUrl, stack } from "./tests/stack.ts"

export default defineConfig({
  projectId: "missing-event",
  services: { stack },
  // Every test reads the same Home page, so they take turns.
  workers: 1,
  // A real delivery can wait for the worker's next check and a page refresh.
  assertionTimeout: 15_000,
  targets: [
    {
      engine: web(),
      app: {
        url: siteUrl,
        command: {
          executable: "node_modules/.bin/next",
          args: ["start", "--port", new URL(siteUrl).port],
          env: { DATABASE_URL: databaseUrl },
          // Postgres logs in with these when the address has no user.
          inheritEnv: ["USER", "PG*"],
          log: ".e2e/logs/site.log",
        },
      },
    },
  ],
})
