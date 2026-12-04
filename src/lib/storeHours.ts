import { sql } from "@/lib/db/client";
import type { StoreHoursConfig } from "@/lib/actions/settings";

const DEFAULT_HOURS: StoreHoursConfig = [
  { open: false, ranges: [] },
  { open: true,  ranges: [{ from: "10:00", to: "14:30" }, { from: "19:00", to: "23:30" }] },
  { open: true,  ranges: [{ from: "10:00", to: "14:30" }, { from: "19:00", to: "23:30" }] },
  { open: true,  ranges: [{ from: "10:00", to: "14:30" }, { from: "19:00", to: "23:30" }] },
  { open: true,  ranges: [{ from: "10:00", to: "14:30" }, { from: "19:00", to: "23:30" }] },
  { open: true,  ranges: [{ from: "10:00", to: "14:30" }, { from: "19:00", to: "23:30" }] },
  { open: true,  ranges: [{ from: "10:00", to: "14:30" }, { from: "19:00", to: "23:30" }] },
];

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

export async function isStoreOpen(): Promise<boolean> {
  let config = DEFAULT_HOURS;
  try {
    const rows = await sql`SELECT value FROM app_settings WHERE key = 'store_hours' LIMIT 1`;
    if (rows[0]?.value) config = JSON.parse(rows[0].value as string);
  } catch {}

  const now = new Date(
    new Date().toLocaleString("en-US", { timeZone: "America/Argentina/Buenos_Aires" })
  );
  const day = now.getDay();
  const schedule = config[day];
  if (!schedule?.open || !schedule.ranges.length) return false;

  const minutes = now.getHours() * 60 + now.getMinutes();
  return schedule.ranges.some(
    (r) => minutes >= toMinutes(r.from) && minutes < toMinutes(r.to)
  );
}

export function buildStoreHoursLabel(config: StoreHoursConfig): string {
  const DAYS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
  const openDays = config
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => s.open && s.ranges.length > 0);
  if (!openDays.length) return "Cerrado";

  // Agrupar días consecutivos con mismo horario
  const groups: { days: number[]; ranges: { from: string; to: string }[] }[] = [];
  for (const { s, i } of openDays) {
    const key = JSON.stringify(s.ranges);
    const last = groups[groups.length - 1];
    if (last && JSON.stringify(last.ranges) === key && last.days[last.days.length - 1] === i - 1) {
      last.days.push(i);
    } else {
      groups.push({ days: [i], ranges: s.ranges });
    }
  }

  return groups
    .map(({ days, ranges }) => {
      const dayLabel =
        days.length === 1
          ? DAYS[days[0]]
          : `${DAYS[days[0]]} a ${DAYS[days[days.length - 1]]}`;
      const rangeLabel = ranges.map((r) => `${r.from} - ${r.to}`).join(" y ");
      return `${dayLabel}: ${rangeLabel}`;
    })
    .join(" | ");
}
