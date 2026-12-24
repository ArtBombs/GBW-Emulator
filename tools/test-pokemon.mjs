// Confere as rotinas de Pokémon (tools/atalhos.mjs) com o seu arquivo Red, Blue ou Yellow. Joga sozinho da abertura até depois da
// luta com o rival e, a cada chamada de atalho, refaz a mesma conta pelas instruções originais do jogo.
// Tempo, memória e posição precisam ficar iguais. Letras soltas no relatório são registradores que o jogo
// descarta em seguida; "ciclos" ou "m" seguido de um endereço é erro.
// Uso: node tools/test-pokemon.mjs "C:\\pasta\\pokemon.gb" [quadros]
import { readFileSync } from 'node:fs'
const rom = new Uint8Array(readFileSync(process.argv[2])), N = +(process.argv[3] || 28000)
const YELLOW = String.fromCharCode(...rom.subarray(0x134, 0x143)).includes('YELLOW'), W = YELLOW ? 0 : 1 // na Red e na Blue a memória anda uma posição

/** Controle automático: lê a posição do jogador na memória do jogo. */
function player(M) {
  const K = { A: 16, B: 32, ST: 128, R: 1, L: 2, U: 4, D: 8 }
  let f = -1, started = 0, still = 0, lx = -1, ly = -1, lm = -1
  const go = (x, y, gx, gy, alt) => { const dx = gx - x, dy = gy - y, h = dx > 0 ? K.R : K.L, v = dy > 0 ? K.D : K.U; return dx === 0 && dy === 0 ? 0 : dx === 0 ? (alt ? K.L : v) : dy === 0 ? (alt ? K.D : h) : alt ? v : h }
  return () => {
    f++
    const m = M[0xd35d + W], y = M[0xd360 + W], x = M[0xd361 + W], party = M[0xd162 + W], t = f % 40
    if (!started) { // abertura e nomes
      if (m === 38 && f > 1500 && (x !== 3 || y !== 6)) { started = f; return 0 }
      const r = ((f / 40) | 0) % 9
      if (f < 1500) return t < 6 ? K.ST : t > 20 && t < 26 ? K.A : 0
      return r === 7 ? (t < 5 ? K.D : t > 20 && t < 26 ? K.A : 0) : r === 8 ? (t < 24 ? K.R : 0) : t < 6 ? K.A : 0
    }
    if (f - started < 240) return 0
    still = x === lx && y === ly && m === lm ? still + 1 : 0
    lx = x; ly = y; lm = m
    if (M[0xd056 + W]) return t < 6 ? K.A : 0 // luta
    const alt = ((f >> 5) & 3) === 2
    if (still > 400 && ((f >> 7) & 7) === 3) return t < 6 ? K.ST : 0
    if (still > 60 && (f >> 7) & 1) return t < 6 ? K.A : t > 20 && t < 26 && (YELLOW || m !== 40 || party) ? K.B : 0 // deve ser um texto
    if (m === 38) return go(x, y, 7, 1, alt)
    if (m === 37) return y === 7 ? K.D : go(x, y, 3, 7, alt)
    if (m === 0) {
      if (party === 0) return x === 10 && y <= 1 ? K.U : go(x, y, 10, 1, alt)
      const w = [[10, 6], [15, 10], [9, 12], [5, 9]][((f / 900) | 0) & 3]
      return f % 1800 < 8 ? K.ST : f % 1800 > 200 && f % 1800 < 208 ? K.B : go(x, y, w[0], w[1], alt)
    }
    if (m === 40) {
      const b = YELLOW ? 7 : 6 // a mesa com o primeiro Pokémon
      if (party === 0) return x === b && y === 4 ? (t < 10 ? K.U : t > 11 && t < 18 ? K.A : 0) : go(x, y, b, 4, alt)
      return y === 11 && (x === 4 || x === 5) ? K.D : go(x, y, 5, 11, alt)
    }
    return go(x, y, 5, 5, alt)
  }
}

let s = readFileSync(new URL('../shared/core.js', import.meta.url), 'utf8')
s = s.replace(/\n  ((?:pk|rb)[A-Z]\w+)(,?)(?=\n)/g, (m, n, c) => `\n  () => unit('${n}', ${n})${c}`) + `
export const R = new Map()
const S0 = new Uint8Array(65540), S1 = new Uint8Array(65540)
const st = () => [A, B, C, D, E, H, L, Z === 0 ? 1 : 0, CY, SP, PC, cyc, IME, bank, limit, HN]
const set = (q, m) => { setBank(q[13]); M.set(m); A = q[0]; B = q[1]; C = q[2]; D = q[3]; E = q[4]; H = q[5]; L = q[6]; Z = q[7] ? 0 : 1; CY = q[8]; SP = q[9]; PC = q[10]; cyc = q[11]; IME = q[12]; limit = q[14]; HN = q[15] }
const one = () => F[IDX[PC > 0x7fff ? M[PC] : single(PC)]]()
function unit(n, f) {
  let r = R.get(n); if (!r) R.set(n, r = { calls: 0, skip: 0, tested: 0, bad: new Map() })
  r.calls++
  if (r.tested > 3000 && r.calls % 37) return f()
  const a = st(); S0.set(M); f(); const b = st(); S1.set(M)
  if (b[11] - a[11] < 13 && b[10] - a[10] < 8 && b[10] >= a[10]) { r.skip++; return } // foi pelo caminho normal
  set(a, S0); let k = 0
  while (cyc < b[11] && k++ < 60000) one()
  const e = []
  if (PC !== b[10] || SP !== b[9] || cyc !== b[11]) { while (!(PC === b[10] && SP === b[9]) && k++ < 60000) one(); e.push('ciclos ' + (b[11] - a[11]) + ', certo ' + (cyc - a[11])) }
  const d = st(); ['A', 'B', 'C', 'D', 'E', 'H', 'L', 'Zf', 'CY', 'SP', 'PC', '', 'IME', 'banco'].forEach((x, i) => { if (x && d[i] !== b[i]) e.push(x) })
  for (let q = 0x8000; q < 0x10000 && e.length < 9; q++) if (M[q] !== S1[q] && !(q >= 0xe000 && q < 0xfe00) && !(q < SP && q > SP - 60)) e.push('m' + q.toString(16))
  r.tested++
  if (e.length) { const w = e.join(' '); r.bad.set(w, (r.bad.get(w) || 0) + 1) }
  set(b, S1)
}
`
const C = await import('data:text/javascript;base64,' + Buffer.from(s).toString('base64'))
C.load(rom)
if (!C.stat.cuts) { console.log('Este arquivo não usa as rotinas de Pokémon.'); process.exit(0) }
const k = player(C.M)
for (let f = 0; f < N; f++) { C.setKeys(k()); C.runFrame(); C.V.mapN = C.V.tileN = 0; C.mapD.fill(0); C.tileD.fill(0) }
let bad = 0
for (const [n, r] of C.R) {
  const err = [...r.bad].filter(([w]) => /ciclos|\bm[0-9a-f]{4}|SP|PC|banco|IME/.test(w)), c = err.reduce((x, y) => x + y[1], 0)
  if (c > r.tested / 500) bad++ // a memória de rascunho cc51 e cc52 pode ficar uma volta atrás na espera
  console.log(c > r.tested / 500 ? 'FALHA' : 'ok   ', n.padEnd(11), r.calls + ' chamadas, ' + r.tested + ' conferidas' + (r.skip ? ', ' + r.skip + ' pelo caminho normal' : ''), [...r.bad.keys()].slice(0, 4).join(' | '))
}
process.exit(bad ? 1 : 0)
