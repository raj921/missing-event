import { Apps } from "@/app/apps/apps"
import { Refresh } from "@/components/refresh"
import { getApps } from "@/lib/data/apps"
import { getOutageReports } from "@/lib/data/outages"

export const dynamic = "force-dynamic"

export default async function AppsPage() {
  const apps = await getApps(await getOutageReports())
  return (
    <>
      <Refresh busy={false} />
      <Apps apps={apps} now={new Date().getTime()} />
    </>
  )
}
