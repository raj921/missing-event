import { Home } from "@/app/home"
import { Refresh } from "@/components/refresh"
import { getApps } from "@/lib/data/apps"
import { getOverview } from "@/lib/data/events"
import { getOutageReports } from "@/lib/data/outages"

export const dynamic = "force-dynamic"

export default async function HomePage() {
  const [overview, reports] = await Promise.all([
    getOverview(),
    getOutageReports(),
  ])
  const apps = await getApps(reports)
  // An outage going on now comes first, then the newest one that left work for Riya.
  const report =
    reports.find(({ endedAt }) => !endedAt) ??
    reports.find(({ needsAttention }) => needsAttention > 0)

  return (
    <>
      <Refresh busy={overview.waiting > 0} />
      <Home
        overview={overview}
        apps={apps}
        report={report}
        lastReport={reports[0]}
      />
    </>
  )
}
