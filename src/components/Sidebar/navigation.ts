import { BookOpen, ExternalLink, History, House, Info, Keyboard, Library, List, Settings, TableProperties, type LucideIcon } from "lucide-react"
import type nav from "@/messages/ja/nav.json"

// Names are keys of the `nav` messages; each matches its page's heading so the sidebar and the page read the same.
type LinkName = keyof typeof nav.links
type SectionName = keyof typeof nav.sections

/** Pages that share one row of the sidebar, which opens the first of them; they link to each other with SectionTabs. One of emailLogin is a tab only for an account of the email login. */
export const sections: Record<SectionName, { name: LinkName; path: string; emailLogin?: boolean }[]> = {
  records: [
    { name: "records", path: "/records" },
    { name: "rankings", path: "/rankings" },
  ],
  settings: [
    { name: "general", path: "/settings/general" },
    { name: "input", path: "/settings/input" },
    { name: "interests", path: "/settings/interests" },
    { name: "devices", path: "/settings/devices" },
    { name: "password", path: "/settings/password", emailLogin: true },
  ],
}

export type NavLink = { path: string; icon: LucideIcon; external?: boolean } & ({ name: LinkName; section?: undefined } | { section: SectionName; name?: undefined })
export type NavGroup = { label?: keyof typeof nav.groups; links: NavLink[] }

export const mainNavigation: NavGroup[] = [
  { links: [{ name: "home", path: "/home", icon: House }] },
  { label: "practice", links: [
    { name: "play", path: "/play", icon: Keyboard },
    { section: "records", path: "/records", icon: History },
  ] },
  { label: "wordLists", links: [
    { name: "edit", path: "/edit", icon: List },
    // Creating a pack is a button on /edit and /play: this row opens the catalog.
    { name: "catalog", path: "/packs/catalog", icon: Library },
    { name: "words", path: "/words", icon: TableProperties },
  ] },
  { links: [{ section: "settings", path: "/settings/general", icon: Settings }] },
]

export const helpNavigation: NavLink[] = [
  { name: "guide", path: "/guide", icon: BookOpen },
  { name: "about", path: "/about", icon: Info },
  { name: "github", path: "https://github.com/Sparklingstadt/typle-r", icon: ExternalLink, external: true },
]

export const isCurrentPath = (pathname: string, path: string) => pathname === path || pathname.startsWith(`${path}/`)
