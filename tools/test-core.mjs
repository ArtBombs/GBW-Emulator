// Confere o núcleo com as ROMs públicas de teste do Blargg, que não vêm no projeto.
// Uso: RETRO_TESTS=/pasta/gb-test-roms node tools/test-core.mjs
import { existsSync, readFileSync } from 'node:fs'
import * as gb from '../shared/core.js'
import { EXPECTED, TOTAL, script } from './roteiro.mjs'

let bad = 0
const check = (n, ok, x = '') => { console.log(ok ? 'ok   ' : 'FALHA', n, x); if (!ok) bad++ }
const dir = process.env.RETRO_TESTS
for (const f of ['cpu_instrs/cpu_instrs.gb', 'instr_timing/instr_timing.gb']) {
  const p = dir && dir + '/' + f
  if (!p || !existsSync(p)) { console.log('pulei', f, '(defina RETRO_TESTS)'); continue }
  let out = ''
  gb.load(new Uint8Array(readFileSync(p)))
  gb.setSerial((c) => (out += String.fromCharCode(c)))
  for (let i = 0; i < 4200 && !/Passed|Failed/.test(out); i++) gb.runFrame()
  gb.setSerial(null)
  check(f, /Passed/.test(out), out.trim().split('\n').pop())
}
{ // pilha sobre os registradores de tela, na linha 50: dois PUSH trocam rolagem e LCDC de uma vez (Mortal Kombat 3 separa assim o placar da luta)
  const rom = new Uint8Array(0x8000), put = (at, h) => h.split(' ').forEach((b, i) => (rom[at + i] = parseInt(b, 16)))
  put(0x100, 'c3 50 01')
  put(0x150, 'f3 f0 44 fe 90 20 fa af e0 43 e0 42 3e 91 e0 40') // espera a linha 144 e põe os valores do topo
  put(0x160, 'f0 44 fe 32 20 fa 31 44 ff 11 15 28 d5 21 87 40 e5 31 fe ff c3 51 01') // linha 50: SP = FF44, PUSH DE, PUSH HL
  gb.load(rom)
  let ok = 0
  for (let i = 0; i < 6; i++) { gb.runFrame(); const s = gb.seg; if (i > 1 && gb.V.segN === 2 && s[0] === 0 && s[1] === 0x91 && s[3] === 0 && (s[7] === 50 || s[7] === 51) && s[8] === 0x87 && s[9] === 0x15 && s[10] === 0x28) ok++ }
  check('PUSH sobre os registradores de tela abre um trecho novo', ok >= 3, ok + ' quadros, ' + [...gb.seg.subarray(0, gb.V.segN * 7)].join(' '))
}
gb.load(new Uint8Array(readFileSync(new URL('../assets/raw/adjustris.bin', import.meta.url))))
for (let f = 0; f < TOTAL; f++) { gb.setKeys(script(f)); gb.runFrame() }
check('assinatura do roteiro', gb.hash() === EXPECTED, gb.hash())
// Cada função combinada precisa dar o mesmo resultado que as instruções dela, uma por uma,
// partindo de valores sorteados: registradores, memória e tempo.
{
  const src = readFileSync(new URL('../shared/core.js', import.meta.url), 'utf8') + `
export const T = {
  run(i) { F[i]() }, idx: (n) => IDX[n], best: (p) => choose(p),
  get: () => [A, B, C, D, E, H, L, SP, PC, Z === 0, HN & 528, CY, IME, eiDelay, halted, asleep, cyc],
  set(v) { [A, B, C, D, E, H, L, SP, PC, Z, HN, CY, IME] = v; eiDelay = halted = asleep = 0; cyc = 5000; limit = 9000; KIND.clear() },
}`
  const { T, M, load } = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'))
  const list = JSON.parse(readFileSync(new URL('./sequencias.json', import.meta.url), 'utf8')).sequencias
  const VAR = { e0h: 0xe0, f0h: 0xf0, eaw: 0xea, faw: 0xfa, '18j': 0x18, '20j': 0x20, '28j': 0x28, '30j': 0x30, '38j': 0x38 }, SLOT = ['e0h', 'f0h', 'eaw', 'faw', '18j', '20j', '28j', '30j', '38j']
  const LEN = (o) => (o < 0x40 ? ((o & 7) === 6 || ((o & 7) === 0 && o >= 0x10) ? 2 : (o & 15) === 1 || o === 8 ? 3 : 1) : o < 0xc0 ? 1 : o === 0xcb || (o & 7) === 6 || (o & 0xe7) === 0xe0 && o !== 0xe2 ? 2 : [0xc2, 0xc3, 0xc4, 0xca, 0xcc, 0xcd, 0xd2, 0xd4, 0xda, 0xdc, 0xea, 0xfa, 0x01].includes(o) ? 3 : 1)
  let seed = 7, wrong = [], tries = 0
  const rnd = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n }
  load(new Uint8Array(0x8000))
  for (const q of list) {
    const names = q.split(' ')
    let hits = 0
    for (let t = 0; t < 300 && hits < 60; t++) {
      const code = [], at = []
      for (const n of names) {
        at.push(code.length)
        if (n.startsWith('cb') && n.length === 4) { code.push(0xcb, parseInt(n.slice(2), 16)); continue }
        const o = VAR[n] ?? parseInt(n, 16)
        code.push(o)
        const k = LEN(o)
        if (n === 'e0h' || n === 'f0h') code.push(0x80 + rnd(0x7f))
        else if (o === 0xe0 || o === 0xf0) code.push([0, 1, 0x42, 0x47, 0x0f, 0x10, 0x44, 0x04][rnd(8)])
        else if (n === 'eaw' || n === 'faw') code.push(rnd(256), 0xc0 + rnd(0x20))
        else if (o === 0xea || o === 0xfa) code.push(rnd(256), rnd(3) ? 0xa0 + rnd(0x20) : 0x98)
        else if (n.endsWith('j') && n.length === 3) code.push(rnd(0x80))
        else if (o < 0x40 && (o & 7) === 0 && o >= 0x18) code.push(0x80 + rnd(0x70))
        else for (let i = 1; i < k; i++) code.push(rnd(256))
      }
      const base = 0x1000, rom = new Uint8Array(0x200); for (let i = 0; i < 0x200; i++) rom[i] = rnd(256)
      M.set(rom, base - 0x100); M.set(code, base); M[base + code.length] = 0xd3 // instrução que não existe: impede casar com uma sequência mais longa
      for (let i = 0x8000; i < 0xe000; i += 1 + rnd(9)) M[i] = rnd(256)
      const hl = 0xc000 + rnd(0x1f00), de = 0xc000 + rnd(0x1f00), bc = 0xc000 + rnd(0x1f00), a = rnd(256), z = rnd(2), state = [a, bc >> 8, bc & 255, de >> 8, de & 255, hl >> 8, hl & 255, 0xc100 + rnd(0x1e00), base, z, rnd(4) * 16 & 16 | (rnd(2) << 9), rnd(2), 1]
      T.set(state)
      const fn = T.best(base) // a função que o app escolheria para este trecho
      const start = M.slice()
      T.run(fn); const x = T.get(), mx = M.slice()
      M.set(start); T.set(state)
      let n = 0
      while (n < names.length && T.get()[8] !== x[8] || n === 0) { const s = names[n], v = SLOT.indexOf(s); T.run(T.idx(v >= 0 ? 512 + v : s.startsWith('cb') && s.length === 4 ? 256 + parseInt(s.slice(2), 16) : parseInt(s, 16))); n++; if (n >= names.length) break }
      const y = T.get(); tries++; hits++
      if (x.join() !== y.join() || mx.some((v, i) => v !== M[i])) { if (!wrong.some((w) => w[0] === q)) wrong.push([q, x.join(), y.join()]) }
      M.set(start)
    }
  }
  check('funções combinadas iguais às instruções separadas', !wrong.length, wrong.length ? JSON.stringify(wrong.slice(0, 3)) + ' ' + wrong.length : list.length + ' funções, ' + tries + ' sorteios')
}
// O zeus põe a página dentro de um bloco with. Ali, var fora de função vira uma busca lenta a
// cada uso (foi o que travou a 0.1.0), então nenhum arquivo do relógio pode ter um.
for (const f of ['shared/core.js', ...['geral', 'pk', 'ml', 'tt', 'to'].map((n) => `shared/nucleo/${n}.js`), 'shared/video.js', 'shared/tga.js', 'shared/cores.js', 'utils/partida.js', 'shared/verdict.js', 'shared/jogos.js', 'shared/previsao.js', 'utils/stage.js', 'utils/runner.js', 'utils/ui.js', 'utils/library.js', 'page/index.js', 'page/game.js']) {
  const hit = readFileSync(new URL('../' + f, import.meta.url), 'utf8').match(/^(export )?var .*$/m)
  check('sem var fora de função em ' + f, !hit, hit ? hit[0].slice(0, 60) : '')
}
process.exit(bad ? 1 : 0)
