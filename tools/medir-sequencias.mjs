// Descobre quais instruções e sequências valem uma função própria.
// Uso: node tools/gen-core.mjs --completo
//      node tools/medir-sequencias.mjs <pasta com .gb> <sequências> <instruções> [nome a ignorar]...
//      node tools/gen-core.mjs
// Só entram jogos escritos em assembly, como os clássicos. Os feitos em C (GBDK) se denunciam
// pelo uso constante de ld hl,sp+n (F8) e têm outro perfil.
// Roda cada jogo duas vezes por ~34 s, conta quantas vezes cada endereço executou e junta, uma a uma,
// a dupla de funções vizinhas que mais economiza chamadas (a ideia do BPE, usado em texto).
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [dir, howMany, howOwn, ...skip] = process.argv.slice(2)
const src = readFileSync(new URL('../shared/core.js', import.meta.url), 'utf8')
if (!/CODE = new Uint16Array/.test(src)) throw Error('gere o núcleo antes com: node tools/gen-core.mjs --completo')
const traced = src.replace('while (cyc < limit) F[CODE[PC]]()', 'while (cyc < limit) { if (TR !== null) TR(PC); F[CODE[PC]]() }').replace('while (cyc < limit) F[PC < 16384 ? CODE[PC] : code[PC - 16384]]()', 'while (cyc < limit) { if (TR !== null) TR(PC); F[PC < 16384 ? CODE[PC] : code[PC - 16384]]() }') + '\nlet TR = null\nexport function setTrace(f) { TR = f }\nexport { single }\nexport const len = () => size\n'
const N = await import('data:text/javascript;base64,' + Buffer.from(traced).toString('base64'))
const VAR = ['e0h', 'f0h', 'eaw', 'faw', '18j', '20j', '28j', '30j', '38j']
const nome = (i) => VAR[i - 512] || (i > 255 ? 'cb' : '') + (i & 255).toString(16).padStart(2, '0')
const regular = (n) => /^cb/.test(n) || (/^[4-9ab]/.test(n) && n !== '76') || /^[0-3][4-6c-e]$/.test(n) || /^[c-f][7f]$/.test(n)
const END = new Set('08 10 18 18j 20 28 30 38 20j 28j 30j 38j c0 c8 d0 d8 c2 ca d2 da c4 cc d4 dc 76 c7 cf d7 df e7 ef f7 ff c3 c9 d9 cd e9 ea f3 fb d3 db dd e3 e4 eb ec ed f4 fc fd'.split(' '))

const files = []
const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) e.isDirectory() ? walk(join(d, e.name)) : /\.gbc?$/i.test(e.name) && files.push(join(d, e.name)) }
walk(dir)
// Aperta Start e A para entrar na partida e depois joga. Com 'starts' diferentes, alguns jogos
// ficam na pausa ou na demonstração, então cada um roda das duas formas.
export const script = (f, starts) => { const t = f % 120; return f < starts * 120 ? (t > 20 && t < 26 ? 128 : t > 70 && t < 76 ? 16 : 0) : (((f >> 4) & 15) < 11 ? 1 : 2) | (f % 50 < 8 ? 16 : 0) }

const tok = [] // por instrução: nome, peso, próxima (ou -1)
let used = 0, emC = 0
for (const file of files) {
  if (skip.some((s) => file.toLowerCase().includes(s.toLowerCase()))) continue
  const rom = new Uint8Array(readFileSync(file))
  if (rom.length < 0x8000 || rom[0x143] === 0xc0) continue
  const cnt = new Map()
  let on = false, total = 0, frames = 0
  try {
    N.setTrace((pc) => { if (on && pc < 0x8000) { cnt.set(pc, (cnt.get(pc) || 0) + 1); total++ } })
    for (const starts of [4, 5]) {
      N.load(rom)
      const t0 = Date.now()
      for (let f = 0; f < 2040; f++) { on = f >= starts * 120; if (on) frames++; N.setKeys(script(f, starts)); N.runFrame(); N.V.mapN = N.V.tileN = 0; N.mapD.fill(0); N.tileD.fill(0); if (Date.now() - t0 > 6000) break }
    }
  } catch (e) { continue }
  if (total < 50000) continue
  let f8 = 0; for (const [p, c] of cnt) if (N.M[p] === 0xf8) f8 += c
  if (f8 / total > 0.01) { emC++; continue }
  used++
  const base = tok.length, at = new Map()
  const pcs = [...cnt.keys()].filter((p) => cnt.get(p) > total * 1e-5).sort((a, b) => a - b) // o resto não pesa e deixa a busca lenta
  pcs.forEach((p, i) => at.set(p, base + i))
  // Jogo leve pesa mais: é o que tem chance de chegar à velocidade normal no relógio
  const w = frames / total
  for (const p of pcs) { const n = nome(N.single(p)); tok.push({ n, c: cnt.get(p) * w * Math.min(1, 1500 * w), next: END.has(n) ? -1 : at.get(p + N.len()) ?? -1, entry: 0 }) }
}
for (const t of tok) t.entry = t.c
for (const t of tok) if (t.next >= 0) tok[t.next].entry = Math.max(0, tok[t.next].entry - t.c)
console.log(used, 'jogos em assembly,', emC, 'em C ignorados,', tok.length, 'endereços')

const tree = {}
const add = (list) => { let n = tree; for (const k of list) n = n[k] || (n[k] = {}); n.$ = list }
const seqs = []
const flow = new Float64Array(tok.length)
let first = 0, own = []
for (let round = 0; round <= +howMany; round++) {
  const pair = new Map(), alone = new Map()
  let disp = 0
  for (let i = 0; i < tok.length; i++) flow[i] = tok[i].entry
  const match = (i) => { let n = tree[tok[i].n], best = 1, bn = null, k = 1, j = tok[i].next; while (n && j >= 0) { n = n[tok[j].n]; k++; if (n && n.$) { best = k; bn = n.$ } j = tok[j].next } return [best, bn] }
  for (let i = 0; i < tok.length; i++) {
    const w = flow[i]
    if (w <= 0) continue
    disp += w
    const [k, l] = match(i)
    if (k === 1 && regular(tok[i].n)) alone.set(tok[i].n, (alone.get(tok[i].n) || 0) + w)
    let j = i
    for (let q = 0; q < k && j >= 0; q++) j = tok[j].next
    if (j < 0) continue
    flow[j] += w
    const [k2, l2] = match(j)
    if (k + k2 > 6) continue
    const key = (l ? l.join(' ') : tok[i].n) + ' ' + (l2 ? l2.join(' ') : tok[j].n)
    pair.set(key, (pair.get(key) || 0) + w)
  }
  if (!round) first = disp
  if (round % 40 === 0) console.log(round, 'sequências:', (disp / first).toFixed(3), 'das chamadas')
  if (round === +howMany) {
    own = [...alone].sort((a, b) => b[1] - a[1])
    const all = own.reduce((a, x) => a + x[1], 0), cut = own.slice(+howOwn).reduce((a, x) => a + x[1], 0)
    console.log('instruções raras:', ((100 * cut) / disp).toFixed(2) + '% das chamadas', all > 0 ? '' : '')
    own = own.slice(0, +howOwn).map((x) => x[0])
    break
  }
  let bk = null, bv = 0
  for (const [k, v] of pair) if (v > bv) { bv = v; bk = k }
  if (!bk) break
  seqs.push(bk); add(bk.split(' '))
}
writeFileSync(new URL('./sequencias.json', import.meta.url), JSON.stringify({ sozinhas: own, sequencias: seqs }, null, 1))
