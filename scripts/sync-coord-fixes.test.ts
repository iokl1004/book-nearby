import { describe, expect, it } from 'vitest'
import { fixFor, searchableAddress } from './sync-coord-fixes'

const suwon = { lat: 37.2937629, lng: 127.0000255 } // 정보나루가 김포 구래작은도서관에 준 좌표
const gimpo = { lat: 37.6453, lng: 126.6286 } // 주소로 찾은 좌표

describe('좌표 바로잡기', () => {
  it('층·괄호를 떼고 주소를 검색한다', () => {
    expect(searchableAddress('경기도 김포시 김포한강9로115번길 25, 2층')).toBe('경기도 김포시 김포한강9로115번길 25')
    expect(searchableAddress('서울특별시 노원구 동일로 1234 (상계동)')).toBe('서울특별시 노원구 동일로 1234')
  })
  it('1km 넘게 어긋나면 주소 좌표로, 가까우면 그대로', () => {
    expect(fixFor(suwon, gimpo)).toEqual([gimpo.lat, gimpo.lng])
    expect(fixFor(suwon, { lat: suwon.lat + 0.003, lng: suwon.lng })).toBeNull() // 약 330m
    expect(fixFor(suwon, null)).toBeNull()
  })
  it('이름으로 찾은 곳이 원래 좌표에 더 가까우면 주소 검색을 믿지 않는다', () => {
    expect(fixFor(suwon, gimpo, suwon)).toBeNull()
    expect(fixFor(suwon, gimpo, gimpo)).toEqual([gimpo.lat, gimpo.lng])
  })
  it('좌표가 비어 있으면 주소 좌표를 쓴다', () => {
    expect(fixFor({ lat: 0, lng: 0 }, gimpo, { lat: 0, lng: 0 })).toEqual([gimpo.lat, gimpo.lng])
  })
})
