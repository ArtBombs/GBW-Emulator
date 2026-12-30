// Tira o .zpk de dentro do .zab que o `zeus build` gera, pronto para hospedar e virar QR.
// Uso: node tools/extrair-zpk.mjs            (pega o .zab mais novo da pasta dist)
// O zeus build gera pacotes de loja ("production"), que o app Zepp não instala por QR. Aqui eles saem em modo de teste ("preview").
// O nome de cada .zpk termina com o chip e a tela, por exemplo NXP-480x480 (Balance).
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { deflateRawSync, inflateRawSync } from 'node:zlib'
import { crc } from '../shared/jogos.js'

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
/** Copia um ZIP trocando o conteúdo de alguns arquivos: change(nome, ler) devolve o conteúdo novo ou nada. O resto passa sem mexer. */
function rewrite(b, change) {
  let e = b.length - 22
  while (e >= 0 && b.readUInt32LE(e) !== 0x06054b50) e--
  const files = entries(b), body = [], index = []
  let at = 0, p = b.readUInt32LE(e + 16)
  for (const [name, get] of files) {
    const nl = b.readUInt16LE(p + 28), size = p + 46 + nl + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32), old = b.readUInt32LE(p + 42)
    const head = Buffer.from(b.subarray(p, size)), from = old + 30 + b.readUInt16LE(old + 26) + b.readUInt16LE(old + 28)
    let data = b.subarray(from, from + b.readUInt32LE(p + 20))
    const fresh = change(name, get)
    if (fresh) {
      data = deflateRawSync(fresh, { level: 9 })
      head.writeUInt16LE(8, 10); head.writeUInt32LE(parseInt(crc(fresh), 16), 16); head.writeUInt32LE(data.length, 20); head.writeUInt32LE(fresh.length, 24)
    }
    head.writeUInt16LE(b.readUInt16LE(p + 8) & ~8, 8) // os tamanhos vão no começo de cada arquivo, não depois dele
    head.writeUInt32LE(at, 42)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0); head.copy(local, 4, 6, 30); local.writeUInt16LE(0, 28)
    body.push(local, head.subarray(46, 46 + nl), data); index.push(head)
    at += 30 + nl + data.length; p = size
  }
  const end = Buffer.alloc(22), dir = Buffer.concat(index)
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16)
  return Buffer.concat([...body, dir, end])
}
/** O modo fica no app.json de cada .zip de dentro do .zpk (relógio e celular). */
function preview(zpk) {
  let n = 0
  const out = rewrite(zpk, (part, get) => part.endsWith('.zip') && rewrite(get(), (file, read) => {
    if (file !== 'app.json') return
    const app = JSON.parse(read())
    if (!app.packageInfo) throw Error('app.json sem packageInfo: o formato do zeus mudou')
    app.packageInfo.mode = 'preview'; app.packageInfo.timeStamp = Math.floor(Date.now() / 1000); n++
    return Buffer.from(JSON.stringify(app))
  }))
  if (!n) throw Error('nenhum app.json no pacote: o formato do zeus mudou')
  return out
}
const { version, name } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)))
const all = entries(b), found = all.filter(([n]) => n.endsWith('.zpk'))
if (!found.length) { console.log('Não há .zpk dentro de', zab); process.exit(1) }
// O zeus faz um .zpk para cada par de chip e tela. Cada relógio só instala o dele, então cada .zpk precisa do seu próprio QR.
let kinds = {}
try { for (const z of JSON.parse(all.find(([n]) => n === 'manifest.json')[1]()).zpks) kinds[z.name] = z.platforms.map((p) => p.cpuPlatform + '-' + p.screenResolution).join('_') } catch (e) { console.log('Sem manifesto: não dá para dizer de que relógio é cada .zpk') }
found.forEach(([n, get], i) => {
  const data = preview(get()), kind = kinds[n] || String(i + 1), file = new URL(name + '-' + version + '-' + kind + '.zpk', dist)
  writeFileSync(file, data)
  console.log(decodeURIComponent(file.pathname.split('/').pop()), Math.round(data.length / 1024) + ' KB, contém', entries(data).map((x) => x[0]).join(', '))
})
console.log('\nTodos em modo de teste (preview), prontos para QR. Para a loja da Zepp, envie o .zab.')
if (found.length === 1) console.log('Só um relógio neste pacote. O zeus preview empacota apenas o escolhido; para todos, rode: zeus build')
