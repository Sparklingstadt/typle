import DashboardLoading from "@/components/Dashboard/DashboardLoading"
import { PageMain } from "@/components/ui/page-layout"

// Prefetched with the links here, so a click shows it at once; the page shows the same while it reads the workspace.
export default function Loading() {
  return <PageMain width="wide"><DashboardLoading /></PageMain>
}
