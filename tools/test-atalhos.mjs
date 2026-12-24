// Confere os atalhos (tools/atalhos.mjs) com um jogo de verdade: roda o mesmo jogo, com as mesmas
// teclas, com e sem atalhos, e compara a memória e o relógio interno em todos os quadros.
// Uso: node tools/test-atalhos.mjs "C:\\pasta\\jogo.gb" [quadros]
import { readFileSync } from 'node:fs'
const src = readFileSync(new URL('../shared/core.js', import.meta.url), 'utf8')
const core = (f) => import('data:text/javascript;base64,' + Buffer.from(f(src) + '\nexport const now = () => cyc\nexport const sp = () => SP\nexport const inside = () => INS !== 0\nexport const COST = [], BEAT = []\nlet INS = 0, INC = 0\nlet turn = 0\nexport const rewind = (l, b) => { COST.length = BEAT.length = 0; for (const c of l) COST.push(c); for (const c of b) BEAT.push(c); turn = 0; INS = 0 }\n').toString('base64'))
const rom = new Uint8Array(readFileSync(process.argv[2])), N = +(process.argv[3] || 6000)
const loop = 'while (cyc < limit) F[CODE[PC]]()'
if (!src.includes(loop) || !/cyc \+= t > 826/.test(src)) throw Error('o núcleo mudou, ajuste este teste')
// original: sem atalhos, anotando quanto tempo a rotina de som levou em cada quadro
const ref = await core((s) => s.replace('stat.cuts = 0\n', 'stat.cuts = 0; return\n').replace(loop, 'while (cyc < limit) { if (PC === 0x7ff0 && INS === 0) { INS = SP; INC = cyc } else if (INS !== 0 && SP > INS) { COST.push(cyc - INC); BEAT.push(M[0xdf88]); INS = 0 } F[CODE[PC]]() }'))
const only = await core((s) => s.replace(/const SILENT = .*/, 'const SILENT = []'))
const both = await core((s) => s.replace(/cyc \+= t > 826.*/, 'cyc += COST[turn] || 0; M[0xdf88] = BEAT[turn++]'))
const own = await core((s) => s) // como vai no app, com o tempo médio
/** Teclas variadas: entra na partida, joga, pausa às vezes e recomeça quando perde. */
const keys = (f, seed) => { if (f < 600) { const t = f % 120; return t > 20 && t < 26 ? 128 : t > 70 && t < 76 ? 16 : 0 } const r = (Math.imul((f >> 3) + seed * 977, 2654435761) >>> 24); return r < 60 ? 1 : r < 120 ? 2 : r < 150 ? 16 : r < 170 ? 32 : r < 215 ? 8 : r === 255 ? 128 : 0 }
const sound = (a) => (a >= 0xdf00 && a < 0xe000) || (a >= 0xff10 && a < 0xff40)
function run(C, seed) {
  C.load(rom); const out = []
  for (let f = 0; f < N; f++) {
    C.setKeys(keys(f, seed)); C.runFrame(); C.V.mapN = C.V.tileN = 0; C.mapD.fill(0); C.tileD.fill(0)
    let h = C.now() | 0, q = 0
    const top = C.sp() // logo abaixo da pilha fica lixo de chamadas antigas, que ninguém lê
    for (let a = 0x8000; a < 0x10000; a++) { if ((a >= 0xe000 && a < 0xfe00) || (a < top && a >= top - 48)) continue; if (sound(a)) q = (Math.imul(q, 31) + C.M[a]) | 0; else h = (Math.imul(h, 31) + C.M[a]) | 0 }
    out.push([h, q, C.inside()])
  }
  return out
}
let bad = 0
for (const seed of [1, 2, 3]) {
  ref.rewind([], [])
  const a = run(ref, seed)
  if (!own.stat.cuts) { own.load(rom); if (!own.stat.cuts) { console.log('Este jogo não usa atalhos.'); process.exit(0) } }
  const b = run(only, seed), i = b.findIndex((x, f) => x[0] !== a[f][0] || x[1] !== a[f][1])
  console.log(i < 0 ? 'ok   ' : 'FALHA', 'peças, partida', seed + ':', i < 0 ? N + ' quadros idênticos' : 'diferente no quadro ' + i); if (i >= 0) bad++
  both.rewind(ref.COST, ref.BEAT)
  const c = run(both, seed), j = c.findIndex((x, f) => x[0] !== a[f][0] && !a[f][2]) // no meio da rotina de som não há o que comparar
  console.log(j < 0 ? 'ok   ' : 'FALHA', 'sem som, partida', seed + ':', j < 0 ? N + ' quadros idênticos fora do som' : 'diferente no quadro ' + j); if (j >= 0) bad++
}
process.exit(bad ? 1 : 0)
