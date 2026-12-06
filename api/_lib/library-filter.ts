import { closeReason, dayParts } from './close-day.js'
import type { Hours, Library } from './types.js'

// 소장 도서관 목록 거르기. 대출 여부를 묻기 "전에" 거르므로 정보나루 호출이 늘지 않는다.
// q: 도서관 이름이나 주소(구·동)에 들어 있는 말 ("노원", "도곡")
// openOn: "20261116" 그날 휴관이 아닌 곳만. 휴관일 정보가 없는 곳은 알 수 없으니 남겨 둔다.
// 그날 휴관인지 (휴관일 정보가 없으면 알 수 없으니 휴관이 아닌 것으로 친다)
const closedOn = (hours: Hours | null, date: ReturnType<typeof dayParts>) => !!hours?.closeDay && closeReason(hours.closeDay, date) !== null

export function filterLibraries<T extends Library>(
  libs: T[],
  { q, openOn }: { q?: string; openOn?: string },
  hoursOf: (lib: T) => Hours | null,
): T[] {
  const words = (q ?? '').toLowerCase().split(/\s+/).filter(Boolean)
  const date = openOn && /^\d{8}$/.test(openOn) ? dayParts(openOn) : null
  return libs.filter((lib) => {
    const text = `${lib.name} ${lib.address}`.toLowerCase().replace(/\s/g, '')
    if (!words.every((w) => text.includes(w))) return false
    if (!date) return true
    return !closedOn(hoursOf(lib), date)
  })
}

// 그날 휴관인 곳을 뒤로 보낸다. 나머지 순서(가까운 순)는 그대로. 가장 가까운 곳이 휴관이면 헛걸음이라서.
export function openFirst<T extends Library>(libs: T[], ymd: string, hoursOf: (lib: T) => Hours | null): T[] {
  if (!/^\d{8}$/.test(ymd)) return libs
  const date = dayParts(ymd)
  const closed = libs.filter((lib) => closedOn(hoursOf(lib), date))
  return closed.length ? [...libs.filter((lib) => !closed.includes(lib)), ...closed] : libs
}
