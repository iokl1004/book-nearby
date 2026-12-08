// 정보나루 전국 도서관 목록 → api/_data/coord-fixes.json
// 정보나루 좌표가 주소와 전혀 다른 곳을 가리키는 도서관이 있다 (김포 구래작은도서관이 수원에 찍힘).
// 주소를 카카오 주소 검색으로 좌표로 바꿔 보고, 1km 넘게 어긋난 곳만 주소 좌표로 바로잡아 둔다.
// 사용법: npm run sync:coords   (.env의 DATA4LIBRARY_KEY·KAKAO_REST_KEY 사용, 정보나루는 지역마다 1~2건, 카카오는 도서관마다 1건 + 어긋난 곳마다 1건)
import { writeFileSync } from 'node:fs'
import { REGIONS } from '../api/_lib/names.ts'
import { meters } from '../api/_lib/match-hours.ts'

const PAGE_SIZE = 1000
const MAX_GAP = 1000 // m. 이보다 어긋나면 바로잡는다 (건물 입구·지번 차이 정도는 그대로 둔다)

type Lib = { code: string; name: string; address: string; lat: number; lng: number }
type Point = { lat: number; lng: number }

// "경기도 김포시 김포한강9로115번길 25, 2층" → "경기도 김포시 김포한강9로115번길 25" (층·호·괄호는 주소 검색을 방해한다)
export const searchableAddress = (address: string) => address.split(/[,(]/)[0].trim()

// 주소 좌표를 찾았고 1km 넘게 떨어졌을 때만 바로잡을 좌표를 돌려준다.
// 옛 지번 주소("장호원3리 371")는 주소 검색이 엉뚱한 곳을 줄 수 있어서, 카카오맵에서 이름으로 찾은 곳(byName)이
// 원래 좌표에 더 가까우면 원래 좌표를 믿는다. 이름으로 못 찾으면 주소를 믿는다(점검해 보니 대부분 주소가 맞았다).
export function fixFor(lib: Point, byAddress: Point | null, byName: Point | null = null): [number, number] | null {
  if (!byAddress) return null
  const broken = !(lib.lat >= 33 && lib.lat <= 39 && lib.lng >= 124 && lib.lng <= 132) // 좌표가 비었거나 0
  if (!broken && meters(lib, byAddress) <= MAX_GAP) return null
  if (!broken && byName && meters(byName, lib) < meters(byName, byAddress)) return null
  return [Number(byAddress.lat.toFixed(6)), Number(byAddress.lng.toFixed(6))]
}

async function librariesOf(key: string, region: string): Promise<Lib[]> {
  const out: Lib[] = []
  for (let page = 1; ; page++) {
    const qs = new URLSearchParams({ authKey: key, format: 'json', region, pageNo: String(page), pageSize: String(PAGE_SIZE) })
    const body: any = await (await fetch(`http://data4library.kr/api/libSrch?${qs}`)).json()
    if (body?.response?.error) throw new Error(`정보나루 오류 (지역 ${region}): ${body.response.error}`)
    const libs = body.response.libs ?? []
    out.push(...libs.map(({ lib }: any) => ({ code: lib.libCode, name: lib.libName, address: lib.address ?? '', lat: Number(lib.latitude), lng: Number(lib.longitude) })))
    if (libs.length < PAGE_SIZE) return out
  }
}

async function kakao(key: string, kind: 'address' | 'keyword', query: string): Promise<Point | null> {
  if (!query) return null
  const res = await fetch(`https://dapi.kakao.com/v2/local/search/${kind}.json?${new URLSearchParams({ query, size: '1' })}`, { headers: { Authorization: `KakaoAK ${key}` } })
  if (!res.ok) throw new Error(`카카오 ${kind} 검색 ${res.status}`)
  const doc = ((await res.json()) as any).documents?.[0]
  return doc ? { lat: Number(doc.y), lng: Number(doc.x) } : null
}

if (import.meta.main) {
  const d4l = process.env.DATA4LIBRARY_KEY
  const key = process.env.KAKAO_REST_KEY
  if (!d4l || !key) throw new Error('.env에 DATA4LIBRARY_KEY와 KAKAO_REST_KEY를 넣어 주세요.')
  const fixes: Record<string, [number, number]> = {}
  for (const [code, name] of REGIONS) {
    const libs = await librariesOf(d4l, code)
    let fixed = 0
    // 카카오 호출을 5개씩 묶어서 보낸다
    for (let i = 0; i < libs.length; i += 5) {
      await Promise.all(libs.slice(i, i + 5).map(async (lib) => {
        const byAddress = await kakao(key, 'address', searchableAddress(lib.address))
        if (!fixFor(lib, byAddress)) return
        // 어긋난 곳만 이름으로 한 번 더 찾아 확인한다 (카카오 호출은 어긋난 곳 수만큼만 는다)
        const fix = fixFor(lib, byAddress, await kakao(key, 'keyword', lib.name))
        if (!fix) return console.log(`  ${lib.name}: 주소 검색이 틀린 것 같아 그대로 둠`)
        fixes[lib.code] = fix
        fixed++
        console.log(`  ${lib.name} (${lib.address}): ${Math.round(meters(lib, { lat: fix[0], lng: fix[1] }) / 1000)}km 어긋남`)
      }))
    }
    console.log(`${name}: 도서관 ${libs.length}곳 중 ${fixed}곳 바로잡음`)
  }
  const sorted = Object.fromEntries(Object.entries(fixes).sort(([a], [b]) => a.localeCompare(b)))
  writeFileSync(new URL('../api/_data/coord-fixes.json', import.meta.url), JSON.stringify(sorted, null, 1))
  console.log(`전국 ${Object.keys(fixes).length}곳 저장 완료`)
}
