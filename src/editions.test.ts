import { describe, expect, it } from 'vitest'
import { groupEditions } from './editions'

const b = (title: string, authors = '김호연') => ({ title, authors })
const titles = (groups: { title: string }[][]) => groups.map((g) => g.map((x) => x.title))

describe('판본 묶기', () => {
  it('괄호 속 판본 설명만 다르면 한 묶음, 권 번호·다른 저자·번역서는 따로', () => {
    expect(titles(groupEditions([
      b('불편한 편의점(벚꽃 에디션)'), b('불편한 편의점 2(단풍 에디션)'), b('불편한 편의점(큰글자도서)'),
      b('불편한 편의점 (중문판) 不便的便利店', '金浩然 김호연'), b('불편한 편의점 북투어', '김미쇼'), b('불편한 편의점 2(큰글자도서)'),
    ]))).toEqual([
      ['불편한 편의점(벚꽃 에디션)', '불편한 편의점(큰글자도서)'],
      ['불편한 편의점 2(단풍 에디션)', '불편한 편의점 2(큰글자도서)'],
      ['불편한 편의점 (중문판) 不便的便利店'],
      ['불편한 편의점 북투어'],
    ])
  })
  it('띄어쓰기와 "지은이:" 표시는 무시', () => {
    expect(groupEditions([b('어린 왕자', '앙투안 드 생텍쥐페리'), b('어린왕자(미니북)', '지은이: 앙투안 드 생텍쥐페리, 옮긴이: 김')])).toHaveLength(1)
  })
})
