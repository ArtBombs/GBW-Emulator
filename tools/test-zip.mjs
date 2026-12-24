// Confere a leitura de .zip de shared/zip.js, que a página do celular usa. Uso: node tools/test-zip.mjs [pasta com .zip seus]
import { readFileSync, readdirSync } from 'node:fs'
import { constants } from 'node:zlib'
import { setLang } from '../shared/idioma.js'
import { gamesOf, isZip, unzip } from '../shared/zip.js'
import { zip } from './fazer-zip.mjs'

let bad = 0
const check = (n, ok, x = '') => { console.log(ok ? 'ok   ' : 'FALHA', n, x); if (!ok) bad++ }
const raw = (n) => readFileSync(new URL('../assets/raw/' + n + '.bin', import.meta.url)), A = raw('adjustris'), D = raw('dunas')
const same = (a, b) => Buffer.from(a).equals(b), text = Buffer.from('leia-me '.repeat(500))
setLang('pt')
for (const [n, o] of [['guardado', { guardar: 1 }], ['comprimido', {}], ['rápido', { zlib: { level: 1 } }], ['máximo', { zlib: { level: 9 } }], ['códigos fixos', { zlib: { strategy: constants.Z_FIXED } }], ['só Huffman', { zlib: { strategy: constants.Z_HUFFMAN_ONLY } }], ['nível 0', { zlib: { level: 0 } }], ['com extra', { extra: 28 }]]) {
  const u = zip([['pasta/', Buffer.alloc(0), { guardar: 1 }], ['pasta/leia-me.txt', text, o], ['pasta/Adjustris (World).gb', A, o], ['Dunas.GBC', D, o], ['__MACOSX/._Dunas.gb', text, o]], 'comentário no fim'), l = unzip([...u])
  check('zip ' + n, l.length === 2 && l[0].name === 'Adjustris (World).gb' && same(l[0].data, A) && same(l[1].data, D))
}
{ // 1 MB com texto repetido e ruído: distâncias longas e blocos de todo tipo
  const big = Buffer.alloc(0x100000); let x = 1
  for (let i = 0; i < big.length; i++) { x = Math.imul(x, 1103515245) + 12345 | 0; big[i] = i % 70000 < 30000 ? (x >>> 16) & (i >> 14 & 1 ? 255 : 15) : big[i - 29999 + (i & 1)] }
  const t0 = performance.now(), l = unzip([...zip([['g.gb', big]])]); check('1 MB', same(l[0].data, big), Math.round(performance.now() - t0) + ' ms aqui')
}
const why = (u, n = 'x.zip') => gamesOf([...u], n).bad.join(' ')
check('sem jogo dentro', why(zip([['a.txt', text]])) === 'x.zip: Não há nenhum .gb dentro do ZIP.', why(zip([['a.txt', text]])))
check('vazio', /nenhum \.gb/.test(why(zip([])))); check('com senha', /senha/.test(why(zip([['a.gb', A, { senha: 1 }]]))))
check('estragado', /corrompido/.test(why(zip([['a.gb', A, { cortar: 1 }]])))); check('cortado', /corrompido/.test(why(zip([['a.gb', A]]).subarray(0, 3000))))
check('jogo maior que 1 MB', /Maior que 1 MB/.test(why(zip([['a.gb', Buffer.alloc(0x100001)]]))))
check('7z', /7z ou RAR/.test(why(Buffer.concat([Buffer.from('377abcaf271c', 'hex'), text]), 'x.7z'))); check('RAR', /7z ou RAR/.test(why(Buffer.concat([Buffer.from('Rar!\x1a\x07'), text]), 'x.rar')))
{ const r = gamesOf([...zip([['a.gb', A], ['copia.gb', A], ['ruim.gb', text], ['Dunas_2.gb', D]])], 'x.zip'); check('vários: aceita os bons, junta os iguais e explica o ruim', r.good.length === 2 && r.good[1].name === 'Dunas 2' && r.good[1].at === 3 && r.bad.length === 1, r.bad[0]) }
{ let odd = 0, z = zip([['a.gb', D], ['b.gb', A]]); for (let i = 0; i < 400; i++) { const u = Buffer.from(z); u[(i * 7919) % u.length] ^= 1 + (i % 255); try { const r = gamesOf([...u], 'x.zip'); for (const g of r.good) if (!same(g.data, A) && !same(g.data, D)) odd++ } catch (e) { odd++ } } check('400 estragos: nunca aceita jogo errado nem dá erro solto', odd === 0, odd) }
if (process.argv[2]) for (const f of readdirSync(process.argv[2]).filter((f) => /\.zip$/i.test(f))) { const u = readFileSync(process.argv[2] + '/' + f), r = isZip(u) ? gamesOf(u, f) : { good: [], bad: ['não é ZIP'] }; console.log(f, r.good.map((g) => g.name + ' ' + g.size).join(', '), r.bad.join(' ')) }
process.exit(bad ? 1 : 0)
