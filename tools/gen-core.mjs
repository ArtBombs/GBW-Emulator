// Gera shared/core.js: núcleo Game Boy (DMG) sem som para rodar DENTRO do relógio.
//
// O QuickJS não tem JIT e o Zepp OS proíbe eval, então não dá para compilar o jogo na hora.
// O que dá para fazer é deixar pronto, aqui no PC:
//   1. uma função por instrução (chamar pela tabela sai mais barato que um switch gigante);
//   2. variantes para o caso comum (ler da RAM alta, pular para a frente...);
//   3. funções que fazem de 2 a 6 instruções de uma vez, para as sequências mais comuns.
// O relógio analisa cada endereço uma vez, escolhe a função mais longa que serve e guarda.
//
// Instruções raras dividem uma função só, slow(), para o pacote não crescer à toa.
//
// A escolha fica em tools/sequencias.json e vem de tools/medir-sequencias.mjs.
// --completo gera uma função por instrução, sem sequências: é o que aquele script mede.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { CODIGO, FUNCOES } from './atalhos.mjs'

const R = ['B', 'C', 'D', 'E', 'H', 'L', '', 'A']
const HL = '(H << 8) | L'
const P16 = [['B', 'C'], ['D', 'E'], ['H', 'L']]
// Leitura e escrita com o caminho curto (RAM comum) sem chamar função
const RD = '(a < 57344 ? M[a] : rd(a))'
const WR = (v) => `if (a > 49151 && a < 57344) M[a] = ${v}; else wr(a, ${v})`
const COND = ['Z !== 0', 'Z === 0', 'CY === 0', 'CY !== 0'] // NZ Z NC C
const CR = ['Z', 'Z', 'C', 'C']

// Marcas usadas no código das instruções:
//   %1 %2 %W   byte imediato 1, 2 e os dois juntos      %N  endereço da próxima instrução
//   [Z:...] [C:...] [H:...]  gravação de flag, descartada se outra instrução da sequência
//                            a sobrescreve antes de alguém ler
// Flags: Z guarda o último resultado (zero = ligada). CY é 0/1. HN junta H (bit 4) e N (bit 9)
// sem calcular: só `push af` e `daa` olham para eles.
const S = {} // nome -> { len, cyc, code, r: flags lidas, end: encerra sequência, jump: cuida do PC }
const def = (name, len, cyc, code, o) => { S[name] = Object.assign({ len, cyc, code, r: '', end: false, jump: false }, o) }
const hex = (n) => n.toString(16).padStart(2, '0')
const op = (n, len, cyc, code, o) => def(hex(n), len, cyc, code, o)
const cb = (n, cyc, code, o) => def('cb' + hex(n), 2, cyc, code, o)

const alu = [
  (v) => `var v = ${v}, r = A + v; [H:HN = A ^ v ^ r;] [C:CY = r >> 8;] A = [Z:Z =] r & 255`,
  (v) => `var v = ${v}, r = A + v + CY; [H:HN = A ^ v ^ r;] [C:CY = r >> 8;] A = [Z:Z =] r & 255`,
  (v) => `var v = ${v}, r = A - v; [H:HN = A ^ v ^ r | 512;] [C:CY = r >>> 31;] A = [Z:Z =] r & 255`,
  (v) => `var v = ${v}, r = A - v - CY; [H:HN = A ^ v ^ r | 512;] [C:CY = r >>> 31;] A = [Z:Z =] r & 255`,
  (v) => `A = [Z:Z =] A & ${v}; [H:HN = 16;] [C:CY = 0;]`,
  (v) => `A = [Z:Z =] A ^ ${v}; [H:HN = 0;] [C:CY = 0;]`,
  (v) => `A = [Z:Z =] A | ${v}; [H:HN = 0;] [C:CY = 0;]`,
  (v) => `var v = ${v}, r = A - v; [H:HN = A ^ v ^ r | 512;] [C:CY = r >>> 31;] [Z:Z = r & 255;]`,
]
const aluR = ['', 'C', '', 'C', '', '', '', '']
const aluA = ['', '', '', '', '[Z:Z = A;] [H:HN = 16;] [C:CY = 0;]', 'A = [Z:Z =] 0; [H:HN = 0;] [C:CY = 0;]', '[Z:Z = A;] [H:HN = 0;] [C:CY = 0;]', '[Z:Z = 0;] [H:HN = 512;] [C:CY = 0;]']
const push = (hi, lo) => `if (SP > 49153) { SP -= 2; M[SP + 1] = ${hi}; M[SP] = ${lo} } else pushSlow(${hi}, ${lo})`
const pop16 = 'var p = M[SP] | (M[SP + 1] << 8); SP = (SP + 2) & 65535'
const inc16 = (h, l) => `if (${l} === 255) { ${l} = 0; ${h} = (${h} + 1) & 255 } else ${l}++`
const dec16 = (h, l) => `if (${l} === 0) { ${l} = 255; ${h} = (${h} - 1) & 255 } else ${l}--`

op(0x00, 1, 1, '')
P16.forEach(([h, l], p) => {
  op(0x01 | (p << 4), 3, 3, `${l} = %1; ${h} = %2`)
  op(0x03 | (p << 4), 1, 2, inc16(h, l))
  op(0x0b | (p << 4), 1, 2, dec16(h, l))
  op(0x09 | (p << 4), 1, 2, `var h = ${HL}, v = (${h} << 8) | ${l}, r = h + v; [H:HN = ((h ^ v ^ r) >> 8) & 16;] [C:CY = r >> 16;] H = (r >> 8) & 255; L = r & 255`)
  op(0xc1 | (p << 4), 1, 3, `${l} = M[SP]; ${h} = M[SP + 1]; SP = (SP + 2) & 65535`)
  op(0xc5 | (p << 4), 1, 4, push(h, l))
})
// Alguns jogos põem a pilha sobre os registradores de tela e trocam vários de uma vez com PUSH, que é o jeito mais rápido (Mortal
// Kombat 3 separa assim o placar da luta). push grava direto na memória, então nesse trecho quem roda é oddStep()
const ODD = 'if (SP > 65023 && SP < 65410) { odd = 1; limit = 0 }'
op(0x31, 3, 3, `SP = %W; ${ODD}`)
op(0x33, 1, 2, 'SP = (SP + 1) & 65535')
op(0x3b, 1, 2, 'SP = (SP - 1) & 65535')
op(0x39, 1, 2, `var h = ${HL}, v = SP, r = h + v; [H:HN = ((h ^ v ^ r) >> 8) & 16;] [C:CY = r >> 16;] H = (r >> 8) & 255; L = r & 255`)
op(0x02, 1, 2, `var a = (B << 8) | C; ${WR('A')}`)
op(0x12, 1, 2, `var a = (D << 8) | E; ${WR('A')}`)
op(0x22, 1, 2, `var a = ${HL}; ${WR('A')}; ${inc16('H', 'L')}`)
op(0x32, 1, 2, `var a = ${HL}; ${WR('A')}; ${dec16('H', 'L')}`)
op(0x0a, 1, 2, `var a = (B << 8) | C; A = ${RD}`)
op(0x1a, 1, 2, `var a = (D << 8) | E; A = ${RD}`)
op(0x2a, 1, 2, `var a = ${HL}; A = ${RD}; ${inc16('H', 'L')}`)
op(0x3a, 1, 2, `var a = ${HL}; A = ${RD}; ${dec16('H', 'L')}`)
for (let i = 0; i < 8; i++) {
  if (i === 6) {
    op(0x34, 1, 3, `var a = ${HL}, o = ${RD}, r = (o + 1) & 255; [H:HN = o ^ r;] [Z:Z = r;] ${WR('r')}`)
    op(0x35, 1, 3, `var a = ${HL}, o = ${RD}, r = (o - 1) & 255; [H:HN = o ^ r | 512;] [Z:Z = r;] ${WR('r')}`)
    op(0x36, 2, 3, `var a = ${HL}; ${WR('%1')}`)
    continue
  }
  op(0x04 | (i << 3), 1, 1, `[H:HN = ${R[i]} ^ (${R[i]} + 1);] ${R[i]} = [Z:Z =] (${R[i]} + 1) & 255`)
  op(0x05 | (i << 3), 1, 1, `[H:HN = ${R[i]} ^ (${R[i]} - 1) | 512;] ${R[i]} = [Z:Z =] (${R[i]} - 1) & 255`)
  op(0x06 | (i << 3), 2, 2, `${R[i]} = %1`)
}
op(0x07, 1, 1, 'CY = A >> 7; A = ((A << 1) & 255) | CY; [Z:Z = 1;] [H:HN = 0;]')
op(0x0f, 1, 1, 'CY = A & 1; A = (A >> 1) | (CY << 7); [Z:Z = 1;] [H:HN = 0;]')
op(0x17, 1, 1, 'var c = A >> 7; A = ((A << 1) & 255) | CY; CY = c; [Z:Z = 1;] [H:HN = 0;]', { r: 'C' })
op(0x1f, 1, 1, 'var c = A & 1; A = (A >> 1) | (CY << 7); CY = c; [Z:Z = 1;] [H:HN = 0;]', { r: 'C' })
op(0x08, 3, 5, 'var a = %W; wr(a, SP & 255); wr((a + 1) & 65535, SP >> 8)', { end: true })
op(0x10, 2, 1, '', { end: true })
// Saltos curtos: a versão "j" é a comum; a outra confere se é um laço de espera ou de cópia
const REL = '(%1 << 24) >> 24'
def('18j', 2, 3, `PC = %N + (${REL})`, { end: true, jump: true })
op(0x18, 2, 3, `var d = ${REL}, s = %N; PC = s + d; if (d < 0) loop(PC, s)`, { end: true, jump: true })
for (let c = 0; c < 4; c++) {
  def(hex(0x20 | (c << 3)) + 'j', 2, 2, `if (${COND[c]}) { PC = %N + (${REL}); cyc++ } else PC = %N`, { end: true, jump: true, r: CR[c] })
  op(0x20 | (c << 3), 2, 2, `if (${COND[c]}) { var d = ${REL}, s = %N; PC = s + d; cyc++; if (d < 0) loop(PC, s) } else PC = %N`, { end: true, jump: true, r: CR[c] })
  op(0xc0 | (c << 3), 1, 2, `if (${COND[c]}) { ${pop16}; PC = p; cyc += 3 } else PC = %N`, { end: true, jump: true, r: CR[c] })
  op(0xc2 | (c << 3), 3, 3, `if (${COND[c]}) { PC = %W; cyc++ } else PC = %N`, { end: true, jump: true, r: CR[c] })
  def(hex(0xc2 | (c << 3)) + 'l', 3, 3, `if (${COND[c]}) { var s = %N; PC = %W; cyc++; loop(PC, s) } else PC = %N`, { end: true, jump: true, r: CR[c] })
  op(0xc4 | (c << 3), 3, 3, `if (${COND[c]}) { var a = %W, s = %N; ${push('s >> 8', 's & 255')}; PC = a; cyc += 3 } else PC = %N`, { end: true, jump: true, r: CR[c] })
}
op(0x27, 1, 1, `var a = A
  if ((HN & 512) === 0) { if (CY === 1 || a > 0x99) { a += 0x60; CY = 1 } if (HN & 16 || (A & 15) > 9) a += 6; HN = 0 }
  else { if (CY === 1) a -= 0x60; if (HN & 16) a -= 6; HN = 512 }
  A = [Z:Z =] a & 255`, { r: 'CH' })
op(0x2f, 1, 1, 'A = A ^ 255; [H:HN = 528;]')
op(0x37, 1, 1, 'CY = 1; [H:HN = 0;]')
op(0x3f, 1, 1, 'CY = CY ^ 1; [H:HN = 0;]', { r: 'C' })
for (let d = 0; d < 8; d++)
  for (let s = 0; s < 8; s++) {
    const o = 0x40 | (d << 3) | s
    if (o === 0x76) continue
    if (s === 6) op(o, 1, 2, `var a = ${HL}; ${R[d]} = ${RD}`)
    else if (d === 6) op(o, 1, 2, `var a = ${HL}; ${WR(R[s])}`)
    else op(o, 1, 1, d === s ? '' : `${R[d]} = ${R[s]}`)
  }
op(0x76, 1, 1, 'halted = 1; limit = 0', { end: true })
for (let k = 0; k < 8; k++) {
  for (let s = 0; s < 8; s++)
    op(0x80 | (k << 3) | s, 1, s === 6 ? 2 : 1, s === 6 ? `var a = ${HL}; ${alu[k](RD)}` : s === 7 && aluA[k] ? aluA[k] : alu[k](R[s]), { r: aluR[k] })
  op(0xc6 | (k << 3), 2, 2, alu[k]('%1'), { r: aluR[k] })
  op(0xc7 | (k << 3), 1, 4, `var s = %N; ${push('s >> 8', 's & 255')}; PC = ${k * 8}`, { end: true, jump: true })
}
op(0xf1, 1, 3, 'var f = M[SP]; A = M[SP + 1]; SP = (SP + 2) & 65535; [Z:Z = (f & 128) ^ 128;] [H:HN = ((f & 32) >> 1) | ((f & 64) << 3);] [C:CY = (f >> 4) & 1;]')
op(0xf5, 1, 4, `var f = (Z === 0 ? 128 : 0) | ((HN & 16) << 1) | ((HN & 512) >> 3) | (CY << 4); ${push('A', 'f')}`, { r: 'ZCH' })
op(0xc3, 3, 4, 'PC = %W', { end: true, jump: true })
def('c3l', 3, 4, 'var s = %N; PC = %W; loop(PC, s)', { end: true, jump: true })
op(0xc9, 1, 4, `${pop16}; PC = p`, { end: true, jump: true })
op(0xd9, 1, 4, `${pop16}; PC = p; IME = 1; limit = 0`, { end: true, jump: true })
op(0xcd, 3, 6, `var a = %W, s = %N; ${push('s >> 8', 's & 255')}; PC = a`, { end: true, jump: true })
op(0xe9, 1, 1, `PC = ${HL}`, { end: true, jump: true })
// Registradores: o vídeo e o timer dependem do instante exato (%C = ciclos já corridos aqui)
op(0xe0, 2, 3, 'var a = 65280 | %1; if (a > 65407 && a !== 65535) M[a] = A; else { cyc += %C + 2; wr(a, A); cyc -= %C + 2 }')
op(0xf0, 2, 3, 'var a = 65280 | %1; if (a > 65407) A = M[a]; else { cyc += %C + 2; A = rd(a); cyc -= %C + 2 }')
op(0xe2, 1, 2, 'cyc += %C + 1; wr(65280 | C, A); cyc -= %C + 1')
op(0xf2, 1, 2, 'cyc += %C + 1; A = rd(65280 | C); cyc -= %C + 1')
op(0xea, 3, 4, 'cyc += %C + 3; wr(%W, A); cyc -= %C + 3', { end: true })
op(0xfa, 3, 4, 'cyc += %C + 3; A = rd(%W); cyc -= %C + 3')
def('e0h', 2, 3, 'M[65280 | %1] = A') // RAM alta
def('f0h', 2, 3, 'A = M[65280 | %1]')
def('eaw', 3, 4, 'M[%W] = A') // RAM comum
def('faw', 3, 4, 'A = M[%W]')
const spd = 'var v = %1, d = (v << 24) >> 24; [H:HN = ((SP & 15) + (v & 15)) & 16;] [C:CY = ((SP & 255) + v) >> 8;]'
op(0xe8, 2, 4, `${spd} SP = (SP + d) & 65535; ${ODD}; [Z:Z = 1;]`)
op(0xf8, 2, 3, `${spd} var r = (SP + d) & 65535; H = r >> 8; L = r & 255; [Z:Z = 1;]`)
op(0xf9, 1, 2, `SP = ${HL}; ${ODD}`)
op(0xf3, 1, 1, 'IME = 0; eiDelay = 0', { end: true })
op(0xfb, 1, 1, 'if (IME === 0) { eiDelay = 1; limit = 0 }', { end: true })
op(0xcb, 2, 0, 'F[IDX[256 + M[PC + 1]]]()', { end: true, jump: true })
for (const n of [0xd3, 0xdb, 0xdd, 0xe3, 0xe4, 0xeb, 0xec, 0xed, 0xf4, 0xfc, 0xfd]) op(n, 1, 1, 'PC--', { end: true }) // trava, como no aparelho

const rot = [
  ['CY = v >> 7; var r = ((v << 1) & 255) | CY', ''],
  ['CY = v & 1; var r = (v >> 1) | (CY << 7)', ''],
  ['var r = ((v << 1) & 255) | CY; CY = v >> 7', 'C'],
  ['var r = (v >> 1) | (CY << 7); CY = v & 1', 'C'],
  ['[C:CY = v >> 7;] var r = (v << 1) & 255', ''],
  ['[C:CY = v & 1;] var r = (v >> 1) | (v & 128)', ''],
  ['[C:CY = 0;] var r = (v >> 4) | ((v & 15) << 4)', ''],
  ['[C:CY = v & 1;] var r = v >> 1', ''],
]
for (let o = 0; o < 256; o++) {
  const s = o & 7, y = (o >> 3) & 7, m = s === 6, x = o >> 6
  const addr = m ? `var a = ${HL}; ` : '', g = m ? RD : R[s], put = (v) => (m ? WR(v) : `${R[s]} = ${v}`)
  if (x === 0) cb(o, m ? 4 : 2, `${addr}var v = ${g}; ${rot[y][0]}; [Z:Z = r;] [H:HN = 0;] ${put('r')}`, { r: rot[y][1] })
  if (x === 1) cb(o, m ? 3 : 2, `${addr}[Z:Z = ${g} & ${1 << y};] [H:HN = 16;]`)
  if (x === 2) cb(o, m ? 4 : 2, m ? `${addr}var r = ${g} & ${255 ^ (1 << y)}; ${put('r')}` : `${R[s]} = ${R[s]} & ${255 ^ (1 << y)}`)
  if (x === 3) cb(o, m ? 4 : 2, m ? `${addr}var r = ${g} | ${1 << y}; ${put('r')}` : `${R[s]} = ${R[s]} | ${1 << y}`)
}

/** Resolve as marcas [Z:...], respeitando colchetes dentro delas. */
function marks(code, keep) {
  let out = ''
  for (let i = 0; i < code.length; i++) {
    if (code[i] !== '[' || code[i + 2] !== ':' || !'ZCH'.includes(code[i + 1])) { out += code[i]; continue }
    let j = i + 3, depth = 1
    while (depth) { if (code[j] === '[') depth++; else if (code[j] === ']') depth--; j++ }
    if (keep.includes(code[i + 1])) out += code.slice(i + 3, j - 1)
    i = j - 1
  }
  return out
}
/** Junta instruções em uma função: um só ajuste de PC e de ciclos, sem flags que ninguém lê. */
function build(names) {
  const list = names.map((n) => { if (!S[n]) throw Error('instrução ' + n); return S[n] })
  const keep = new Array(list.length)
  let live = 'ZCH'
  for (let i = list.length - 1; i >= 0; i--) {
    keep[i] = live
    for (const f of 'ZCH') if (list[i].code.includes(`[${f}:`)) live = live.replace(f, '')
    if (/^CY = /.test(list[i].code)) live = live.replace('C', '')
    for (const f of list[i].r) if (!live.includes(f)) live += f
  }
  let at = 0, cyc = 0
  const out = []
  list.forEach((s, i) => {
    let c = marks(s.code, keep[i])
    const here = (k) => (at + k === 0 ? 'PC' : `PC + ${at + k}`)
    c = c.replace(/%W/g, `(M[${here(1)}] | (M[${here(2)}] << 8))`).replace(/%1/g, `M[${here(1)}]`).replace(/%2/g, `M[${here(2)}]`).replace(/%N/g, `${here(s.len)}`)
    c = c.replace(/%C/g, cyc).replace(/ +/g, ' ').replace(/;( ;)+/g, ';').trim().replace(/;$/, '')
    if (c) out.push(c)
    at += s.len; cyc += s.cyc
  })
  const last = list[list.length - 1]
  const tail = last.jump ? [] : [at === 1 ? 'PC++' : `PC += ${at}`]
  // os ciclos entram antes de um salto, porque loop() precisa do instante certo
  const c = cyc ? [cyc === 1 ? 'cyc++' : `cyc += ${cyc}`] : []
  if (last.jump) out.splice(out.length - 1, 0, ...c); else tail.push(...c)
  return `() => { ${[...out, ...tail].join('; ')} }`
}

const FULL = process.argv.includes('--completo')
const seqFile = new URL('./sequencias.json', import.meta.url)
const pick = FULL ? { sozinhas: [], sequencias: [] } : JSON.parse(readFileSync(seqFile, 'utf8'))
const VAR = ['e0h', 'f0h', 'eaw', 'faw', '18j', '20j', '28j', '30j', '38j', 'c2l', 'cal', 'd2l', 'dal', 'c3l']
// Cada instrução tem um número fixo: 0-255 normais, 256-511 prefixo CB, depois as variantes
const names = []
for (let i = 0; i < 256; i++) names.push(hex(i))
for (let i = 0; i < 256; i++) names.push('cb' + hex(i))
names.push(...VAR)
/** Instruções regulares, que slow() sabe fazer por conta. As outras sempre têm função própria. */
const regular = (n) => /^cb/.test(n) || /^[4-9ab]/.test(n) && n !== '76' || /^[0-3][4-6c-e]$/.test(n) || /^[c-f][7f]$/.test(n) || /^(d3|db|dd|e3|e4|eb|ec|ed|f4|fc|fd)$/.test(n)
const own = names.filter((n) => n !== 'cb' && (FULL || !regular(n) || pick.sozinhas.includes(n)))
// --familia=pk|ml|tt|to|geral: só os atalhos daquele grupo de jogos (shared/nucleo/<família>.js). Sem isso, todos
const FAMILY = (process.argv.find((a) => a.startsWith('--familia=')) || '').slice(10)
const OF = { geral: /^(pecas|semSom)$/, pk: /^(pk|rb)[A-Z]/, ml: /^ml[A-Z]/, tt: /^(jg|t2|tp|ta|bl)[A-Z]/, to: /^to[A-Z]/ }, GAME = { ml: ['ml'], tt: ['bl', 't2', 'tp', 'ta'], to: ['to'] }
const CUTS = FAMILY ? FUNCOES.filter((n) => OF[FAMILY].test(n)) : FUNCOES
/** Tira do código os jogos das outras famílias. As funções que sobram sem uso, o empacotador descarta. */
const mine = (t) => (!FAMILY ? t : t
  .replace(/(const GAMES = \[\n)([\s\S]*?)(\n\]\n)/, (m, a, b, c) => a + b.split('\n').filter((l) => (GAME[FAMILY] || []).some((g) => l.endsWith(`'${g}'],`))).join('\n') + c)
  .replace(/(const PKED = \[\n)[\s\S]*?(\n\]\n)/, (m, a, b) => (FAMILY === 'pk' ? m : a + b)))
const table = ['decode', 'slow', ...own.map((n) => build([n])), ...pick.sequencias.map((q) => build(q.split(' '))), ...CUTS]
const IDX = names.map((n) => { const i = own.indexOf(n); return i < 0 ? 1 : i + 2 })
// Sequências em lista plana, por primeira instrução, da mais longa para a mais curta:
// [quantas instruções, função, instrução 2, instrução 3...] e 0 no fim de cada grupo
const FLAT = [0], START = new Array(names.length).fill(0)
{
  const groups = {}
  pick.sequencias.forEach((q, i) => { const t = q.split(' ').map((n) => names.indexOf(n)); (groups[t[0]] ||= []).push([t, 2 + own.length + i]) })
  for (const k in groups) { START[k] = FLAT.length; for (const [t, f] of groups[k].sort((a, b) => b[0].length - a[0].length)) FLAT.push(t.length, f, ...t.slice(1)); FLAT.push(0) }
}
const at = (n) => names.indexOf(n)
/** Trabalho de cada função, em operações do QuickJS, estimado pelo texto. Só para a previsão de velocidade. */
const work = table.map((t) => {
  if (!t.startsWith('()')) return t === 'slow' ? 90 : 0 // decode roda uma vez por endereço; atalhos contam por conta própria
  const c = t.replace(/else \{ cyc \+= .*?cyc -= [^}]*\}/g, '').replace(/ : rd\(a\)/g, '').replace(/; else wr\(a, [^)]*\)/g, '').replace(/else pushSlow\([^)]*\)/g, '').replace(/else PC = PC \+ \d+/g, '').replace(/^\(\) =>|var /g, '')
  return (c.match(/\w+|\[|[-+*&|^<>=!]+/g) || []).length
})
const CALL = 24 // custo fixo de cada chamada, na mesma unidade
const cutIds = (t) => mine(t).replace(/CUT_(\w+)/g, (m, n) => table.indexOf(n))
const src = cutIds(`// ARQUIVO GERADO por tools/gen-core.mjs. Edite o gerador, não este arquivo.
// Núcleo Game Boy (DMG) sem som, para rodar dentro do relógio. Código próprio.
//
// - A memória é um vetor só; trocar de banco é uma cópia nativa. Jogos grandes ficam no arquivo
//   e só as partes em uso (16 KB cada, com o código já analisado) moram na memória.
// - Vídeo e timer são eventos: nada é calculado por linha se o jogo não pede.
// - Laços que só esperam o próximo quadro são pulados; laços de cópia viram uma chamada (loop).
// - Cada endereço da ROM é analisado uma vez e aponta para a função que serve (CODE / decode). Em jogo com bancos, a
//   tabela de cada banco fica com ele (code): trocar de banco copia só os 16 KB de dados, não a tabela.
// - O núcleo não desenha: anota o que mudou (V) e a tela decide o que refazer.

export const M = new Uint8Array(65536 + 4)
let bank = 1, mbc = 0, bankHi = 0
let nbanks = 2, fetchBank = null, code = null // código analisado do banco à vista
let slots = [], slotOf = null, clock = 0, most = 8
let ramStore = null, ramBank = 0, ramBanks = 0, battery = false
export const stat = { swaps: 0, reads: 0, slots: 0, cuts: 0 }
// NUNCA use var fora de função: o zeus põe a página dentro de um bloco with, o var sai desse
// bloco e cada leitura passa a consultar antes um objeto do sistema. Na 0.1.0 isso deixou o
// jogo umas 50 vezes mais lento. let e const ficam dentro do bloco e não pagam nada.
// Pelo mesmo motivo, nada de Math, Date ou undefined no caminho de cada quadro.
let A = 0, B = 0, C = 0, D = 0, E = 0, H = 0, L = 0, SP = 0, PC = 0
let Z = 1, HN = 0, CY = 0, IME = 0, eiDelay = 0, halted = 0, asleep = 0, odd = 0
let cyc = 0, limit = 0, end = 0
let evVid = 0, fs = 0, vpos = 0, lcdOn = 0 // vídeo: início do quadro, último evento, próximo evento
let evTimer = 0x3fffffff, tStep = 0, tBase = 0, divBase = 0, evSer = 0x3fffffff
let keys = 0, frames = 0, onSerial = null
const VB = 16416, FR = 17556, NEVER = 0x3fffffff

/** O que mudou desde a última vez que a tela olhou. */
export const V = { mapN: 0, tileN: 0, oam: 1, segN: 0 }
export const mapQ = new Uint16Array(2048), mapD = new Uint8Array(2048)
export const tileQ = new Uint16Array(384), tileD = new Uint8Array(384)
// trechos do quadro com os mesmos registradores: linha, LCDC, SCY, SCX, BGP, WY, WX
export const seg = new Uint8Array(160 * 7)
/**
 * Cores que o próprio jogo escolhe para cada cena (só Pokémon, ver pkCena em atalhos.mjs). use: a tela quer saber.
 * n: conta as mudanças. ids: as 4 paletas em uso, primeiro as do cenário, depois as das peças. table: as paletas do jogo. area: qual das 4 vale em cada lugar, 32 por linha.
 * fixed 0: a área é um lugar da tela (Red e Blue). fixed 1: é um lugar dos dois mapas do jogo, e anda com eles (Yellow).
 */
export const tint = { use: 0, n: 0, ids: new Uint8Array(8), area: new Uint8Array(2048), table: null, fixed: 0, maps: null }

function rd(a) {
  if (a < 0xe000) return M[a]
  if (a < 0xfe00) return M[a - 0x2000]
  if (a < 0xff00 || a > 0xff7f) return M[a]
  if (a === 0xff44) return lcdOn ? lyNow() : 0
  if (a === 0xff04) return ((cyc - divBase) >> 6) & 255
  if (a === 0xff05) return tStep === 0 ? M[a] : timaNow()
  if (a === 0xff41) return statNow()
  if (a === 0xff0f) return M[a] | 0xe0
  return M[a]
}
function wr(a, v) {
  if (a >= 0xc000) {
    if (a < 0xe000) { M[a] = v; return }
    if (a >= 0xff80) { M[a] = v; if (a === 0xffff) limit = 0; return }
    if (a >= 0xff00) return wrIo(a, v)
    if (a >= 0xfe00) { M[a] = v; V.oam = 1; return }
    M[a - 0x2000] = v
    return
  }
  if (a < 0x8000) return wrMbc(a, v)
  if (a >= 0xa000) { M[a] = v; return }
  if (M[a] === v) return
  M[a] = v
  if (a >= 0x9800) { a -= 0x9800; if (mapD[a] === 0) { mapD[a] = 1; mapQ[V.mapN++] = a } }
  else { a = (a - 0x8000) >> 4; if (tileD[a] === 0) { tileD[a] = 1; tileQ[V.tileN++] = a } }
}
function pushSlow(h, l) { SP = (SP - 1) & 65535; wr(SP, h); SP = (SP - 1) & 65535; wr(SP, l) }

// A tabela de código de um banco ocupa o dobro dos dados dele, e metade dos bancos só tem mapa, desenho ou texto. Então ela só
// nasce quando o jogo executa algo ali (decode). Até lá o banco usa VOID, que devolve undefined, e a tabela F atende por esse nome.
const VOID = new Uint${table.length > 256 ? 16 : 8}Array(0)
let tables = [] // tabelas de bancos que saíram, para reaproveitar
function newTable() {
  if (tables.length > 0) { const t = tables.pop(); t.fill(0); return t }
  try { return new Uint${table.length > 256 ? 16 : 8}Array(0x4000) } catch (e) { return null } // sem memória: o banco roda sem tabela, mais devagar
}
/** Traz um banco para a memória. Cheia, reaproveita o lugar do que não é usado há mais tempo. */
function loadSlot(b) {
  let s = null
  if (slots.length < most) {
    // Só cresce se ainda sobra uma boa folga: no limite, o relógio faz faxina a cada objeto criado, e o app pode travar
    try { if (slots.length > 3 && new Uint8Array(0x10000).length + new Uint8Array(0x10000).length + new Uint8Array(0x10000).length === 0) throw 0; s = { data: new Uint8Array(0x4000), code: VOID, bank: b, used: 0 }; slots.push(s) }
    catch (e) { s = null; most = slots.length }
  }
  if (s === null) {
    for (let i = 0; i < slots.length; i++) if (slots[i].bank !== bank && (s === null || slots[i].used < s.used)) s = slots[i]
    slotOf[s.bank] = -1
    s.bank = b
    if (s.code !== VOID) { tables.push(s.code); s.code = VOID }
  }
  slotOf[b] = slots.indexOf(s)
  fetchBank(b, s.data)
  for (let i = 0; i < PKAT.length; i += 3) if (PKAT[i] === b) { const t = newTable(); if (t !== null) { s.code = t; pkMark(b, t) } break }
  stat.reads++; stat.slots = slots.length
  return s
}
function setBank(b) {
  if (nbanks < 3) return // jogo de 32 KB: já está inteiro em M
  b = b % nbanks
  if (b === bank) return
  const s = slotOf[b] < 0 ? loadSlot(b) : slots[slotOf[b]]
  s.used = ++clock
  bank = b; code = s.code
  M.set(s.data, 0x4000)
  stat.swaps++
}
/** Os dados de um banco, sem pôr esse banco à vista. O que vier daqui vale até a próxima chamada. */
function bankOf(b) {
  const i = slotOf[b], s = i < 0 ? loadSlot(b) : slots[i]
  s.used = ++clock
  return s.data
}
function setRam(b) {
  if (ramBanks < 2 || (b = b % ramBanks) === ramBank) return
  ramStore.set(M.subarray(0xa000, 0xc000), ramBank << 13)
  ramBank = b
  M.set(ramStore.subarray(b << 13, (b + 1) << 13), 0xa000)
}
function wrMbc(a, v) {
  if (mbc === 0) return
  if (mbc === 1) {
    if (a >= 0x2000 && a < 0x4000) setBank((bankHi << 5) | (v & 31 || 1))
    else if (a >= 0x4000 && a < 0x6000) { bankHi = v & 3; if (nbanks > 32) setBank((bankHi << 5) | (bank & 31 || 1)); else setRam(bankHi) }
  } else if (mbc === 2) { if (a < 0x4000 && a & 256) setBank(v & 15 || 1) }
  else if (mbc === 3) { if (a >= 0x2000 && a < 0x4000) setBank(v & 127 || 1); else if (a >= 0x4000 && a < 0x6000 && v < 4) setRam(v) }
  else if (mbc === 5) { if (a >= 0x2000 && a < 0x3000) setBank((bank & 256) | v); else if (a >= 0x3000 && a < 0x4000) setBank((bank & 255) | ((v & 1) << 8)); else if (a >= 0x4000 && a < 0x6000) setRam(v & 15) }
}

function joyp() {
  const s = M[0xff00] & 0x30
  let n = 15
  if ((s & 0x10) === 0) n &= ~(keys & 15)
  if ((s & 0x20) === 0) n &= ~(keys >> 4)
  M[0xff00] = 0xc0 | s | (n & 15)
}
/** Bits: 0 direita, 1 esquerda, 2 cima, 3 baixo, 4 A, 5 B, 6 Select, 7 Start */
export function setKeys(k) {
  if (k === keys) return
  if (k & ~keys) M[0xff0f] |= 16
  keys = k
  joyp()
}

function timaNow() {
  let n = M[0xff05] + (((cyc - tBase) / tStep) | 0)
  while (n > 255) n = n - 256 + M[0xff06]
  return n
}
function tPhase() { tBase = tStep === 0 ? cyc : cyc - ((cyc - divBase) % tStep) }
function timerPlan() { evTimer = tStep === 0 ? NEVER : tBase + (256 - M[0xff05]) * tStep }

// ───── vídeo ─────
function lyNow() { const l = ((cyc - fs) / 114) | 0; return l > 153 ? 0 : l }
function statNow() {
  const st = 0x80 | (M[0xff41] & 0x78)
  if (!lcdOn) return st
  let p = cyc - fs
  if (p >= FR) p -= FR
  const l = (p / 114) | 0, x = p - l * 114
  return st | (l === M[0xff45] ? 4 : 0) | (l > 143 ? 1 : x < 20 ? 2 : x < 63 ? 3 : 0)
}
/** Próximo instante em que o vídeo interessa ao jogo. */
function plan() {
  if (!lcdOn) { evVid = NEVER; return }
  const st = M[0xff41]
  let b = vpos < VB ? VB : FR
  // O aviso de linha fica ligado até o jogo atender. Já ligado, os próximos não mudam nada: não precisa parar a cada linha
  const told = M[0xff0f] & 2
  if (st & 64 && !told) { const p = M[0xff45] * 114; if (p > vpos && p < b) b = p }
  if (st & 40 && !told && vpos < VB) {
    const l = (vpos / 114) | 0, x = vpos - l * 114
    if (st & 32 && (l + 1) * 114 < b) b = (l + 1) * 114
    if (st & 8) { const p = (x < 63 ? l : l + 1) * 114 + 63; if (p < b) b = p }
  }
  evVid = fs + b
}
/** Algo que muda os avisos foi mexido agora. Se há um evento vencido, ele mesmo refaz a conta. */
function replan() { if (lcdOn && cyc < evVid) { vpos = cyc - fs; plan() } }
function vidEvent() {
  let p = evVid - fs
  const st = M[0xff41]
  if (p === FR) { fs += FR; p = 0; firstSeg() }
  else if (p === VB) { M[0xff0f] |= st & 16 ? 3 : 1; frames++; end = cyc }
  if (st & 64 && p === M[0xff45] * 114) M[0xff0f] |= 2
  if (st & 40 && p < VB) { const x = p % 114; if ((x === 0 && st & 32) || (x === 63 && st & 8)) M[0xff0f] |= 2 }
  vpos = p
  plan()
}
function putSeg(k, line) {
  seg[k] = line; seg[k + 1] = M[0xff40]; seg[k + 2] = M[0xff42]; seg[k + 3] = M[0xff43]; seg[k + 4] = M[0xff47]; seg[k + 5] = M[0xff4a]; seg[k + 6] = M[0xff4b]
}
function firstSeg() { V.segN = 1; putSeg(0, 0) }
/** Registrador de tela mudou no meio do quadro: abre um trecho novo. */
function midFrame() {
  if (!lcdOn) return
  const p = cyc - fs
  if (p >= VB) return
  let l = (p / 114) | 0
  if (p - l * 114 >= 63) l++
  if (l > 143) return
  if (l > seg[(V.segN - 1) * 7]) V.segN++
  putSeg((V.segN - 1) * 7, l)
}

function wrIo(a, v) {
  switch (a) {
    case 0xff00: M[a] = v & 0x30; joyp(); return
    // Cabo: sem outro aparelho, quem dá o ritmo recebe 0xff depois de 8 bits, e quem espera, espera para sempre
    case 0xff02: M[a] = v | 0x7e; evSer = (v & 0x81) === 0x81 ? cyc + 1024 : NEVER; limit = 0; if (v === 0x81 && onSerial) onSerial(M[0xff01]); return
    case 0xff04: if (tStep !== 0) { M[0xff05] = timaNow(); tBase = cyc; timerPlan(); limit = 0 } divBase = cyc; return
    case 0xff05: M[a] = v; tPhase(); timerPlan(); limit = 0; return
    case 0xff07:
      if (tStep !== 0) M[0xff05] = timaNow()
      M[a] = v | 0xf8
      tStep = v & 4 ? [256, 4, 16, 64][v & 3] : 0
      tPhase(); timerPlan(); limit = 0; return
    case 0xff0f: M[a] = v & 31; replan(); limit = 0; return
    case 0xff40: {
      const on = v >> 7
      if (M[a] === v) return
      M[a] = v
      if (on !== lcdOn) { lcdOn = on; fs = cyc; vpos = 0; firstSeg(); plan(); limit = 0; if (!on && end > cyc + FR) end = cyc + FR }
      else midFrame()
      return
    }
    case 0xff41: {
      // Ligar um aviso cuja condição já vale avisa na hora
      const on = v & ~M[a], m = statNow() & 7
      M[a] = v & 0x78
      if (lcdOn && ((on & 8 && (m & 3) === 0) || (on & 16 && (m & 3) === 1) || (on & 32 && (m & 3) === 2) || (on & 64 && m & 4))) M[0xff0f] |= 2
      replan(); limit = 0; return
    }
    case 0xff44: return
    case 0xff45:
      M[a] = v
      if (lcdOn && M[0xff41] & 64 && lyNow() === v) M[0xff0f] |= 2
      replan(); limit = 0; return
    case 0xff46: { const s = (v > 0xdf ? v - 0x20 : v) << 8; M[a] = v; M.copyWithin(0xfe00, s, s + 160); V.oam = 1; return }
    case 0xff42: case 0xff43: case 0xff47: case 0xff4a: case 0xff4b: if (M[a] !== v) { M[a] = v; midFrame() } return
    case 0xff48: case 0xff49: M[a] = v; V.oam = 1; return
    default: M[a] = v
  }
}

// ───── laços ─────
// Um salto curto para trás pode ser: 1 laço comum, 2 espera por registrador, 3 atraso,
// 4 espera por algo que só uma interrupção muda, 5 e 9 multiplicação (HL += DE, contando em B
// ou em A), 6 e 7 espera pela fase do vídeo, 8 divisão (HL += DE, A -= B), 10 ou mais espera de
// qualquer formato, ou um objeto que descreve uma cópia.
const KIND = new Map()
function classify(from, stop) {
  const k = shape(from, stop)
  return k === 1 && stop - from < 65 && quiet(from, from, stop, false, false, 0, 0) ? 10 : k
}
/** Há um caminho de from até o salto de volta que só lê e compara? Então o laço pode ser uma espera. */
function quiet(p, from, stop, fresh, reads, deep, set) { // set: pares que o laço recarrega a cada volta, e por isso podem andar
  while (p >= from && p < stop) {
    const o = M[p], s = o & 7
    if (o === 0x18 || o === 0xc3 || (o & 0xe7) === 0x20 || (o & 0xe7) === 0xc2) {
      const near = o < 0x40, next = p + (near ? 2 : 3), to = near ? next + ((M[p + 1] << 24) >> 24) : M[p + 1] | (M[p + 2] << 8)
      if (to === from) return reads
      if (o === 0x18 || o === 0xc3) { if (to <= p) return false; p = to; continue }
      if (to > p && deep < 6 && quiet(to, from, stop, fresh, reads, deep + 1, set)) return true
      p = next
    }
    // fresh: A veio da memória nesta volta. Sem isso, contas em A seriam um contador, e não uma espera
    else if (o === 0xf0) { reads = fresh = true; p += 2 }
    else if (o === 0xfa) { reads = fresh = true; p += 3 }
    else if (o === 0x0a || o === 0x1a || o === 0xf2) { reads = fresh = true; p++ }
    else if (o === 0x3e) { fresh = true; p += 2 }
    else if (o === 0x01 || o === 0x11 || o === 0x21) { set |= 1 << (o >> 4); p += 3 }
    else if (o < 0x30 && (o & 7) === 3) { if ((set & (1 << (o >> 4))) === 0) return false; p++ }
    else if (o === 0x2a || o === 0x3a) { if ((set & 4) === 0) return false; reads = fresh = true; p++ }
    else if (o < 0x40 && s === 6 && o !== 0x36) p += 2
    else if (o === 0 || o === 0x37 || o === 0x3f) p++
    else if (o === 0x07 || o === 0x0f || o === 0x17 || o === 0x1f || o === 0x2f || o === 0x3c || o === 0x3d) { if (!fresh) return false; p++ }
    else if (o < 0x40 || (o > 0x6f && o < 0x78)) return false
    else if (o < 0x80) { if (s === 6) reads = true; if (o > 0x77) fresh = fresh || s === 6; p++ }
    else if (o < 0xc0) { if (s === 6) reads = true; if (o < 0xa0 && !fresh) return false; if (o === 0xaf) fresh = true; else if (o > 0xa7 && o < 0xb0 && !fresh) return false; p++ }
    else if (o === 0xcb) { const n = M[p + 1]; if ((n & 7) === 6) { if (n < 0x40 || n > 0x7f) return false; reads = true } else if ((n < 0x40 || n > 0x7f) && ((n & 7) !== 7 || !fresh)) return false; p += 2 }
    else if (s === 6) { if ((o < 0xe0 || o === 0xee) && !fresh) return false; p += 2 }
    else return false
  }
  return false
}
// ───── ensaio de uma volta ─────
// Laço que só espera: ensaia uma volta com cópias dos registradores. Se eles terminam como começaram,
// todas as voltas até o próximo evento serão iguais, e o tempo delas pode ser somado de uma vez.
const RV = new Uint8Array(8) // B C D E H L - A
let tz = 0, tc = 0, soon = 0, napFrom = 0, napEnd = 0
/** Leitura no ensaio. soon = até quando o valor lido não muda. */
function peek(a) {
  if (a > 0xfeff && a < 0xff80) {
    let t = NEVER
    if (a === 0xff44 || a === 0xff41) {
      if (lcdOn) {
        const l = ((cyc - fs) / 114) | 0, x = cyc - fs - l * 114
        t = fs + l * 114 + (a === 0xff44 || x > 62 || l === 144 || l > 144 && l < 154 ? 114 : x > 19 ? 63 : 20)
      }
    } else if (a === 0xff04) t = divBase + ((((cyc - divBase) >> 6) + 1) << 6)
    else if (a === 0xff05 && tStep !== 0) t = tBase + ((((cyc - tBase) / tStep) | 0) + 1) * tStep
    if (t < soon) soon = t
  }
  return rd(a)
}
/** Conta de um byte no ensaio: k é a operação (add adc sub sbc and xor or cp). */
function calc(k, v) {
  const a = RV[7]
  let x = 0
  if (k === 0) { x = a + v; tc = x >> 8 } else if (k === 1) { x = a + v + tc; tc = x >> 8 }
  else if (k === 2 || k === 7) { x = a - v; tc = x < 0 ? 1 : 0 } else if (k === 3) { x = a - v - tc; tc = x < 0 ? 1 : 0 }
  else { x = k === 4 ? a & v : k === 5 ? a ^ v : a | v; tc = 0 }
  tz = x & 255
  if (k !== 7) RV[7] = x
}
/** Uma volta inteira, só com leituras. Devolve a duração em ciclos, ou 0 se ela mudaria alguma coisa. */
function dry(from) {
  RV[0] = B; RV[1] = C; RV[2] = D; RV[3] = E; RV[4] = H; RV[5] = L; RV[7] = A
  tz = Z; tc = CY; soon = limit
  let p = from, t = 0
  for (let k = 0; k < 40; k++) {
    /*W:30*/
    const o = M[p], s = o & 7, n = M[p + 1]
    if (o === 0x18 || o === 0xc3 || (o & 0xe7) === 0x20 || (o & 0xe7) === 0xc2) {
      const near = o < 0x40, c = (o >> 3) & 3
      if (o === 0x18 || o === 0xc3 || (c === 0 ? tz !== 0 : c === 1 ? tz === 0 : c === 2 ? tc === 0 : tc !== 0)) {
        p = near ? p + 2 + ((n << 24) >> 24) : n | (M[p + 2] << 8); t += near ? 3 : 4
        if (p === from) return RV[7] === A && RV[0] === B && RV[1] === C && RV[2] === D && RV[3] === E && RV[4] === H && RV[5] === L && (tz === 0) === (Z === 0) && tc === CY ? t : 0
        if (p < from || p > from + 64) return 0
      } else { p += near ? 2 : 3; t += near ? 2 : 3 }
    }
    else if (o === 0xf0) { RV[7] = peek(0xff00 | n); p += 2; t += 3 }
    else if (o === 0xfa) { RV[7] = peek(n | (M[p + 2] << 8)); p += 3; t += 4 }
    else if (o > 0x7f && o < 0xc0) { calc((o >> 3) & 7, s === 6 ? peek((RV[4] << 8) | RV[5]) : RV[s]); p++; t += s === 6 ? 2 : 1 }
    else if (o > 0xbf && s === 6) { calc((o >> 3) & 7, n); p += 2; t += 2 }
    else if (o === 0xcb) {
      const q = n & 7, b = (n >> 3) & 7, v = q === 6 ? peek((RV[4] << 8) | RV[5]) : RV[q]
      if (n > 0x3f && n < 0x80) tz = v & (1 << b)
      else if (q === 6) return 0
      else if (n > 0x7f) RV[q] = n > 0xbf ? v | (1 << b) : v & ~(1 << b)
      else {
        const c = tc
        tc = b === 6 ? 0 : b === 0 || b === 2 || b === 4 ? v >> 7 : v & 1
        tz = RV[q] = b === 0 ? (v << 1) | tc : b === 1 ? (v >> 1) | (tc << 7) : b === 2 ? (v << 1) | c : b === 3 ? (v >> 1) | (c << 7) : b === 4 ? v << 1 : b === 5 ? (v >> 1) | (v & 128) : b === 6 ? (v >> 4) | (v << 4) : v >> 1
        tz = RV[q]
      }
      p += 2; t += q === 6 ? 3 : 2
    }
    else if (o > 0x3f && o < 0x80) { const d = (o >> 3) & 7; if (d === 6) return 0; RV[d] = s === 6 ? peek((RV[4] << 8) | RV[5]) : RV[s]; p++; t += s === 6 ? 2 : 1 }
    else if (o === 0x0a || o === 0x1a) { RV[7] = peek(o === 0x0a ? (RV[0] << 8) | RV[1] : (RV[2] << 8) | RV[3]); p++; t += 2 }
    else if (o === 0xf2) { RV[7] = peek(0xff00 | RV[1]); p++; t += 2 }
    else if (o === 0x01 || o === 0x11 || o === 0x21) { RV[(o >> 4) * 2] = M[p + 2]; RV[(o >> 4) * 2 + 1] = n; p += 3; t += 3 }
    else if (o < 0x30 && s === 3) { const i = (o >> 4) * 2, w = ((RV[i] << 8) | RV[i + 1]) + (o & 8 ? -1 : 1); RV[i] = w >> 8; RV[i + 1] = w; p++; t += 2 }
    else if (o === 0x2a || o === 0x3a) { const w = (RV[4] << 8) | RV[5], v = w + (o === 0x2a ? 1 : -1); RV[7] = peek(w); RV[4] = v >> 8; RV[5] = v; p++; t += 2 }
    else if (o < 0x40 && s === 6 && o !== 0x36) { RV[(o >> 3) & 7] = n; p += 2; t += 2 }
    else if (o === 0x3c || o === 0x3d) { RV[7] += o === 0x3c ? 1 : -1; tz = RV[7]; p++; t++ }
    else if (o === 0x07 || o === 0x17) { const v = RV[7], c = v >> 7; RV[7] = (v << 1) | (o === 0x07 ? c : tc); tc = c; tz = 1; p++; t++ }
    else if (o === 0x0f || o === 0x1f) { const v = RV[7], c = v & 1; RV[7] = (v >> 1) | ((o === 0x0f ? c : tc) << 7); tc = c; tz = 1; p++; t++ }
    else if (o === 0x2f) { RV[7] = ~RV[7]; p++; t++ }
    else if (o === 0x37 || o === 0x3f) { tc = o === 0x37 ? 1 : tc ^ 1; p++; t++ }
    else if (o === 0) { p++; t++ }
    else return 0
  }
  return 0
}
function nap(from, id, k) {
  if (from === napFrom && cyc < napEnd) return // já pulou até perto do evento
  const d = dry(from)
  /*W:60*/
  if (d === 0) { if (id >= 0) KIND.set(id, k > 17 ? 1 : k + 1); return } // depois de 8 ensaios seguidos à toa, desiste deste laço
  if (k !== 10 && id >= 0) KIND.set(id, 10)
  const n = (((soon - cyc) / d) | 0) - 1
  if (n > 0) cyc += n * d
  napFrom = from; napEnd = soon
}
function shape(from, stop) {
  if (stop - from > 16) return 1
  // ldh a,(41) / and n / (or a) / jr: espera o vídeo mudar de fase, de tela em tela ou byte a byte
  if (M[from] === 0xf0 && M[from + 1] === 0x41 && M[from + 2] === 0xe6 && (M[stop - 2] & 0xf7) === 0x20 && (stop - from === 6 || (stop - from === 7 && (M[from + 4] === 0xb7 || M[from + 4] === 0xa7)))) return stop - from
  if (M[from] === 0x19 && M[from + 1] === 0x90 && M[from + 2] === 0x30 && stop - from === 4) return 8 // add hl,de / sub b / jr nc
  if (M[from] === 0x3d && M[from + 1] === 0x20 && stop - from === 3) return 3
  if (M[from] === 0x19 && M[from + 2] === 0x20 && stop - from === 4 && (M[from + 1] === 0x05 || M[from + 1] === 0x3d)) return M[from + 1] === 0x05 ? 5 : 9
  const c = copyLoop(from, stop)
  if (c) return c
  let p = from, reads = 0, io = false
  if (M[stop - 3] === 0xc2 && (M[stop - 2] | (M[stop - 1] << 8)) === from) return 1 // os de salto longo ficam com quiet()
  while (p < stop - 2) {
    const o = M[p]
    if (o === 0xf0) { const r = M[p + 1]; if (r === 0x04 || r === 0x05 || r === 0x41) return 1; if (r === 0x44 || r === 0x0f || r === 0) io = true; reads++; p += 2 }
    else if (o === 0xfa) { if (M[p + 2] === 0xff && M[p + 1] < 0x80) return 1; reads++; p += 3 }
    else if (o === 0x7e) { if (H === 255 && L < 0x80) return 1; reads++; p++ }
    else if (o === 0xfe || o === 0xe6) p += 2
    else if (o === 0xa7 || o === 0xb7 || o === 0 || (o >= 0xb8 && o <= 0xbf && o !== 0xbe) || (o >= 0xa0 && o <= 0xa5)) p++
    else if (o === 0xcb && M[p + 1] >= 0x40 && M[p + 1] < 0x80 && (M[p + 1] & 7) !== 6) p += 2
    else return 1
  }
  return p === stop - 2 && reads ? (io ? 2 : 4) : 1
}
/** Reconhece "leia, grave, avance, conte, repita": cópia ou preenchimento de memória. Sem leitura nem gravação, é só espera. */
function copyLoop(from, stop) {
  const far = M[stop - 3] === 0xc2 && (M[stop - 2] | (M[stop - 1] << 8)) === from, q = stop - (far ? 3 : 2)
  if (!far && M[q] !== 0x20) return null // só jr nz e jp nz
  let src = 0, dst = 0, sStep = 0, dStep = 0, cnt = 0, low = 0, cycles = far ? 4 : 3
  const step = [0, 0, 0, 0] // avanço de BC, DE, HL
  for (let p = from; p < q; p++) {
    const o = M[p]
    if (cnt > 4) return null
    if ((o === 0x2a || o === 0x1a || o === 0x0a) && !src && !dst) { src = o === 0x2a ? 3 : o === 0x1a ? 2 : 1; if (src === 3) step[2]++; cycles += 2 }
    else if ((o === 0x22 || o === 0x32 || o === 0x12 || o === 0x02) && !dst) { dst = o === 0x12 ? 2 : o === 0x02 ? 1 : 3; if (dst === 3) step[2] += o === 0x22 ? 1 : -1; cycles += 2 }
    else if (o === 0x13 || o === 0x03 || o === 0x23) { step[o === 0x03 ? 0 : o === 0x13 ? 1 : 2]++; cycles += 2 }
    // inc e, inc c e inc l: o ponteiro anda dentro da mesma página
    else if (o === 0x0c || o === 0x1c || o === 0x2c) { low |= 2 << (o >> 4); step[o >> 4]++; cycles++ }
    else if (o === 0x05 || o === 0x0d || o === 0x15 || o === 0x1d) { if (cnt) return null; cnt = 1 + [0x05, 0x0d, 0x15, 0x1d].indexOf(o); cycles++; if (p !== q - 1) return null }
    else if ((o === 0x0b || o === 0x1b) && p === q - 3) {
      const x = M[p + 1], y = M[p + 2], bc = o === 0x0b
      if (bc ? !((x === 0x78 && y === 0xb1) || (x === 0x79 && y === 0xb0)) : !((x === 0x7a && y === 0xb3) || (x === 0x7b && y === 0xb2))) return null
      if (!src && dst) return null // o teste do contador estraga A, que é o valor do preenchimento
      cnt = bc ? 5 : 6; cycles += 4; p = q - 1
    } else if (o === 0 || (o > 0x3f && o < 0x80 && o !== 0x76 && (o & 7) === ((o >> 3) & 7))) cycles++ // não faz nada
    else return null
  }
  if (cnt && !dst) return src || step[0] || step[1] || step[2] ? null : { src, dst, dStep, cnt, cycles, low }
  if (!dst || !cnt || src === dst) return null
  dStep = step[dst - 1]; sStep = src ? step[src - 1] : 0
  if ((dStep !== 1 && dStep !== -1) || (src && sStep !== 1)) return null
  // o contador não pode ser parte de um dos ponteiros, e nenhum outro par pode andar
  const pair = cnt < 3 || cnt === 5 ? 1 : 2
  if (pair === src || pair === dst) return null
  for (let i = 1; i < 4; i++) if (i !== src && i !== dst && step[i - 1]) return null
  return { src, dst, dStep, cnt, cycles, low }
}
function pair(w) { return w === 1 ? (B << 8) | C : w === 2 ? (D << 8) | E : (H << 8) | L }
function setPair(w, v) { if (w === 1) { B = v >> 8; C = v & 255 } else if (w === 2) { D = v >> 8; E = v & 255 } else { H = v >> 8; L = v & 255 } }
/**
 * Faz de uma vez todas as voltas que cabem até o próximo evento, menos a última.
 * Nada aqui (nem no resto do caminho de cada quadro) pode criar objeto, lista ou função:
 * quando a memória está cheia, cada criação dispara uma faxina completa no relógio.
 */
function copyRun(k) {
  var c = k.cnt, n = (c === 1 ? B : c === 2 ? C : c === 3 ? D : c === 4 ? E : pair(c - 4)) - 1
  var t = ((limit - cyc) / k.cycles) | 0
  if (t < n) n = t
  if (n < 2) return
  /*W:90*/
  if (k.dst !== 0) {
    var step = k.dStep, d = pair(k.dst), s = k.src ? pair(k.src) : 0
    var lo = step > 0 ? d : d - n + 1, hi = lo + n
    if (k.low !== 0 && ((k.low & (1 << k.dst) && (d & 255) + n > 255) || (k.low & (1 << k.src) && (s & 255) + n > 255))) return // viraria a página
    if (lo < 0x8000 || (hi > 0xe000 && (lo < 0xff80 || hi > 0xffff)) || (lo < 0xa000 && hi > 0xa000) || (s + n > 0xe000 && (s < 0xff80 || s + n > 0xffff))) return
    if (lo >= 0xa000) {
      if (!k.src) M.fill(A, lo, hi)
      else if (step > 0 && !(d > s && d < s + n)) M.copyWithin(d, s, s + n)
      else for (var i = 0; i < n; i++) M[d + i * step] = M[s + i]
    } else for (var i = 0; i < n; i++) wr(d + i * step, k.src ? M[s + i] : A)
    if (k.src) { A = M[s + n - 1]; setPair(k.src, s + n) }
    setPair(k.dst, (d + n * step) & 65535)
  }
  if (c === 1) B -= n; else if (c === 2) C -= n; else if (c === 3) D -= n; else if (c === 4) E -= n
  else setPair(c - 4, pair(c - 4) - n)
  cyc += n * k.cycles
}
function loop(from, stop) {
  // O mesmo começo pode ter vários saltos de volta, e o mesmo endereço muda de banco. Código em RAM pode mudar
  const id = from > 0x7fff ? -1 : from | ((stop - from) << 16) | (from > 0x3fff ? bank << 23 : 0)
  let k = (id < 0 ? 0 : KIND.get(id)) || 0
  if (k === 0) { k = classify(from, stop); if (id >= 0) KIND.set(id, k) }
  if (k === 1) return
  if (k > 9) return nap(from, id, k)
  if (k === 6 || k === 7) { // a leitura cai 2 ciclos depois do começo de cada volta
    soon = limit
    const v = peek(0xff41) & M[from + 3], n = soon - cyc - 3
    if (n >= 0 && (v !== 0) === (M[stop - 2] === 0x20)) {
      let q = ((n / (k + 2)) | 0) + 1, most = ((limit - cyc) / (k + 2)) | 0
      cyc += (q < most ? q : most) * (k + 2)
    }
    return
  }
  if (k === 8) {
    if (B === 0) return
    let n = (A / B) | 0, t = ((limit - cyc) / 6) | 0
    if (t < n) n = t
    if (n > 0) { t = ((H << 8) | L) + ((D << 8) | E) * n; H = (t >> 8) & 255; L = t & 255; A -= B * n; cyc += n * 6 }
    return
  }
  /*W:26*/
  if (typeof k === 'object') return copyRun(k)
  if (k === 3) { let n = ((limit - cyc) / 4) | 0; if (n > A - 1) n = A - 1; if (n > 0) { A -= n; cyc += n * 4 } return }
  if (k > 4) { // 5 e 9
    let n = ((limit - cyc) / 6) | 0, c = (k === 5 ? B : A) - 1
    if (n > c) n = c
    if (n > 0) { n |= 0; c = ((H << 8) | L) + ((D << 8) | E) * n; H = (c >> 8) & 255; L = c & 255; if (k === 5) B -= n; else A -= n; cyc += n * 6 }
    return
  }
  if (k === 4 && IME === 1) { asleep = 1; limit = 0; return }
  // espera por LY e afins: avança até a próxima linha ou o próximo evento
  let t = limit
  if (lcdOn) { const n = fs + (((cyc - fs) / 114) | 0) * 114 + 114; if (n < t) t = n }
  if (cyc < t) cyc = t
}

// ───── código do jogo ─────
let CODE = VOID // para cada endereço da ROM fora dos bancos, a função em F que serve
const LEN = new Uint8Array([1, 3, 1, 1, 1, 1, 2, 1, 3, 1, 1, 1, 1, 1, 2, 1, 2, 3, 1, 1, 1, 1, 2, 1, 2, 1, 1, 1, 1, 1, 2, 1])
const IDX = new Uint${table.length > 256 ? 16 : 8}Array(${JSON.stringify(IDX)}) // instrução -> função
const FLAT = new Uint16Array(${JSON.stringify(FLAT)}) // sequências: ver tools/gen-core.mjs
const START = new Uint16Array(${JSON.stringify(START)})
let size = 1
/** Número da instrução em p, já na variante certa. O tamanho fica em size. */
function single(p) {
  var o = M[p], n = M[p + 1], i = o
  size = o < 0x20 ? LEN[o] : o < 0x40 ? ((o & 7) === 0 || (o & 7) === 6 ? 2 : (o & 15) === 1 ? 3 : 1) : 1
  if (o === 0xcb) { i = 256 + n; size = 2 }
  else if (o === 0xe0) { size = 2; if (n > 127 && n !== 255) i = ${at('e0h')} }
  else if (o === 0xf0) { size = 2; if (n > 127) i = ${at('f0h')} }
  else if (o === 0xea || o === 0xfa) { size = 3; var h = M[p + 2]; if (h > 0xbf && h < 0xe0) i = o === 0xea ? ${at('eaw')} : ${at('faw')} }
  else if (o === 0x18 || (o & 0xe7) === 0x20) { var d = (n << 24) >> 24; if (d >= 0 || classify(p + 2 + d, p + 2) === 1) i = o === 0x18 ? ${at('18j')} : ${at('20j')} + ((o >> 3) & 3) }
  else if (o === 0xc3 || (o & 0xe7) === 0xc2) { size = 3; var w = n | (M[p + 2] << 8); if (w < p && p - w < 64 && (w ^ p) < 0x4000 && classify(w, p + 3) !== 1) i = o === 0xc3 ? ${at('c3l')} : ${at('c2l')} + ((o >> 3) & 3) }
  else if (o >= 0xc0) { var l = o & 7; if (l === 6 || o === 0xe8 || o === 0xf8) size = 2; else if (o === 0xcd || (l === 4 && o < 0xe0)) size = 3 }
  return i
}
/** A função que serve em um endereço: a da sequência mais longa que casa com o que está ali. */
function choose(at) {
  var first = single(at), next = at + size, best = IDX[first], edge = at < 0x4000 ? 0x4000 : 0x8000
  for (var q = START[first]; q !== 0 && FLAT[q] !== 0; q += FLAT[q] + 1) {
    var k = 2, n = FLAT[q], p = next
    while (k <= n && p < edge && single(p) === FLAT[q + k]) { p += size; k++ }
    if (k > n) { best = FLAT[q + 1]; break }
  }
  return best
}
/** Primeira visita a um endereço. */
function decode() {
  if (PC >= 0x8000) { PC &= 65535; return F[IDX[M[PC]]]() } // código em RAM: sempre relido
  var best = choose(PC)
  if (code !== null && PC > 0x3fff) {
    if (code === VOID) { const t = newTable(); if (t !== null) slots[slotOf[bank]].code = code = t }
    if (code !== VOID) code[PC - 0x4000] = best
  } else CODE[PC] = best
  F[best]()
}

// ───── atalhos ─────
// Vêm de tools/atalhos.mjs
${cutIds(CODIGO)}
// ───── instruções raras ─────
function getR(i) { switch (i) { case 0: return B; case 1: return C; case 2: return D; case 3: return E; case 4: return H; case 5: return L; case 6: return rd((H << 8) | L) } return A }
function setR(i, v) { switch (i) { case 0: B = v; return; case 1: C = v; return; case 2: D = v; return; case 3: E = v; return; case 4: H = v; return; case 5: L = v; return; case 6: wr((H << 8) | L, v); return } A = v }
function slow() {
  var o = M[PC], v, r, s, y, x
  if (o === 0xcb) {
    o = M[PC + 1]; s = o & 7; y = (o >> 3) & 7; x = o >> 6; v = getR(s)
    PC += 2; cyc += s !== 6 ? 2 : x === 1 ? 3 : 4
    if (x === 1) { Z = v & (1 << y); HN = 16; return }
    if (x === 2) return setR(s, v & ~(1 << y))
    if (x === 3) return setR(s, v | (1 << y))
    switch (y) {
      case 0: CY = v >> 7; r = ((v << 1) & 255) | CY; break
      case 1: CY = v & 1; r = (v >> 1) | (CY << 7); break
      case 2: r = ((v << 1) & 255) | CY; CY = v >> 7; break
      case 3: r = (v >> 1) | (CY << 7); CY = v & 1; break
      case 4: CY = v >> 7; r = (v << 1) & 255; break
      case 5: CY = v & 1; r = (v >> 1) | (v & 128); break
      case 6: CY = 0; r = (v >> 4) | ((v & 15) << 4); break
      default: CY = v & 1; r = v >> 1
    }
    Z = r; HN = 0
    return setR(s, r)
  }
  s = o & 7; y = (o >> 3) & 7
  if (o < 0x40) { // inc, dec, ld com valor
    if (s === 6) { setR(y, M[PC + 1]); PC += 2; cyc += y === 6 ? 3 : 2; return }
    v = getR(y); r = (s === 4 ? v + 1 : v - 1) & 255
    HN = v ^ r | (s === 4 ? 0 : 512); Z = r; setR(y, r); PC++; cyc += y === 6 ? 3 : 1
    return
  }
  if (o < 0x80) { setR(y, getR(s)); PC++; cyc += s === 6 || y === 6 ? 2 : 1; return }
  if (o >= 0xc0) { // rst; o resto trava, como no aparelho
    if (s !== 7) { cyc++; return }
    v = PC + 1; ${push('v >> 8', 'v & 255')}; PC = y * 8; cyc += 4
    return
  }
  v = getR(s); PC++; cyc += s === 6 ? 2 : 1
  switch (y) {
    case 0: r = A + v; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; return
    case 1: r = A + v + CY; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; return
    case 2: r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; A = Z = r & 255; return
    case 3: r = A - v - CY; HN = A ^ v ^ r | 512; CY = r >>> 31; A = Z = r & 255; return
    case 4: A = Z = A & v; HN = 16; CY = 0; return
    case 5: A = Z = A ^ v; HN = CY = 0; return
    case 6: A = Z = A | v; HN = CY = 0; return
    default: r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255
  }
}

function interrupts() {
  const p = M[0xff0f] & M[0xffff] & 31
  if (p === 0) return
  halted = 0
  if (IME === 0) return
  asleep = IME = 0
  let b = 0
  while (((p >> b) & 1) === 0) b++
  M[0xff0f] &= ~(1 << b)
  if (b === 1) replan()
  ${push('PC >> 8', 'PC & 255')}
  PC = 0x40 + b * 8
  cyc += 5
}

/** Pilha sobre os registradores, os ícones ou o eco da memória: uma instrução por vez, e PUSH grava pelo caminho completo. */
function oddStep() {
  while (odd === 1 && cyc < limit) {
    const o = M[PC]
    if ((o & 0xcf) === 0xc5) {
      PC++; cyc += 3
      if (o === 0xc5) pushSlow(B, C); else if (o === 0xd5) pushSlow(D, E); else if (o === 0xe5) pushSlow(H, L); else pushSlow(A, (Z === 0 ? 128 : 0) | ((HN & 16) << 1) | ((HN & 512) >> 3) | (CY << 4))
      cyc++
    } else F[IDX[o]]()
    if (SP < 65024 || SP > 65409) odd = 0
  }
}

// 0 decode, 1 instruções raras, depois as comuns, as variantes e as sequências
const F = [
${table.map((t) => '  ' + t).join(',\n')}
]
// Endereço fora da ROM: CODE devolve undefined, e a tabela atende por esse nome
F['undefined'] = decode

/** Roda até o próximo vblank (ou um quadro de tempo, com a tela desligada). Devolve os ciclos gastos. */
export function runFrame() {
  const from = cyc
  end = cyc + FR + (lcdOn ? 228 : 0)
  while (cyc < end) {
    if (eiDelay === 1) { eiDelay = 0; F[IDX[M[PC]]](); IME = 1 }
    interrupts()
    limit = evVid < evTimer ? evVid : evTimer
    if (limit > end) limit = end
    if (limit > evSer) limit = evSer
    if (halted === 1 || asleep === 1) { if (cyc < limit) cyc = limit }
    else if (odd === 1) oddStep()
    else if (code === null) while (cyc < limit) F[CODE[PC]]()
    else while (cyc < limit) F[PC < 16384 ? CODE[PC] : code[PC - 16384]]()
    while (cyc >= evVid) vidEvent()
    while (cyc >= evTimer) { M[0xff05] = M[0xff06]; M[0xff0f] |= 4; tBase = evTimer; timerPlan() }
    if (cyc >= evSer) { evSer = NEVER; M[0xff01] = 255; M[0xff02] &= 127; M[0xff0f] |= 8 }
  }
  const used = cyc - from
  if (cyc > 0x10000000) {
    // contadores pequenos: inteiros de 31 bits são o caso rápido
    const k = cyc & ~0xffff
    cyc -= k; fs -= k; tBase -= k; divBase -= k
    if (evTimer !== NEVER) evTimer -= k
    if (evSer !== NEVER) evSer -= k
    napEnd = 0
    if (evVid !== NEVER) evVid -= k
  }
  return used
}
export function setSerial(cb) { onSerial = cb }
/** Vai e volta entre dois bancos, para medir quanto custa uma troca. Termina no mesmo banco. Devolve quantas trocas fez. */
export function flipBanks(n) {
  if (nbanks < 3 || slots.length < 2) return 0
  const b = bank, o = slots[0].bank === b ? slots[1].bank : slots[0].bank
  for (let i = 0; i < n; i++) { setBank(o); setBank(b) }
  return n * 2
}

/**
 * first: os primeiros 32 KB. banks e fetch: quantos bancos de 16 KB o jogo tem e como ler um
 * deles, fetch(banco, destino). max: quantos bancos manter na memória ao mesmo tempo.
 */
export function load(first, banks, fetch, max) {
  M.fill(0)
  KIND.clear()
  M.set(first.length > 0x8000 ? first.subarray(0, 0x8000) : first, 0)
  const t = first[0x147], r = first[0x149]
  mbc = t === 0 ? 0 : t <= 3 ? 1 : t === 5 || t === 6 ? 2 : t >= 0x0f && t <= 0x13 ? 3 : t >= 0x19 && t <= 0x1e ? 5 : 0
  battery = t === 3 || t === 6 || t === 9 || t === 0x0f || t === 0x10 || t === 0x13 || t === 0x1b || t === 0x1e
  ramBanks = r === 3 ? 4 : r === 4 ? 16 : r === 5 ? 8 : 1; ramBank = 0
  ramStore = ramBanks > 1 ? new Uint8Array(ramBanks << 13) : null
  bank = 1; bankHi = 0
  nbanks = banks || first.length >> 14; fetchBank = fetch || ((b, into) => into.set(first.subarray(b << 14, (b + 1) << 14)))
  slots = []; tables = []; PKAT = []; code = null; clock = 0; most = max || 8
  { const n = nbanks > 2 ? 0x4000 : 0x8000; if (CODE.length === n) CODE.fill(0); else { CODE = VOID; CODE = new Uint${table.length > 256 ? 16 : 8}Array(n) } }
  stat.swaps = stat.reads = stat.slots = 0
  if (nbanks > 2) {
    slotOf = new Int16Array(nbanks).fill(-1)
    const s = { data: M.slice(0x4000, 0x8000), code: new Uint${table.length > 256 ? 16 : 8}Array(0x4000), bank: 1, used: 0 }
    slots.push(s); slotOf[1] = 0; code = s.code; stat.slots = 1
  }
  A = 1; Z = 0; HN = 16; CY = 1; B = 0; C = 0x13; D = 0; E = 0xd8; H = 1; L = 0x4d; SP = 0xfffe; PC = 0x100
  IME = eiDelay = halted = asleep = odd = 0
  cyc = divBase = tBase = fs = vpos = 0; tStep = 0; evTimer = evSer = NEVER; napEnd = 0
  lcdOn = 1; keys = 0; frames = 0
  M[0xff00] = 0xcf; M[0xff40] = 0x91; M[0xff47] = 0xfc; M[0xff0f] = 1; M[0xff07] = 0xf8; M[0xff02] = 0x7e
  V.mapN = V.tileN = 0; V.oam = 1; mapD.fill(0); tileD.fill(0)
  tint.use = tint.n = 0; tint.table = tint.maps = null; tint.fixed = 0; tint.ids.fill(16); tint.area.fill(0)
  firstSeg(); plan(); cuts()
}
/** Memória salva do cartucho (progresso), ou null se o jogo não salva. */
export function getSave() {
  if (!battery) return null
  if (ramStore === null) return M.slice(0xa000, 0xc000)
  ramStore.set(M.subarray(0xa000, 0xc000), ramBank << 13)
  return ramStore.slice()
}
export function setSave(u) {
  if (!battery || !u) return
  if (ramStore === null) M.set(u.subarray(0, 0x2000), 0xa000)
  else { ramStore.set(u.subarray(0, ramStore.length)); M.set(ramStore.subarray(0, 0x2000), 0xa000) }
}
/** Solta a memória do jogo. Depois disso só load() pode ser chamado. */
export function unload() { slots = []; tables = []; code = null; CODE = VOID; ramStore = fetchBank = null }
/** Assinatura da memória, para conferir se o relógio chegou ao mesmo ponto que o PC. */
export function hash() { let h = 0; for (let i = 0x8000; i < 0xe000; i += 3) h = (h * 31 + M[i]) | 0; return h }
`)
const clean = src.replace(/ *\/\*W:.*?\*\/ */g, (m) => (m.startsWith(' ') && m.endsWith(' ') ? ' ' : '')).replace(/\n\n+(?=\s*(if|}))/g, '\n')
const DEST = (process.argv.find((a) => a.startsWith('--saida=')) || '').slice(8), out = (n) => (DEST ? DEST + '/' + n : new URL('../shared/' + n, import.meta.url))
if (FAMILY) mkdirSync(new URL('../shared/nucleo/', import.meta.url), { recursive: true })
writeFileSync(out(FAMILY ? 'nucleo/' + FAMILY + '.js' : 'core.js'), clean)
// Mesmo núcleo somando o trabalho feito, só para prever no PC a velocidade no relógio
if (!FAMILY) writeFileSync(out('core-contador.js'), src
  .replace('swaps: 0, reads: 0', 'work: 0, calls: 0, swaps: 0, reads: 0')
  .replace(/\/\*W:(.*?)\*\//g, 'stat.work += $1;')
  .replace('F[CODE[PC]]()\n', '{ const k = CODE[PC]; stat.calls++; stat.work += W[k === undefined ? IDX[M[PC]] : k]; F[k]() }\n')
  .replace('F[PC < 16384 ? CODE[PC] : code[PC - 16384]]()\n', '{ const k = PC < 16384 ? CODE[PC] : code[PC - 16384]; stat.calls++; stat.work += W[k === undefined ? IDX[M[PC]] : k]; F[k]() }\n')
  .replace('const F = [', 'const W = ' + JSON.stringify(work.map((w) => w + CALL)) + '\nconst F = ['))
console.log((FAMILY || 'core') + '.js', (clean.length / 1024).toFixed(1), 'KB;', table.length, 'funções,', pick.sequencias.length, 'sequências,', CUTS.length, 'atalhos')
// O app leva um núcleo por grupo de jogos: menos código na memória do relógio. shared/core.js, completo, é o das ferramentas
if (!FAMILY && !DEST) for (const f in OF) execFileSync(process.execPath, [fileURLToPath(import.meta.url), '--familia=' + f], { stdio: 'inherit' })
