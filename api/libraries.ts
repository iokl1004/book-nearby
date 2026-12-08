import { callApi, callApiTimed, isMock, json, QUOTA_MESSAGE, QuotaError, toAvailability, toLibraries } from './_lib/data4library.js'
import { matchHours, meters } from './_lib/match-hours.js'
import { findPlaceId } from './_lib/kakao-place.js'
import type { Hours, HoursRecord, Library } from './_lib/types.js'
import { homepageKey } from './_lib/names.js'
import { parseOperatingTime } from './_lib/operating-time.js'
import { filterLibraries, openFirst } from './_lib/library-filter.js'
import hoursData from './_data/library-hours.json' with { type: 'json' }
import sharedData from './_data/shared-homepages.json' with { type: 'json' }
import coordData from './_data/coord-fixes.json' with { type: 'json' }

// 운영시간은 1년 단위 데이터라 미리 받아둔 파일에서 찾는다 (scripts/sync-library-hours.ts)
const HOURS = hoursData as HoursRecord[]
// 여러 도서관이 같이 쓰는 구·시 통합 홈페이지 (scripts/sync-shared-homepages.ts)
const SHARED_HOMEPAGES = new Set(sharedData as string[])
// 정보나루 좌표가 주소와 1km 넘게 어긋난 도서관의 주소 좌표 (scripts/sync-coord-fixes.ts). 거리순·운영시간 짝 찾기가 틀어지지 않게
const COORD_FIXES: Record<string, number[]> = coordData
const fixCoords = (lib: Library): Library => {
  const fix = COORD_FIXES[lib.code]
  return fix ? { ...lib, lat: fix[0], lng: fix[1] } : lib
}

// 표준데이터에 없는 곳(평생학습관, 일부 작은도서관)은 정보나루의 휴관일·운영시간 글자로 대신한다.
// 운영시간 글자가 깔끔하면 시간으로 해석하고, 애매하면 원문(text)만 넘겨 화면에 그대로 보여준다.
export function fallbackHours(lib: Pick<Library, 'closed' | 'operatingTime'>): Hours | null {
  if (!lib.closed && !lib.operatingTime) return null
  const parsed = parseOperatingTime(lib.operatingTime)
  return {
    closeDay: lib.closed,
    weekday: parsed?.weekday ?? null,
    saturday: parsed?.weekend ?? null,
    holiday: parsed?.weekend ?? null, // 일요일도 주말 시간
    ...(!parsed && lib.operatingTime && { text: lib.operatingTime }),
  }
}

// 도서관마다 대출 여부를 따로 호출하므로(정보나루 하루 한도), 가까운 순으로 정렬한 뒤 3곳씩 나눠 조회한다.
// 처음엔 3곳만, 더 보고 싶으면 "도서관 더 보기"로 다음 3곳 (offset). 상세 화면 1번에 5건 → 3건.
const PAGE_SIZE = 3
const MAX_PAGE_SIZE = 10

// GET /api/libraries?isbn=9788...&region=11[&lat=37.56&lng=126.97][&offset=3][&limit=3][&q=노원][&openOn=20261116][&today=20261116][&also=다른판본ISBN,…]
export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams
  const isbn = params.get('isbn') ?? ''
  const region = params.get('region') ?? '11'
  if (!/^\d{13}$/.test(isbn) || !/^\d{2}$/.test(region)) {
    return json({ error: 'ISBN(13자리)과 지역 코드를 확인해 주세요.' }, 400)
  }
  const lat = Number(params.get('lat')), lng = Number(params.get('lng'))
  const here = params.has('lat') && lat >= 33 && lat <= 39 && lng >= 124 && lng <= 132 ? { lat, lng } : null
  const offset = Math.max(0, Math.floor(Number(params.get('offset')) || 0))
  const limit = Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(Number(params.get('limit')) || PAGE_SIZE)))
  const q = (params.get('q') ?? '').trim().slice(0, 30)
  const openOn = params.get('openOn') ?? ''
  const today = params.get('today') ?? ''
  // "다른 판본도 함께 찾기": 판본마다 소장 조회와 대출 조회가 따로라 정보나루 호출이 판본 수만큼 는다 → 4개까지
  const also = [...new Set((params.get('also') ?? '').split(','))].filter((i) => /^\d{13}$/.test(i) && i !== isbn).slice(0, 4)

  try {
    // 정보나루는 가나다순으로 주기 때문에 전부 받아서 거리순으로 다시 정렬한다.
    // shortcut: 한 지역에 500곳 넘게 소장한 책은 앞 500곳만 본다.
    const lists = await Promise.all([isbn, ...also].map(async (i) => ({ isbn: i, libs: toLibraries(await callApi('libSrchByBook', { isbn: i, region, pageSize: '500' })) })))
    // 같은 도서관이 여러 판본을 가졌으면 하나로 합치고, 가진 판본(isbns)을 모아 둔다
    const byCode = new Map<string, Library & { isbns: string[] }>()
    for (const { isbn: i, libs } of lists) {
      for (const lib of libs) {
        const hit = byCode.get(lib.code)
        if (hit) hit.isbns.push(i)
        else byCode.set(lib.code, { ...fixCoords(lib), isbns: [i] })
      }
    }
    const all = [...byCode.values()]
    const sorted = here
      ? all.map((lib) => ({ ...lib, distance: Math.round(meters(here, lib)) })).sort((a, b) => a.distance - b.distance)
      : all
    // 이름·동네 검색과 "오늘 여는 곳만"은 대출 여부를 묻기 전에 걸러서 정보나루 호출이 늘지 않는다
    const hoursCache = new Map<string, Hours | null>()
    const hoursOf = (lib: Library) => {
      if (!hoursCache.has(lib.code)) hoursCache.set(lib.code, matchHours(lib, HOURS) ?? fallbackHours(lib))
      return hoursCache.get(lib.code)!
    }
    const matched = q || openOn ? filterLibraries(sorted, { q, openOn }, hoursOf) : sorted
    const nearest = openFirst(matched, today, hoursOf) // 오늘 여는 곳 먼저 (운영시간은 우리 데이터라 호출이 늘지 않는다)
    const items = await Promise.all(
      nearest.slice(offset, offset + limit).map(async ({ isbns, ...lib }) => {
        const [exists, placeId] = await Promise.all([
          Promise.all(isbns.map((i) => callApiTimed('bookExist', { libCode: lib.code, isbn13: i }))),
          findPlaceId(lib),
        ])
        const found = exists.map((e) => toAvailability(e.raw))
        return {
          ...lib,
          hasBook: found.some((a) => a.hasBook),
          loanAvailable: found.some((a) => a.loanAvailable), // 가진 판본 중 하나라도 빌릴 수 있으면
          checkedAt: Math.min(...exists.map((e) => e.at)), // 대출 여부를 정보나루에서 확인한 시각 (캐시 때문에 최대 1시간 전일 수 있다)
          placeId,
          homepageShared: !!lib.homepage && SHARED_HOMEPAGES.has(homepageKey(lib.homepage)),
          hours: hoursOf(lib),
        }
      }),
    )
    // nextOffset: 다음 묶음의 시작 위치, 더 없으면 null
    // total: 지역 전체, matched: 거른 뒤 남은 수 (거르지 않으면 total과 같다)
    const nextOffset = offset + limit < nearest.length ? offset + limit : null
    return json({ mock: isMock(), total: all.length, matched: nearest.length, items, nextOffset }, 200, 'max-age=3600, stale-while-revalidate=600')
  } catch (e) {
    console.error(e)
    if (e instanceof QuotaError) return json({ error: QUOTA_MESSAGE }, 429)
    return json({ error: '도서관 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.' }, 502)
  }
}
