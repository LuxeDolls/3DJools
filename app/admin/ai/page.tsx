import { isAdmin } from "@/lib/admin-auth"
import results from "@/lib/ai/results.json"
import { Pilot } from "@/components/admin/ai/pilot"

export const metadata = {
  title: "ИИ-пилот | 3DEureka",
  robots: { index: false },
}

export default async function PilotPage() {
  if (!(await isAdmin())) return null
  return <Pilot runs={results} />
}
