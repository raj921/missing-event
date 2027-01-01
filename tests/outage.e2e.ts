import { test as base } from "@e2e-dev/web"
import { expect } from "e2e"

import type config from "../e2e.config.ts"

const test = base.extend<object, object, typeof config>({})

test.describe("an app goes down", () => {
  test.beforeEach(async ({ services }) => {
    await services.stack.reset()
  })

  const payments = { source: "stripe", type: "payment_intent.succeeded" }
  const allDelivered = /^Everything was delivered\.\s*Nothing needs you\.$/

  test("the other app still gets every event", async ({
    app,
    browser,
    screen,
  }) => {
    await app.open("/simulator")
    // The choice shows before it is saved, so wait for the save.
    await Promise.all([
      browser.waitForResponse({ method: "PATCH", url: "**/api/apps/*" }),
      screen
        .getByRole("group", "Orders App")
        .getByRole("radio", "Fails with a 503")
        .tap(),
    ])

    await screen.getByRole("button", "Send 100 at once").tap()

    const sent = screen.getByRole("region", "Just sent")
    await expect(
      sent.getByText("Analytics & Notifications App: 100 delivered")
    ).toBeVisible()
    await expect(
      sent.getByText("Orders App: 100 trying again (HTTP 503)")
    ).toBeVisible()
  })

  // The only test that waits out the real retries, which take about a minute.
  test(
    "Home says how many events need you once the tries run out",
    { timeout: 150_000 },
    async ({ app, request, screen, services }) => {
      await services.stack.breakOrdersApp()
      await request.post("/api/simulate", { json: { ...payments, count: 100 } })

      await app.open("/")

      await expect(screen.getByRole("heading", { level: 1 })).toHaveText(
        /^Orders App is down\.\s*100 events need you\.$/,
        { timeout: 120_000 }
      )
    }
  )

  test("one button resends every event that gave up", async ({
    app,
    request,
    screen,
    services,
  }) => {
    await services.stack.breakOrdersApp()
    await request.post("/api/simulate", { json: { ...payments, count: 100 } })
    await services.stack.untilOrdersAppGivesUp()
    await services.stack.fixOrdersApp()
    await app.open("/")

    await screen.getByRole("button", "Resend 100 events").tap()

    // They go out 25 at a time, so the app that just came back isn't flooded.
    await expect(screen.getByRole("heading", { level: 1 })).toHaveText(
      allDelivered,
      { timeout: 30_000 }
    )
    await expect(
      screen
        .getByRole("region", "Last outage")
        .getByText("All 100 events delivered")
    ).toBeVisible()
  })

  test("a short outage heals without anyone pressing Resend", async ({
    app,
    request,
    screen,
    services,
  }) => {
    await services.stack.breakOrdersApp()
    await request.post("/api/simulate", { json: { ...payments, count: 100 } })
    await app.open("/")
    await screen
      .getByRole("heading", { level: 1 })
      .filter({ hasText: "Orders App is down." })
      .waitFor()

    await services.stack.fixOrdersApp()

    await expect(screen.getByRole("heading", { level: 1 })).toHaveText(
      allDelivered,
      { timeout: 30_000 }
    )
  })

  test("a resent event keeps its earlier tries", async ({
    app,
    request,
    screen,
    services,
  }) => {
    await services.stack.breakOrdersApp()
    const sent = await request.post("/api/simulate", { json: payments })
    const { eventIds } = await sent.json<{ eventIds: string[] }>()
    await services.stack.untilOrdersAppGivesUp()
    await services.stack.fixOrdersApp()
    await app.open(`/events?event=${eventIds[0]}`)
    const details = screen.getByRole("region").filter({
      has: screen.getByRole("heading", "Event body"),
    })

    await details.getByRole("button", "Resend to Orders App").tap()

    await expect(
      details.getByRole("listitem").filter({ hasText: /Answered/ })
    ).toHaveText([
      /Answered 200, resent/,
      ...Array<RegExp>(5).fill(/Answered 503/),
    ])
  })
})
