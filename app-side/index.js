// Lado do CELULAR, sem tela: entrega ao relógio os jogos que a página de configurações guardou
// ou, no modo desenvolvedor, os marcados no computador. Só nesse modo o relógio manda as medições das partidas, e elas ficam guardadas aqui. Os jogos ficam só no seu celular e no seu relógio.
import { BaseSideService, settingsLib } from '@zeppos/zml/base-side'
import { setLang } from '../shared/idioma'
import { PART, VERSION, check } from '../shared/jogos'
import { t } from '../shared/textos-celular'
import { toText } from '../shared/verdict'
import { gamesOf, isZip, refused, unzip } from '../shared/zip'

const read = (k, or) => { try { return JSON.parse(settingsLib.getItem(k) || 'null') || or } catch (e) { return or } }
const write = (k, v) => settingsLib.setItem(k, JSON.stringify(v))
const D = {}
'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'.split('').forEach((c, i) => (D[c] = i))
/** Texto base64 -> bytes, a partir de `at` do destino. */
function decode(s, out, at) {
  for (let i = 0; i < s.length; i += 4) {
    const n = (D[s[i]] << 18) | (D[s[i + 1]] << 12) | ((D[s[i + 2]] || 0) << 6) | (D[s[i + 3]] || 0)
    out[at++] = n >> 16
    if (s[i + 2] !== '=') out[at++] = (n >> 8) & 255
    if (s[i + 3] !== '=') out[at++] = n & 255
  }
  return at
}

// ───── computador na mesma rede (tools/enviar-jogos.mjs) ─────
const BLOCK = 65536
let block = { id: '', at: -1, bytes: null }
/** O endereço como a pessoa digitou, sem http://, aspas, espaços ou barra no fim. */
function computer() {
  const s = String(settingsLib.getItem('pc') || '').replace(/["'\s]/g, '').replace(/^https?:\/\//i, '').replace(/\/.*$/, '')
  return s && s.indexOf(':') < 0 ? s + ':8777' : s
}
async function ask(path, ms) {
  const late = new Promise((ok, no) => setTimeout(() => no(Error(t('semResposta'))), ms))
  const res = await Promise.race([fetch({ url: 'http://' + computer() + path, method: 'GET' }), late])
  return typeof res.body === 'string' ? JSON.parse(res.body) : res.body
}
/** Junta à fila os jogos marcados no computador. Se falhar, devolve 'semPc'. */
async function fromComputer(mine) {
  if (!read('dev', 0)) { const all = read('jogos', []), rest = all.filter((g) => !(g.pc && g.state === 'fila')); if (rest.length < all.length) write('jogos', rest); return '' }
  if (!computer()) return ''
  try {
    const got = await ask('/lista', 6000)
    if (!got || got.app !== 'gbw-emulator') throw Error(t('naoE'))
    const have = read('jogos', []).filter((g) => !(g.pc && g.state === 'fila'))
    const fresh = got.games.filter((g) => mine.indexOf(g.id) < 0).map((g) => ({ ...g, state: 'fila', pc: 1 }))
    write('jogos', fresh.concat(have.filter((g) => !fresh.some((x) => x.id === g.id))))
    write('pcnota', { text: got.games.length ? t('pcFila', got.games.length) : t('pcNada') })
    return ''
  } catch (e) {
    const why = String((e && e.message) || e)
    write('jogos', read('jogos', []).filter((g) => !(g.pc && g.state === 'fila'))) // sem o computador não há de onde tirar
    write('pcnota', { bad: 1, text: t('pcFalhou', computer(), why) })
    return 'semPc' // o relógio mostra no idioma dele
  }
}
async function computerPart(g, at) {
  const from = at - (at % BLOCK)
  if (block.id !== g.id || block.at !== from) {
    const got = await ask('/parte?id=' + g.id + '&at=' + from, 9000), bytes = new Uint8Array(BLOCK + 4)
    block = { id: g.id, at: from, bytes: bytes.subarray(0, decode(got.d, bytes, 0)) }
  }
  return pack(block.bytes.subarray(at - from, at - from + PART))
}
// ───── cópia que o seletor do celular guardou, usada quando a página não conseguiu ler o arquivo ─────
let held = { path: '', bytes: null }
function toBytes(x) {
  if (typeof x === 'string') { const s = x.replace(/^data:[^,]*,/, '').replace(/\s/g, ''), u = new Uint8Array(((s.length * 3) >> 2) + 4); return u.subarray(0, decode(s, u, 0)) }
  if (x && x.buffer) return new Uint8Array(x.buffer, x.byteOffset || 0, x.byteLength)
  if (x && x.byteLength != null) return new Uint8Array(x)
  if (x && (x.data || x.value)) return toBytes(x.data || x.value)
  throw Error(t('formato'))
}
/** Bytes do arquivo guardado ou, se `at` vier, do jogo que está nessa posição do ZIP. */
async function open(path, at) {
  if (held.path !== path || held.at !== at) {
    const u = toBytes(await fs.readFile(path))
    held = { path, at, bytes: at == null ? u : Uint8Array.from(unzip(u)[at].data) }
  }
  return held.bytes
}
/** Apaga a cópia, a não ser que outro jogo do mesmo ZIP ainda precise dela. */
function drop(path) {
  if (read('jogos', []).some((g) => g.path === path && g.state === 'fila')) return
  if (held.path === path) held = { path: '', bytes: null }
  try { Promise.resolve(fs.removeFile(path)).catch(() => {}) } catch (e) {}
}
async function fromCopies() {
  for (const path of read('copias', [])) drop(path)
  write('copias', [])
  const files = read('arquivos', [])
  if (!files.length) return
  write('arquivos', [])
  for (const f of files) {
    let got = { good: [], bad: [] }, zip = false
    try { const u = await open(f.path); zip = isZip(u); got = gamesOf(u, f.name || t('arquivo')) } catch (e) { got.bad.push(t('naoLeu', String((e && e.message) || e))) }
    const had = read('jogos', []), good = got.good.filter((g) => !had.some((x) => x.id === g.id && x.state !== 'perdido'))
    write('jogos', good.map(({ id, name, size, at }) => ({ id, name, size, state: 'fila', path: f.path, ...(zip ? { at } : {}) })).concat(had.filter((x) => !good.some((g) => g.id === x.id))))
    const text = good.length > 1 ? t('naFilaN', good.length) : good.length ? t('naFila', good[0].name) : got.good.length ? t('repetido', got.good[0].name) : ''
    write('aviso', { text: (text + ' ' + refused(got, text)).trim(), bad: !text, n: Date.now(), v: VERSION })
    drop(f.path)
  }
}
/** Pedaço para o relógio: 4 bytes de conferência e os dados. */
function pack(data) {
  const u = Buffer.alloc(4 + data.length)
  u.set(data, 4)
  const sum = check(u, 4, u.length)
  u[0] = sum & 255; u[1] = (sum >> 8) & 255; u[2] = (sum >> 16) & 255; u[3] = (sum >> 24) & 255
  return u
}

function setState(id, state, note) {
  write('jogos', read('jogos', []).map((g) => (g.id === id ? { ...g, state, note: note || '' } : g)))
}
function dropParts(id, size) { for (let n = 0; n * PART < size; n++) settingsLib.removeItem('p/' + id + '/' + n) }

AppSideService(
  BaseSideService({
    onInit() {},
    onDestroy() {},
    async onRequest(req, reply) {
      const p = req.params || {}
      if (p.lang) write('idioma', p.lang)
      setLang(read('idiomacel', '') || read('idioma', '')) // o da página do celular, se ela já foi usada
      try {
        if (req.method === 'ola') return reply(null, { dev: read('dev', 0) ? 1 : 0 }) // sem esperar nada: o relógio decide se manda as medições
        if (req.method === 'medicoes') { this.keep(p.sessions || []); return reply(null, { ok: 1 }) }
        if (req.method === 'lista') { await fromCopies(); const note = await fromComputer(p.mine); return reply(null, { ...this.list(p), note }) }
        if (req.method === 'parte') return reply(null, await this.part(p))
        if (req.method === 'recebido') {
          const g = read('jogos', []).filter((x) => x.id === p.id)[0]
          setState(p.id, 'relogio')
          if (g && g.pc) ask('/entregue?id=' + g.id, 5000).catch(() => {})
          else if (g && g.path) drop(g.path)
          else if (g) dropParts(g.id, g.size) // o relógio já tem; libera espaço no app Zepp
          return reply(null, { ok: 1 })
        }
        if (req.method === 'falhou') { setState(p.id, 'fila', p.error); return reply(null, { ok: 1 }) }
      } catch (e) { reply(req.method === 'parte' ? null : { message: String((e && e.message) || e) }, req.method === 'parte' ? Buffer.alloc(0) : undefined) }
    },
    /** Guarda as medições para a página. Se a resposta se perder, o relógio manda de novo: não repete a mesma. */
    keep(sessions) {
      const old = read('medicoes', []), all = sessions.map(toText).filter((x) => old.indexOf(x) < 0).reverse().concat(old).slice(0, 30), by = {}
      write('medicoes', all)
      settingsLib.setItem('resultado', all.join('\n\n'))
      for (const s of sessions) by[s.id] = s.speed
      write('velocidades', { ...read('velocidades', {}), ...by }) // os jogos do pacote não ficam na lista 'jogos'
      write('jogos', read('jogos', []).map((g) => (by[g.id] ? { ...g, real: by[g.id] } : g)))
    },
    list(p) {
      // some da fila de remoção o que o relógio já não tem
      const remove = read('apagar', []).filter((id) => p.mine.indexOf(id) >= 0)
      write('apagar', remove)
      // o relógio é quem sabe o que tem: um jogo dado como entregue e ausente lá foi apagado
      const games = read('jogos', []).map((g) => (p.mine.indexOf(g.id) >= 0 ? { ...g, state: 'relogio' } : g.state === 'relogio' ? { ...g, state: 'perdido' } : g))
      // e o que ele tem e a página não conhece volta para a lista, por exemplo depois de reinstalar o app no celular
      for (const g of p.have || []) if (remove.indexOf(g.id) < 0 && !games.some((x) => x.id === g.id)) games.push({ id: g.id, name: g.name, size: g.size, state: 'relogio' })
      write('jogos', games)
      write('visto', Date.now())
      const names = {} // o relógio que perdeu a lista só sabe o título do cabeçalho
      for (const g of games) if (p.mine.indexOf(g.id) >= 0) names[g.id] = g.name
      return { remove, names, games: games.filter((g) => g.state === 'fila').map((g) => ({ id: g.id, name: g.name, size: g.size })) }
    },
    async part(p) {
      const g = read('jogos', []).filter((x) => x.id === p.id)[0]
      if (g && g.pc) return computerPart(g, p.at)
      if (g && g.path) return pack((await open(g.path, g.at)).subarray(p.at, p.at + PART))
      const s = settingsLib.getItem('p/' + p.id + '/' + p.at / PART)
      if (!s) return Buffer.alloc(0)
      const u = new Uint8Array(PART + 4)
      return pack(u.subarray(0, decode(s, u, 0)))
    },
  }),
)
