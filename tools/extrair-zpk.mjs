// Tira o .zpk de dentro do .zab que o `zeus build` gera, pronto para hospedar e virar QR.
// Uso: node tools/extrair-zpk.mjs            (pega o .zab mais novo da pasta dist)
// O nome de cada .zpk termina com o chip e a tela, por exemplo NXP-480x480 (Balance).
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { inflateRawSync } from 'node:zlib'

const dist = new URL('../dist/', import.meta.url)
let zabs = []
try { zabs = readdirSync(dist).filter((f) => f.endsWith('.zab')) } catch (e) {}
const zab = process.argv[2] || zabs.map((f) => [statSync(new URL(f, dist)).mtimeMs, f]).sort((a, b) => b[0] - a[0]).map((x) => x[1])[0]
if (!zab) { console.log('Nenhum .zab em dist. Rode antes: zeus build'); process.exit(1) }
const b = readFileSync(process.argv[2] ? zab : new URL(zab, dist))
/** Lista os arquivos de um ZIP pelo índice do fim. */
function entries(b) {
  let e = b.length - 22
  while (e >= 0 && b.readUInt32LE(e) !== 0x06054b50) e--
  if (e < 0) throw Error('arquivo ZIP inválido')
  const out = []
  for (let n = b.readUInt16LE(e + 10), p = b.readUInt32LE(e + 16); n > 0; n--) {
    const size = b.readUInt32LE(p + 20), nl = b.readUInt16LE(p + 28), at = b.readUInt32LE(p + 42), from = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28)
    const raw = b.subarray(from, from + size)
    out.push([b.toString('utf8', p + 46, p + 46 + nl), () => (b.readUInt16LE(at + 8) === 8 ? inflateRawSync(raw) : raw)])
    p += 46 + nl + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32)
  }
  return out
}
const { version, name } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)))
const all = entries(b), found = all.filter(([n]) => n.endsWith('.zpk'))
if (!found.length) { console.log('Não há .zpk dentro de', zab); process.exit(1) }
// O zeus faz um .zpk para cada par de chip e tela. Cada relógio só instala o dele, então cada .zpk precisa do seu próprio QR.
let kinds = {}
try { for (const z of JSON.parse(all.find(([n]) => n === 'manifest.json')[1]()).zpks) kinds[z.name] = z.platforms.map((p) => p.cpuPlatform + '-' + p.screenResolution).join('_') } catch (e) { console.log('Sem manifesto: não dá para dizer de que relógio é cada .zpk') }
found.forEach(([n, get], i) => {
  const data = get(), kind = kinds[n] || String(i + 1), file = new URL(name + '-' + version + '-' + kind + '.zpk', dist)
  writeFileSync(file, data)
  console.log(decodeURIComponent(file.pathname.split('/').pop()), Math.round(data.length / 1024) + ' KB, contém', entries(data).map((x) => x[0]).join(', '))
})
if (found.length === 1) console.log('\nSó um relógio neste pacote. O zeus preview empacota apenas o escolhido; para todos, rode: zeus build')
