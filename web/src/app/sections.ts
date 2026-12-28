import {
  CalendarClock,
  ChartNoAxesCombined,
  History,
  LayoutDashboard,
  Logs,
  Settings2,
  SlidersHorizontal,
  Blocks,
} from "lucide-react";
export const navigation = [
  {
    group: "Workspace",
    links: [
      { name: "Overview", hash: "", Icon: LayoutDashboard },
      { name: "Search activity", hash: "activity", Icon: ChartNoAxesCombined },
      { name: "Search profiles", hash: "profiles", Icon: SlidersHorizontal },
      { name: "Scheduling", hash: "scheduling", Icon: CalendarClock },
      { name: "History", hash: "history", Icon: History },
    ],
  },
  {
    group: "System",
    links: [
      { name: "Apps", hash: "apps", Icon: Blocks },
      { name: "Logs", hash: "logs", Icon: Logs },
      { name: "Settings", hash: "settings", Icon: Settings2 },
    ],
  },
];

const links = navigation.flatMap((group) => group.links);

export function currentSection(hash: string) {
  return links.find((link) => "#" + link.hash === hash) ?? { name: "Overview", hash: "" };
}
