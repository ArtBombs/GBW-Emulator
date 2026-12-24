// Abre um .zip e tira os .gb de dentro. Feito para a página do celular, que não tem Uint8Array nem DecompressionStream:
// trabalha com listas comuns. Formato: PKWARE APPNOTE (ZIP) e RFC 1951 (DEFLATE).
import { crc, inspect } from './jogos.js'
import { t } from './textos-celular.js'

export const ZIP_MAX = 0x400000, GAME_MAX = 0x100000
export const isZip = (u) => u.length > 21 && u[0] === 0x50 && u[1] === 0x4b && ((u[2] === 3 && u[3] === 4) || (u[2] === 5 && u[3] === 6))
const w16 = (u, p) => u[p] | (u[p + 1] << 8), w32 = (u, p) => (w16(u, p) | (w16(u, p + 2) << 16)) >>> 0

/** Jogos de dentro do ZIP: [{ name, data }] ou, no lugar de data, error. Falha geral vira exceção com o motivo pronto para mostrar. */
export function unzip(u) {
  let end = u.length - 22
  while (end >= 0 && w32(u, end) !== 0x06054b50) end--
  if (end < 0) throw Error(t('zipRuim'))
  const out = []
  for (let n = w16(u, end + 10), p = w32(u, end + 16); n > 0; n--) {
    if (w32(u, p) !== 0x02014b50) throw Error(t('zipRuim'))
    const flags = w16(u, p + 8), how = w16(u, p + 10), sum = w32(u, p + 16), packed = w32(u, p + 20), size = w32(u, p + 24), nl = w16(u, p + 28), at = w32(u, p + 42)
    let name = ''
    for (let i = 0; i < nl; i++) name += String.fromCharCode(u[p + 46 + i])
    p += 46 + nl + w16(u, p + 30) + w16(u, p + 32)
    try { if (flags & 0x800) name = decodeURIComponent(escapeBytes(name)) } catch (e) {}
    const file = name.replace(/^.*[\\/]/, '')
    if (!/\.gbc?$/i.test(file) || file[0] === '.') continue // pastas, capas e sobras do macOS
    const from = at + 30 + w16(u, at + 26) + w16(u, at + 28)
    let data = null, error = ''
    if (flags & 1) error = t('zipSenha')
    else if (size > GAME_MAX) error = t('grande')
    else {
      try { data = how === 0 ? u.slice(from, from + size) : how === 8 ? inflate(u, from, from + packed, size) : null } catch (e) { data = null }
      if (!data || data.length !== size || crc(data) !== sum.toString(16).padStart(8, '0')) { data = null; error = t('zipRuim') }
    }
    out.push(data ? { name: file, data } : { name: file, error })
  }
  return out
}
/**
 * O que há em um arquivo escolhido, .gb ou .zip. good: [{ id, name, size, data, at }], em que `at` é a posição no ZIP.
 * bad: textos prontos para mostrar.
 */
export function gamesOf(u, label) {
  const good = [], bad = []
  let list = [{ name: label, data: u }]
  try { if (isZip(u)) list = unzip(u); if (!list.length) throw Error(t('zipVazio')) } catch (e) { list = [{ name: label, error: e.message }] }
  list.forEach((f, at) => {
    const g = f.error ? f : inspect(f.data, f.name)
    if (g.error) bad.push(f.name + ': ' + g.error)
    else if (!good.some((x) => x.id === g.id)) good.push({ ...g, data: f.data, at })
  })
  return { good, bad }
}
/** Os recusados em uma frase, depois do que deu certo, ou sozinhos. */
export const refused = (got, after) => (!got.bad.length ? '' : after ? t('recusados', got.bad.map((x) => x.replace(/\.$/, '')).join('; ')) : got.bad.join(' '))
const escapeBytes = (s) => { let r = ''; for (let i = 0; i < s.length; i++) r += '%' + ('0' + s.charCodeAt(i).toString(16)).slice(-2); return r }

const LEN = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258], LEX = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0]
const DIST = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577], DEX = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13]
const ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]

/** Tabela de um código: cada combinação de `bits` bits leva direto a símbolo * 16 + tamanho. */
function build(sizes) {
  const count = [], next = []
  let bits = 0, code = 0
  for (let i = 0; i < 16; i++) count.push(0)
  for (const s of sizes) { count[s]++; if (s > bits) bits = s }
  count[0] = 0
  for (let i = 1; i < 16; i++) { code = (code + count[i - 1]) << 1; next[i] = code }
  const map = []
  for (let i = 1 << bits; i > 0; i--) map.push(-1)
  for (let s = 0; s < sizes.length; s++) {
    const n = sizes[s]
    if (n === 0) continue
    let c = next[n]++, r = 0
    for (let i = 0; i < n; i++) { r = (r << 1) | (c & 1); c >>= 1 } // o DEFLATE lê os códigos de trás para a frente
    for (; r < map.length; r += 1 << n) map[r] = s * 16 + n
  }
  return { map, bits }
}
let fixed = null
function inflate(u, at, end, size) {
  const out = []
  let hold = 0, have = 0, last = 0
  const need = (n) => { while (have < n) { if (at > end + 4) throw Error('fim'); hold |= (at < end ? u[at] : 0) << have; at++; have += 8 } }
  const bits = (n) => { if (n === 0) return 0; need(n); const v = hold & ((1 << n) - 1); hold >>>= n; have -= n; return v }
  const symbol = (h) => { need(h.bits); const v = h.map[hold & (h.map.length - 1)]; if (v === undefined || v < 0) throw Error('código'); hold >>>= v & 15; have -= v & 15; return v >> 4 }
  while (!last) {
    last = bits(1)
    const kind = bits(2)
    if (kind === 0) {
      at -= have >> 3; hold = have = 0 // volta ao começo do byte
      let n = w16(u, at)
      if (((n ^ w16(u, at + 2)) & 65535) !== 65535) throw Error('bloco')
      if (at + 4 + n > end || out.length + n > size) throw Error('bloco')
      for (at += 4, n += at; at < n; at++) out.push(u[at])
      continue
    }
    if (kind === 3) throw Error('bloco')
    let a, b
    if (kind === 1) {
      if (!fixed) { const l = [], d = []; for (let i = 0; i < 288; i++) l.push(i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8); for (let i = 0; i < 30; i++) d.push(5); fixed = [build(l), build(d)] }
      a = fixed[0]; b = fixed[1]
    } else {
      const nl = bits(5) + 257, nd = bits(5) + 1, nc = bits(4) + 4, c = [], s = []
      for (let i = 0; i < 19; i++) c.push(0)
      for (let i = 0; i < nc; i++) c[ORDER[i]] = bits(3)
      const h = build(c)
      while (s.length < nl + nd) {
        const v = symbol(h)
        if (v < 16) { s.push(v); continue }
        const again = v === 16 ? s[s.length - 1] : 0
        for (let k = v === 16 ? 3 + bits(2) : v === 17 ? 3 + bits(3) : 11 + bits(7); k > 0; k--) s.push(again)
      }
      a = build(s.slice(0, nl)); b = build(s.slice(nl, nl + nd))
    }
    for (;;) {
      const v = symbol(a)
      if (v < 256) { out.push(v); if (out.length > size) throw Error('tamanho'); continue }
      if (v === 256) break
      const n = LEN[v - 257] + bits(LEX[v - 257]), d = symbol(b), back = DIST[d] + bits(DEX[d])
      if (!(back <= out.length) || out.length + n > size) throw Error('distância')
      for (let k = n, p = out.length - back; k > 0; k--) out.push(out[p++])
    }
  }
  return out
}
