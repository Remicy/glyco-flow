const TZ = "Asia/Taipei"

type Parts = { year: string; month: string; day: string; hour: string; minute: string }

function taipeiParts(d: Date): Parts {
  const list = new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d)
  const get = (type: string) => list.find((part) => part.type === type)?.value ?? ""
  let hour = get("hour")
  if (hour === "24") hour = "00"
  return { year: get("year"), month: get("month"), day: get("day"), hour, minute: get("minute") }
}

export function dayKey(iso: string): string {
  const p = taipeiParts(new Date(iso))
  return `${p.year}-${p.month}-${p.day}`
}

export function addCalendarDays(key: string, delta: number): string {
  const [y, m, d] = key.split("-").map(Number)
  const utc = new Date(Date.UTC(y, m - 1, d + delta))
  const mm = String(utc.getUTCMonth() + 1).padStart(2, "0")
  const dd = String(utc.getUTCDate()).padStart(2, "0")
  return `${utc.getUTCFullYear()}-${mm}-${dd}`
}

/** `YYYY-MM-DDTHH:mm` in Asia/Taipei, for datetime-local inputs. */
export function toTaipeiInput(d: Date): string {
  const p = taipeiParts(d)
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`
}

/** Interpret a datetime-local value as Asia/Taipei (no daylight saving). */
export function fromTaipeiInput(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null
  const d = new Date(`${value}:00+08:00`)
  if (Number.isNaN(d.getTime())) return null
  return d.toISOString()
}

export function formatTime(iso: string): string {
  const p = taipeiParts(new Date(iso))
  return `${p.hour}:${p.minute}`
}

export function formatHeader(d: Date): string {
  const p = taipeiParts(d)
  const weekday = new Intl.DateTimeFormat("zh-TW", { timeZone: TZ, weekday: "short" }).format(d)
  return `${Number(p.month)}月${Number(p.day)}日 ${weekday} ${p.hour}:${p.minute}`
}

export function formatDayLabel(iso: string, now = new Date()): string {
  const key = dayKey(iso)
  const today = dayKey(now.toISOString())
  if (key === today) return "今天"
  if (key === addCalendarDays(today, -1)) return "昨天"
  const p = taipeiParts(new Date(iso))
  const weekday = new Intl.DateTimeFormat("zh-TW", { timeZone: TZ, weekday: "short" }).format(new Date(iso))
  return `${Number(p.month)}/${Number(p.day)} ${weekday}`
}
