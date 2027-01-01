import { execFile, spawn } from "node:child_process"
import { once } from "node:events"
import { createWriteStream, mkdirSync } from "node:fs"
import { setTimeout as sleep } from "node:timers/promises"
import { promisify } from "node:util"
import { defineService } from "e2e"
import { Pool } from "pg"

// Fixed on purpose: every run drops this database, so it must never come from .env.
const database = "missing_event_e2e"
export const databaseUrl = `postgresql://localhost:5432/${database}`
export const siteUrl = "http://localhost:3100"

const run = promisify(execFile)

/** A fresh local database, and the real worker delivering from it. */
export const stack = defineService({
  async *start({ signal }) {
    const env = {
      ...process.env,
      DATABASE_URL: databaseUrl,
      DATABASE_CA_CERT: "",
      APP_URL: siteUrl,
      PORT: "",
    }
    const local = ["--host", "localhost", "--port", "5432"]
    await run("dropdb", [...local, "--if-exists", "--force", database], {
      signal,
    })
    await run("createdb", [...local, database], { signal })
    await run(
      "node_modules/.bin/prisma",
      ["db", "migrate", "--no-advance-ref"],
      { env, signal }
    )
    await run(process.execPath, ["src/prisma/seed.ts"], { env, signal })

    mkdirSync(".e2e/logs", { recursive: true })
    const log = createWriteStream(".e2e/logs/worker.log")
    await once(log, "open")
    const worker = spawn(process.execPath, ["worker/index.ts"], {
      env,
      stdio: ["ignore", log, log],
    })
    const pool = new Pool({ connectionString: databaseUrl })

    yield {
      /** No events, and both demo apps working. */
      reset: async () => {
        await pool.query("truncate attempts, deliveries, events")
        await pool.query("update apps set mock_mode = 'healthy'")
      },
      breakOrdersApp: async () => {
        await pool.query(
          "update apps set mock_mode = 'fail_500' where name = 'Orders App'"
        )
      },
      fixOrdersApp: async () => {
        await pool.query(
          "update apps set mock_mode = 'healthy' where name = 'Orders App'"
        )
      },
      /** Skips the waits between tries. The worker still makes every try itself. */
      untilOrdersAppGivesUp: async () => {
        for (let i = 0; i < 300; i++) {
          await pool.query(
            "update deliveries set next_attempt_at = now() where status = 'pending'"
          )
          const { rowCount } = await pool.query(
            "select from deliveries where status in ('pending', 'delivering') limit 1"
          )
          if (rowCount === 0) return
          await sleep(100)
        }
        throw new Error("Orders App still had tries left after 30 seconds")
      },
    }

    worker.kill("SIGTERM")
    if (worker.exitCode === null) await once(worker, "exit")
    await pool.end()
  },
})
