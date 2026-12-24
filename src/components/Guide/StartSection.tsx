import Link from "next/link"
import { ArrowRight, History, Keyboard, Library, type LucideIcon } from "lucide-react"
import { useGuideText } from "@/components/Guide/GuideParts"

// The order a new user goes through: /play offers official packs to someone without one, so practice comes first.
const steps: { icon: LucideIcon; key: "practice" | "add" | "review"; links: { label: "practice.action" | "add.catalog" | "add.create" | "review.action"; href: string }[] }[] = [
  { icon: Keyboard, key: "practice", links: [{ label: "practice.action", href: "/play" }] },
  { icon: Library, key: "add", links: [{ label: "add.catalog", href: "/packs/catalog" }, { label: "add.create", href: "/packs/create" }] },
  { icon: History, key: "review", links: [{ label: "review.action", href: "/records" }] },
]

export default function StartSection() {
  const { t } = useGuideText()
  return <section aria-labelledby="start-heading">
    <h2 id="start-heading" className="mb-3 text-base font-bold">{t("start.title")}</h2>
    <ol className="grid gap-3 sm:grid-cols-3">
      {steps.map(({ icon: Icon, key, links }, index) => <li key={key} className="flex flex-col gap-2 rounded-xl border bg-card p-4">
        <div className="flex items-center gap-2">
          <span className="grid size-6 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground" aria-hidden="true">{index + 1}</span>
          <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
        </div>
        <h3 className="text-[15px] font-bold leading-6">{t(`start.${key}.title`)}</h3>
        <p className="text-sm leading-6 text-muted-foreground">{t(`start.${key}.text`)}</p>
        <div className="mt-auto flex flex-wrap gap-x-4 gap-y-1 pt-1">
          {links.map(({ label, href }) => <Link key={href} href={href} className="inline-flex w-fit items-center gap-1 rounded-sm text-sm font-medium outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">{t(`start.${label}`)}<ArrowRight className="size-3.5" aria-hidden="true" /></Link>)}
        </div>
      </li>)}
    </ol>
  </section>
}
