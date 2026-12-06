import type { Book } from '../api/_lib/types'

// 같은 책의 다른 판본(벚꽃 에디션, 큰글자도서, 양장 한정판…)을 한 묶음으로 본다.
// 부제(: 뒤), 괄호 속 판본 설명과 띄어쓰기를 뗀 제목 + 첫 저자가 같으면 같은 책. 권 번호("2")는 남겨서 1권·2권은 따로.
// shortcut: 괄호 없이 붙은 판본 이름("토지 천경자 에디션")은 다른 책으로 본다. 자주 보이면 낱말 목록을 더한다.
export function editionKey(book: Pick<Book, 'title' | 'authors'>) {
  const title = book.title.split(':')[0].replace(/\([^)]*\)|\[[^\]]*\]/g, '').replace(/\s/g, '').toLowerCase()
  const author = book.authors.replace(/^[^:]*:\s*/, '').split(',')[0].replace(/\s/g, '')
  return `${title}|${author}`
}

// 검색 순서를 지키며 묶는다. 묶음의 첫 책이 대표 (검색어에 가장 잘 맞는 판본)
export function groupEditions<T extends Pick<Book, 'title' | 'authors'>>(books: T[]): T[][] {
  const groups = new Map<string, T[]>()
  for (const book of books) {
    const key = editionKey(book)
    const group = groups.get(key)
    if (group) group.push(book)
    else groups.set(key, [book])
  }
  return [...groups.values()]
}
