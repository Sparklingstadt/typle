import { useId } from "react"
import { useTranslations } from "next-intl"
import { BookOpen, Info, type LucideIcon } from "lucide-react"
import { LinkCard } from "@/components/ui/link-card"

const cards: { key: "guide" | "about"; href: string; icon: LucideIcon }[] = [
  { key: "guide", href: "/guide", icon: BookOpen },
  { key: "about", href: "/about", icon: Info },
]

/** The guide and about pages as cards, for the home of someone who has not practised yet. */
export default function HelpCards() {
  const t = useTranslations("home.welcome.help")
  const id = useId()
  return <nav aria-labelledby={id} className="mt-8">
    <h2 id={id} className="text-lg mb-3">{t("title")}</h2>
    <div className="grid gap-3 sm:grid-cols-2">
      {cards.map(({ key, href, icon }) => <LinkCard key={key} href={href} icon={icon} title={t(`${key}.title`)} text={t(`${key}.text`)} />)}
    </div>
  </nav>
}
