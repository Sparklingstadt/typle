"use client"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useTranslations } from "next-intl"
import { isCurrentPath, sections } from "@/components/Sidebar/navigation"
import { isEmailAccount } from "@/lib/emailLogin"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"

/** The pages that share one row of the sidebar, as tabs at the top of each of them. */
export default function SectionTabs({ section }: { section: keyof typeof sections }) {
  const t = useTranslations("nav")
  const pathname = usePathname()
  const { data: session } = useSession()
  const pages = sections[section].filter(page => !page.emailLogin || isEmailAccount(session?.user.id))
  return <nav aria-label={t(`sections.${section}`)} className="mb-6 border-b">
    <ul className="-mb-px flex flex-wrap gap-x-1">
      {pages.map(({ name, path }) => {
        const current = isCurrentPath(pathname, path)
        return <li key={path}>
          <Link href={path} aria-current={current ? "page" : undefined}
            className={cn("flex h-10 items-center border-b-2 px-3 text-sm outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
              current ? "border-primary font-medium text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}>
            {t(`links.${name}`)}
          </Link>
        </li>
      })}
    </ul>
  </nav>
}
