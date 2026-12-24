import { t } from './textos-celular.js'

// Jogos que já vêm no app (todos livres) e as regras para aceitar um arquivo.
export const VERSION = '0.19.0'
export const PART = 8192 // o arquivo viaja em pedaços deste tamanho
export const INCLUDED = [
  { id: 'adjustris', name: 'Adjustris', file: 'adjustris.bin' }, // Dave VanEe, CC0
  { id: 'dunas', name: 'Dunas', file: 'dunas.bin' }, // demonstração feita para este projeto
]
const KNOWN = [0, 1, 2, 3, 5, 6, 8, 9, 0x0f, 0x10, 0x11, 0x12, 0x13, 0x19, 0x1a, 0x1b, 0x1c, 0x1d, 0x1e]

/** Confere o arquivo pelo cabeçalho. Devolve { error } ou os dados do jogo. */
export function inspect(u, fileName) {
  if (u.length > 6 && ((u[0] === 0x37 && u[1] === 0x7a && u[2] === 0xbc) || (u[0] === 0x52 && u[1] === 0x61 && u[2] === 0x72 && u[3] === 0x21))) return { error: t('outroPacote') }
  if (u.length < 0x8000) return { error: t('pequeno') }
  if (u.length > 0x100000) return { error: t('grande') }
  let x = 0
  for (let i = 0x134; i < 0x14d; i++) x = (x - u[i] - 1) & 255
  if (x !== u[0x14d]) return { error: t('cabecalho') }
  if (u[0x143] === 0xc0) return { error: t('soColorido') }
  if (KNOWN.indexOf(u[0x147]) < 0) return { error: t('chip') }
  const name = String(fileName || t('jogo')).replace(/\.[^.]*$/, '').replace(/\s*[([].*$/, '').replace(/_/g, ' ').trim().slice(0, 24) || t('jogo')
  return { id: crc(u), name, size: u.length }
}
/** Cada grupo de jogos tem uma página, com um núcleo que só leva os atalhos dele. Título do cabeçalho -> página. */
const GROUPS = [[/^POKEMON (YELLOW|RED|BLUE)/, '-pk'], [/^MARIOLAND2/, '-ml'], [/^TETRIS(2| PLUS| ATTACK| BLAST)/, '-tt'], [/^BA\.TOSHINDEN/, '-to']]
export function pageOf(title) { for (const [r, p] of GROUPS) if (r.test(title)) return 'page/game' + p; return 'page/game' }
/** Título gravado no cabeçalho: 16 bytes a partir de 0x134. */
export function titleOf(u) { let s = ''; for (let i = 0; i < 16 && u[i] > 31 && u[i] < 127; i++) s += String.fromCharCode(u[i]); return s.trim() }
let table = null // lista comum: a página do celular não tem Int32Array
export const crc = (u) => crcEnd(crcAdd(-1, u))
/** O mesmo, aos poucos: comece com -1, some cada trecho e feche com crcEnd. */
export function crcAdd(c, u) {
  if (!table) { table = []; for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; table[i] = c } }
  const t = table, n = u.length
  for (let i = 0; i < n; i++) c = t[(c ^ u[i]) & 255] ^ (c >>> 8)
  return c
}
export const crcEnd = (c) => ((c ^ -1) >>> 0).toString(16).padStart(8, '0')
/** Soma por amostra: barata para o relógio e suficiente para pegar pedaço trocado ou cortado. */
export function check(u, from, to) { let s = to - from; for (let i = from; i < to; i += 16) s = (s * 31 + u[i]) | 0; return s }
