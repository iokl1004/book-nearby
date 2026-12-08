import { useLayoutEffect, useRef, useState, type MouseEvent } from 'react'
import { formatDistance, homepageLabel, type LibraryWithAvailability } from '../api'
import { openStatus } from '../hours'

// 운영 상태를 알면 "운영 중 · 22:00까지"처럼, 모르면 운영시간 원문을, 원문도 없으면 확인 방법을 안내한다.
// ("정보 없음"만 보여주면 문을 닫은 건지 정보가 빠진 건지 헷갈리기 때문)
function OpenState({ lib }: { lib: LibraryWithAvailability }) {
  const { hours } = lib
  const status = openStatus(hours)
  const known = status.kind !== 'unknown'
  // 운영시간 원문이 긴 곳("평일 09:00~22:00(자료실), 09:00~18:00(어린이실)…")은 3줄까지만 보여주고 "더 보기"로 편다
  const box = useRef<HTMLDivElement>(null)
  const [long, setLong] = useState(false)
  const [open, setOpen] = useState(false)
  // 글꼴이 늦게 오면 대신 쓴 글꼴로 재서 넘친다고 잘못 볼 수 있어, 글꼴을 받은 뒤 한 번 더 잰다 (펼친 동안은 재지 않는다)
  // shortcut: 창 크기를 바꿔도 다시 재지 않음(필요하면 ResizeObserver)
  useLayoutEffect(() => {
    const measure = () => {
      const el = box.current
      if (el?.classList.contains('folded')) setLong(el.scrollHeight > el.clientHeight + 1)
    }
    measure()
    document.fonts?.ready.then(measure)
  }, [hours])
  return (
    <div className="open-wrap">
      <div ref={box} className={open ? 'open-lines' : 'open-lines folded'}>
        <span className={`open-state ${status.kind}`}>
          {known
            ? <b>{status.label}</b>
            : hours?.text
              ? <span className="hours-text">🕘 {hours.text}</span>
              : <b>{lib.tel ? '운영시간 정보가 없어요' : '운영시간은 도서관에 확인해 주세요'}</b>}
          {hours?.closeDay && <> · 휴관 {hours.closeDay}</>}
        </span>
        {/* 시간은 해석했어도 원문이 따로 있으면(오늘 휴관 등) 함께 보여준다 */}
        {known && hours?.text && <span className="open-state hours-text">🕘 {hours.text}</span>}
      </div>
      {long && (
        <button type="button" className="fold-btn" aria-expanded={open} onClick={(e) => { stop(e); setOpen(!open) }}>
          {open ? '접기 ▲' : '운영시간 더 보기 ▼'}
        </button>
      )}
    </div>
  )
}

// 클립보드 API가 막힌 환경(권한 설정, 일부 인앱 브라우저)에서는 권한이 필요 없는 예전 방식으로 한 번 더 시도한다
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.cssText = 'position:fixed;opacity:0'
    document.body.append(area)
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    return ok
  }
}

const telHref = (tel: string) => `tel:${tel.replace(/[^\d+]/g, '')}`

// 항목 안의 복사 버튼·전화·홈페이지를 누를 때 도서관 선택(지도 이동)까지 같이 일어나지 않게 한다
const stop = (e: MouseEvent) => e.stopPropagation()

type Props = { lib: LibraryWithAvailability; active: boolean; onSelect: () => void }

// 도서관 이름이 선택 버튼이고(키보드로도 선택 가능), 항목의 빈 곳을 눌러도 선택된다.
// 버튼 안에는 다른 버튼·링크를 넣을 수 없어서, 주소 복사·전화·홈페이지는 이름 버튼 밖에 둔다.
export default function LibraryItem({ lib, active, onSelect }: Props) {
  const [copyState, setCopyState] = useState<'idle' | 'done' | 'fail'>('idle')
  const copyAddress = async (e: MouseEvent) => {
    stop(e)
    const ok = await copyText(lib.address)
    setCopyState(ok ? 'done' : 'fail')
    setTimeout(() => setCopyState('idle'), 1500)
  }

  const callFirst = !!lib.tel && openStatus(lib.hours).kind === 'unknown' && !lib.hours?.text

  return (
    <li id={`lib-${lib.code}`} className={active ? 'lib-item active' : 'lib-item'} onClick={onSelect}>
      <div className="lib-info">
        <button type="button" className="lib-name" aria-pressed={active} onClick={(e) => { stop(e); onSelect() }}>
          {lib.name}
          {lib.distance != null && <span className="distance">{formatDistance(lib.distance)}</span>}
        </button>

        {lib.address && (
          <span className="lib-line lib-addr">
            <span>📍 {lib.address}</span>
            <button type="button" className="copy-btn" onClick={copyAddress} aria-label={`${lib.name} 주소 복사`}>
              {copyState === 'done' ? '복사됨 ✓' : copyState === 'fail' ? '복사 실패' : '복사'}
            </button>
          </span>
        )}
        {lib.tel && !callFirst && (
          <a className="lib-line lib-tel" href={telHref(lib.tel)} onClick={stop}>
            ☎ {lib.tel}
          </a>
        )}
        <OpenState lib={lib} />
        {/* 운영시간을 전혀 모르면 헛걸음하지 않게 전화부터 권한다 */}
        {callFirst && (
          <a className="call-btn" href={telHref(lib.tel)} onClick={stop}>
            <span>☎ 전화로 운영시간 확인</span> <span className="call-num">{lib.tel}</span>
          </a>
        )}
        {lib.homepage && (
          <a className="lib-home" href={lib.homepage} target="_blank" rel="noopener noreferrer" onClick={stop}>
            🔗 {lib.homepage.replace(/^https?:\/\//, '').replace(/\/$/, '')}
            {lib.homepageShared && <span className="lib-home-tag"> · {homepageLabel(lib).replace(' 도서관', '')}</span>}
          </a>
        )}
      </div>
      <span className={lib.loanAvailable ? 'badge ok' : 'badge no'}>
        {lib.loanAvailable ? '대출 가능' : '대출 중'}
      </span>
    </li>
  )
}
