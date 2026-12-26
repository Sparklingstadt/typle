import Link from "next/link"
import { ChevronRight, type LucideIcon } from "lucide-react"
import { IconTile } from "@/components/ui/icon-tile"

/** One link styled like a Card (which cannot wrap a link), so the whole card is the target. */
export function LinkCard({ href, icon, title, text }: { href: string; icon: LucideIcon; title: string; text: string }) {
  return <Link href={href} className="flex items-center gap-4 rounded-xl border bg-card p-4 text-card-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
    <IconTile icon={icon} className="shrink-0" />
    <span className="flex min-w-0 flex-col gap-1">
      <span className="font-medium">{title}</span>
      <span className="text-sm text-muted-foreground">{text}</span>
    </span>
    <ChevronRight className="ms-auto size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
  </Link>
}
