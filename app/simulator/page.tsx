import { Simulator } from "@/app/simulator/simulator"
import { getApps } from "@/lib/data/apps"

export const dynamic = "force-dynamic"

export default async function SimulatorPage() {
  const apps = await getApps()
  return <Simulator demoApps={apps.filter(({ mode }) => mode)} />
}
