const DAY = 86_400_000
/** Độ lệch múi giờ (ms) tại một thời điểm. */
function offset(at: Date, tz: string) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
      .formatToParts(at).map(x => [x.type, Number(x.value)]))
  return Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!) - Math.floor(at.getTime() / 1000) * 1000
}
/** Thứ trong tuần theo ISO, 1 là thứ Hai. */
const isoDay = (at: Date, tz: string) => new Date(at.getTime() + offset(at, tz)).getUTCDay() || 7

export function nextWorkday(at: Date, workdays: number[], tz: string) {
  let d = at
  while (!workdays.includes(isoDay(d, tz))) d = new Date(d.getTime() + DAY)
  return d
}
export function addWorkdays(at: Date, n: number, workdays: number[], tz: string) {
  let d = at
  for (let left = n; left > 0; ) {
    d = new Date(d.getTime() + DAY)
    if (workdays.includes(isoDay(d, tz))) left--
  }
  return d
}
/** Đặt giờ địa phương trong ngày của `at`. */
export function atLocalHour(at: Date, hour: number, tz: string) {
  const local = new Date(at.getTime() + offset(at, tz))
  local.setUTCHours(hour, 0, 0, 0)
  const guess = new Date(local.getTime() - offset(at, tz))
  return new Date(local.getTime() - offset(guess, tz))
}
/** Đổi "YYYY-MM-DDTHH:mm" theo giờ địa phương sang thời điểm tuyệt đối; null nếu không hợp lệ. */
export function localToDate(s: string, tz: string): Date | null {
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/.exec(s.trim()), t = m ? Date.parse(`${m[1]}T${m[2]}:00Z`) : NaN
  if (!m || Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== m[1]) return null
  const guess = new Date(t - offset(new Date(t), tz))
  return new Date(t - offset(guess, tz))
}
/** Ví dụ: "Thứ Năm, 2026-12-31 09:00". */
export const localStamp = (at: Date, tz: string) =>
  `${new Intl.DateTimeFormat('vi-VN', { timeZone: tz, weekday: 'long' }).format(at)}, ${new Date(at.getTime() + offset(at, tz)).toISOString().slice(0, 16).replace('T', ' ')}`
