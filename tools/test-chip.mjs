// Confere as imagens que o app grava para cada família de chip: a mesma figura, no formato que o zeus usa para aquele relógio.
// As sondas em tools/sondas/ foram convertidas pelo próprio conversor do zeus. Uso: node tools/test-chip.mjs [jogo.gb]
import { build } from 'esbuild'
import { readFileSync } from 'node:fs'
import { color, pixels } from './ler-tga.mjs'

let bad = 0
const check = (n, ok, x = '') => { console.log(ok ? 'ok   ' : 'FALHA', n, x); if (!ok) bad++ }
const root = new URL('..', import.meta.url).pathname
const code = (await build({ stdin: { contents: "export * as core from './shared/nucleo/geral.js'; export { createVideo } from './shared/video'; export { colors } from './shared/cores'; export * from './shared/tga'", resolveDir: root }, bundle: true, write: false, format: 'esm' })).outputFiles[0].text
const fresh = (n) => import('data:text/javascript;base64,' + Buffer.from(code + '\n//' + n).toString('base64'))
const file = process.argv[2] || root + 'assets/raw/adjustris.bin', rom = new Uint8Array(readFileSync(file)), probe = (f) => new Uint8Array(readFileSync(root + 'tools/sondas/' + f + '.tga'))

async function run(family) {
  const m = await fresh(family), { core } = m, out = []
  check(family + ': reconhecido pela sonda', m.learnChip(probe(family)) && m.chipName() === family, m.chipName())
  core.load(rom)
  const c = m.colors(core), put = (b) => { out.push(Buffer.from(new Uint8Array(b.slice ? b.slice(0) : b))); return 'x' + out.length }, no = () => {}
  const io = { patches: [[4, 6], [8, 8], [10, 16]], scale: 2, spare: 3, shades: c.bg, objects: c.obj, scene: c.scene, savePatch: put, patch: no, dropPatch: no, saveBg: put, saveWin: put, scroll: no, saveBands: put, bands: no, window: no, saveSprite: (b, n) => put(b.slice(0, n)), dropSprite: no, source: no, move: no, show: no }
  const v = m.createVideo(io, core)
  for (let i = 0; i < 1500; i++) { core.setKeys(i % 60 < 6 ? (i % 180 < 60 ? 128 : 16) : 0); core.runFrame(); if (i % 3 === 0) v.present() }
  return out
}
const all = {}
for (const f of ['NXP', 'ZPS', 'ZPS002', 'DIALOG']) { const m = await fresh('cor' + f), b = Buffer.alloc(1088); m.learnChip(probe(f)); for (let i = 0; i < 256; i++) m.setColor(b, i, i, 255 - i, (i * 7) & 255); let odd = 0; for (let i = 0; i < 256; i++) if (color(b, f, i).join() !== [i, 255 - i, (i * 7) & 255, 255].join()) odd++; check(f + ': as 256 cores no lugar certo', odd === 0, odd) }
for (const f of ['NXP', 'ZPS', 'ZPS002', 'DIALOG']) all[f] = await run(f)
const base = all.NXP.map((b) => pixels(b, 'NXP').out)
for (const f of ['ZPS', 'ZPS002', 'DIALOG']) {
  let odd = 0
  all[f].forEach((b, i) => { if (!pixels(b, f).out.equals(base[i])) odd++ })
  check(f + ': as mesmas figuras do Balance', all[f].length === base.length && base.length > 5 && odd === 0, base.length + ' imagens, ' + odd + ' diferentes')
  check(f + ': byte 26 como o zeus grava', all[f].every((b) => b[26] === probe(f)[26]))
}
check('formato do Balance e do ZPS só diferem no byte 26', all.ZPS.every((b, i) => { const a = Buffer.from(all.NXP[i]); a[26] = 1; return a.equals(b) }))
{ const m = await fresh('x'); check('sonda ausente ou estranha: fica o do Balance', !m.learnChip(null) && !m.learnChip(new Uint8Array(2000)) && !m.learnChip(new Uint8Array(readFileSync(root + 'assets/gt.r/sonda.png'))) && m.chipName() === 'NXP') }
process.exit(bad ? 1 : 0)
