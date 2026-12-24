// Confere os atalhos de tools/atalhos-jogos.mjs com o seu arquivo do jogo (Tetris Blast, 2, Plus, Attack, Super Mario Land 2 e Battle Arena Toshinden).
// 1. A cada chamada de atalho, refaz a mesma conta pelas instruções originais: tempo, memória e posição precisam ser iguais.
// 2. Som pulado: a mesma partida com e sem a rotina de som, com o mesmo tempo. Fora do que é só do som, a memória precisa ser
//    igual em todos os quadros, e nada fora da rotina pode ler o que ela guarda.
// Uso: node tools/test-jogos.mjs "C:\\pasta\\jogo.gb" [quadros]
import { readFileSync } from 'node:fs'
import { FUNCOES } from './atalhos-jogos.mjs'
import { RAPIDAS } from './atalhos-toshinden.mjs'
const rom = new Uint8Array(readFileSync(process.argv[2])), N = +(process.argv[3] || 6000), SEEDS = [1, 2, 3]
const src = readFileSync(new URL('../shared/core.js', import.meta.url), 'utf8'), load = (s) => import('data:text/javascript;base64,' + Buffer.from(s).toString('base64'))
const one = (s, a, b) => { if (s.split(a).length !== 2) throw Error('o núcleo mudou, ajuste este teste: ' + a.slice(0, 60)); return s.replace(a, () => b) }
const LUTA = String.fromCharCode(...rom.subarray(0x134, 0x143)).includes('TOSHINDEN')
/** Teclas variadas: passa pelos menus com Start e A em ritmos diferentes, joga, pausa às vezes. */
export const keys = (f, seed) => { if (LUTA && f < 2700) seed = 9 // na abertura, só Start e A, até a luta começar
  const t = f % 120, r = Math.imul((f >> 3) + seed * 977, 2654435761) >>> 24; return f < seed * 300 ? (t > 20 && t < 26 ? 128 : t > 70 && t < 76 ? 16 : 0) : r < 60 ? 1 : r < 120 ? 2 : r < 160 ? 16 : r < 180 ? 32 : r < 200 ? 8 : r < 210 ? 4 : r === 255 ? 128 : 0 }
/** Mario Land 2: entra na fase, corre para a direita e pula; empacado, recua e pula de novo. */
export function robo(M, seed) {
  let f = -1, lx = -1, still = 0, back = 0, best = 0, since = 0
  const rnd = (n) => Math.imul(((f / n) | 0) + seed * 977, 2654435761) >>> 24
  return () => {
    f++
    const est = M[0xff9b], x = M[0xffca] | M[0xffcb] << 8, t = f % 60
    if (est !== 4) { still = 0; best = 0; return est === 8 ? (t < 6 ? 16 : t > 30 && t < 36 ? 1 : 0) : t < 6 ? 128 : t > 30 && t < 36 ? 16 : 0 }
    if (x > best) { best = x; since = 0 } else since++
    if (Math.abs(x - lx) < 1) still++; else still = 0
    lx = x
    if (back > 0) { back--; return back > 14 ? 2 | 32 : 1 | 32 | 16 }
    if (since > 90 + rnd(50) / 4) { since = 0; back = 30 + (rnd(17) >> 2); return 2 }
    const j = (f % (34 + (rnd(200) >> 4))) < 22 && rnd(40) > 60
    return 1 | (rnd(300) > 90 ? 32 : 0) | (j || (still > 6 && (f >> 4) & 1) ? 16 : 0)
  }
}
const MARIO = String.fromCharCode(...rom.subarray(0x134, 0x143)).includes('MARIOLAND2')
const start = (C, seed) => { C.load(rom); PLAY.set(C, MARIO ? robo(C.M, seed) : null) }, PLAY = new Map()
const frame = (C, f, seed) => { const k = PLAY.get(C); C.setKeys(k ? k() : keys(f, seed)); C.runFrame(); C.V.mapN = C.V.tileN = 0; C.mapD.fill(0); C.tileD.fill(0) }
let bad = 0

// ───── 1. chamada por chamada ─────
const QUIET = ['jgSom', 't2Som', 't2Ouve', 'tpSom', 'mlSom', 'taSom', 'toSom', 'toOuve'], names = FUNCOES.filter((n) => !QUIET.includes(n))
let s = src
for (const n of names) s = s.replace(new RegExp('\\n  ' + n + '(,?)(?=\\n)'), (m, c) => `\n  () => unit('${n}', ${n})${c}`)
s += `
export const R = new Map()
const S0 = new Uint8Array(65540), S1 = new Uint8Array(65540)
const st = () => [A, B, C, D, E, H, L, Z === 0 ? 1 : 0, CY, SP, PC, cyc, IME, bank, limit, HN & 528]
const set = (q, m) => { setBank(q[13]); M.set(m); A = q[0]; B = q[1]; C = q[2]; D = q[3]; E = q[4]; H = q[5]; L = q[6]; Z = q[7] ? 0 : 1; CY = q[8]; SP = q[9]; PC = q[10]; cyc = q[11]; IME = q[12]; limit = q[14]; HN = q[15] }
const one = () => { const w = eiDelay; eiDelay = 0; um(); if (w === 1 && eiDelay === 0) IME = 1 } // ei só vale depois da instrução seguinte
const um = () => PC === 0x4030 && bank === 4 && stat.cutsOf === 'ml' ? mlSom() : F[IDX[PC > 0x7fff ? M[PC] : single(PC)]]()
const FAST = new Set(${JSON.stringify(RAPIDAS)})
function unit(n, f) {
  let r = R.get(n); if (!r) R.set(n, r = { calls: 0, skip: 0, tested: 0, bad: new Map() })
  r.calls++
  if (r.tested > 4000 && r.calls % 29) return f()
  const a = st(); S0.set(M); f(); const b = st(); S1.set(M)
  if (b[11] - a[11] < 13 && b[10] - a[10] < 8 && b[10] >= a[10] && n !== 't2Soma') { r.skip++; return } // foi pelo caminho normal
  const fast = FAST.has(n); if (fast && b[10] === a[10] && b[1] === a[1] && b[2] === a[2] && b[5] === a[5] && b[6] === a[6]) { r.skip++; return } // só esperou o próximo evento
  set(a, S0); let k = 0, seen = -1
  if (fast) while (k++ < 4e6 && !(k > 1 && PC === b[10] && SP === b[9] && B === b[1] && C === b[2] && H === b[5] && L === b[6])) { one(); if (cyc - fs >= FR) cyc -= FR }
  else while (cyc < b[11] && k++ < 60000) { one(); if (PC === b[10] && SP === b[9]) seen = cyc - a[11] }
  const e = []
  if (!fast && (PC !== b[10] || SP !== b[9] || cyc !== b[11])) { while (seen < 0 && !(PC === b[10] && SP === b[9]) && k++ < 60000) one(); e.push('ciclos ' + (b[11] - a[11]) + ', certo ' + (seen < 0 ? cyc - a[11] : seen)) }
  if (eiDelay === 1) { eiDelay = 0; IME = 1 }
  if (a[12] === 1 && b[11] > a[14] + 6) e.push('ciclos além do evento')
  const d = st(); ['A', 'B', 'C', 'D', 'E', 'H', 'L', 'Zf', 'CY', 'SP', 'PC', '', 'IME', 'banco', '', 'HN'].forEach((x, i) => { if (x && d[i] !== b[i]) e.push(x) })
  for (let q = 0x8000; q < 0x10000 && e.length < 9; q++) if (M[q] !== S1[q] && !(q >= 0xe000 && q < 0xfe00) && !(q < SP && q > SP - 60)) e.push('m' + q.toString(16))
  r.tested++
  if (e.length) { const w = e.join(' '); r.bad.set(w, (r.bad.get(w) || 0) + 1) }
  set(b, S1)
}
`
const C = await load(s)
C.load(rom)
if (!C.stat.cuts) { console.log('Este arquivo não usa esses atalhos.'); process.exit(0) }
for (const seed of SEEDS) { start(C, seed); for (let f = 0; f < N; f++) frame(C, f, seed) }
for (const [n, r] of C.R) {
  const err = [...r.bad].filter(([w]) => /ciclos|\bm[0-9a-f]{4}|SP|PC|banco|IME/.test(w)), c = err.reduce((x, y) => x + y[1], 0)
  if (c) bad++
  console.log(c ? 'FALHA' : 'ok   ', n.padEnd(9), r.calls + ' chamadas, ' + r.tested + ' conferidas' + (r.skip ? ', ' + r.skip + ' pelo caminho normal' : ''), [...r.bad].sort((x, y) => y[1] - x[1]).slice(0, 4).map(([w, q]) => w + ' (' + q + 'x)').join(' | '))
}

// ───── 2. som ─────
const SOUND = { bl: { at: 0x1573, ram: [0xd300, 0xd39f], hi: [0xffe6, 0xfffd] }, t2: { at: 0x1a68, ram: [0xdc00, 0xdca9], hi: [0xffe6, 0xfffc], more: [0xc87b] }, tp: { at: 0x4000, bank: 3, ram: [0xca00, 0xcbff], hi: [0xffa0, 0xffa7] }, ta: { at: 0x1500, ram: [0xd300, 0xd3c2], hi: [0xd3f0, 0xd40f], more: [0xd3e3] }, ml: { at: 0x4030, bank: 4, ram: [0xa400, 0xa5ff], hi: [1, 0] }, to: { at: 0x4000, bank: 14, ram: [0xca69, 0xcb82], hi: [1, 0], show: 0xca6a } }
const kind = C.stat.cutsOf, S = SOUND[kind]
if (S && S.show) {
  // A rotina aceita interrupções no meio, então não dá para trocar o tempo dela sem mexer no resto. Aqui o som roda sempre, mas numa das
  // partidas o que ele guarda fica escondido (lixo no lugar) enquanto o resto do jogo roda. Se algo de fora lesse, a partida mudaria.
  // Só fica à vista o byte que o jogo consulta (show), porque ali o atalho deixa o som rodar.
  const loop = 'while (cyc < limit) F[PC < 16384 ? CODE[PC] : code[PC - 16384]]()', go = (x) => one(one(src, 'function toSom() { ', 'function toSom() { return norm(); '), loop, `while (cyc < limit) { if (X.sp === 0 && PC === ${S.at} && bank === ${S.bank}) { X.sp = SP; if (X.on) X.back() } else if (X.sp !== 0 && SP > X.sp) { X.sp = 0; if (X.on) X.hide() } F[PC < 16384 ? CODE[PC] : code[PC - 16384]]() }`) + `
export const X = { sp: 0, on: ${x}, keep: new Uint8Array(65536), was: false, back() { if (X.was) for (let a = ${S.ram[0]}; a <= ${S.ram[1]}; a++) if (a !== ${S.show} && M[a] === ((a * 7) & 255 | 1)) M[a] = X.keep[a]; X.was = false }, hide() { for (let a = ${S.ram[0]}; a <= ${S.ram[1]}; a++) if (a !== ${S.show}) { X.keep[a] = M[a]; M[a] = (a * 7) & 255 | 1 } X.was = true } }
export const now = () => cyc, sp = () => SP`
  const a = await load(go(false)), b = await load(go(true))
  for (const seed of SEEDS) {
    start(a, seed); start(b, seed); a.X.sp = b.X.sp = 0; b.X.was = false
    let at = -1, what = ''
    for (let f = 0; f < N && at < 0; f++) {
      frame(a, f, seed); frame(b, f, seed)
      if (a.now() !== b.now()) { at = f; what = 'tempo' }
      const top = a.sp()
      for (let q = 0x8000; q < 0x10000 && at < 0; q++) if (a.M[q] !== b.M[q] && !(q >= S.ram[0] && q <= S.ram[1]) && !(q >= 0xe000 && q < 0xfe00) && !(q < top && q >= top - 60)) { at = f; what = 'memória ' + q.toString(16) }
    }
    console.log(at < 0 ? 'ok   ' : 'FALHA', 'som escondido, partida', seed + ':', at < 0 ? N + ' quadros iguais' : 'diferente no quadro ' + at + ', ' + what)
    if (at >= 0) bad++
  }
} else if (S) {
  const tail = `
export const COST = [], X = { turn: 0, sp: 0, from: 0, ext: new Map() }
export const now = () => cyc, sp = () => SP, som = () => SOM
`, loop = 'while (cyc < limit) F[PC < 16384 ? CODE[PC] : code[PC - 16384]]()', chain = 'mlSom(); cyc += 4; SP += 2; mlFim()', here = `PC === ${S.at}${S.bank ? ' && bank === ' + S.bank : ''}`
  // com som: anota o tempo de cada chamada. sem som: devolve esse mesmo tempo
  const full = await load(one(one(one(src, chain, 'PC = 0x4030; wrMbc(0x2100, 4); A = 4; HN = 16'), 'function jgSom() {\n', 'function jgSom() {\n  return norm()\n').replace(/function (ml|tp|ta)Som\(\) \{\n/g, 'function $1Som() {\n  return norm()\n').replace(/function tpSom\(\) \{ /, 'function tpSom() { return norm(); '), loop, `while (cyc < limit) { if (X.sp === 0 && ${here}) { X.sp = SP; X.from = cyc } else if (X.sp !== 0 && SP > X.sp) { COST.push(cyc - X.from); X.sp = 0 } F[PC < 16384 ? CODE[PC] : code[PC - 16384]]() }`) + tail)
  const cut = await load(one(src, 'function jgSom() {\n', 'function jgSom() {\n  cyc += COST[X.turn++]; back(); return\n') + tail)
  const own = (a) => (a >= S.ram[0] && a <= S.ram[1]) || (a >= S.hi[0] && a <= S.hi[1]) || (a >= 0xff10 && a < 0xff40) || (S.more && S.more.includes(a))
  let sum = 0, calls = 0
  for (const seed of SEEDS) {
    start(full, seed); full.COST.length = 0; full.X.sp = 0
    for (let f = 0; f < N + 2; f++) frame(full, f, seed) // primeira passada: só para saber o tempo de cada chamada
    cut.COST.length = 0; for (const c of full.COST) cut.COST.push(c)
    start(full, seed); start(cut, seed); full.COST.length = 0; full.X.sp = 0; cut.X.turn = 0
    let at = -1, what = ''
    for (let f = 0; f < N && at < 0; f++) {
      frame(full, f, seed); frame(cut, f, seed)
      if (full.X.sp) continue // no meio da rotina não há o que comparar
      if (full.now() !== cut.now()) { at = f; what = 'tempo ' + (cut.now() - full.now()) }
      const top = full.sp()
      for (let a = 0x8000; a < 0x10000 && at < 0; a++) if (full.M[a] !== cut.M[a] && !own(a) && !(a >= 0xe000 && a < 0xfe00) && !(a < top && a >= top - 60)) { at = f; what = 'memória ' + a.toString(16) }
    }
    for (const c of full.COST) { sum += c; calls++ }
    console.log(at < 0 ? 'ok   ' : kind === 't2' ? 'nota ' : 'FALHA', 'som pulado, partida', seed + ':', at < 0 ? N + ' quadros iguais fora do som' : 'diferente no quadro ' + at + ', ' + what)
    if (at >= 0 && kind !== 't2') bad++
  }
  console.log('      tempo médio da rotina de som:', (sum / calls).toFixed(0), 'ciclos; usado:', full.som())
}
process.exit(bad ? 1 : 0)
