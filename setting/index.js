// Página do app no CELULAR (Zepp > relógio > apps > GBW Emulator): adicionar jogos e, no modo desenvolvedor, ver medições.
//
// CUIDADO: esta página roda num ambiente restrito do app Zepp. Só existem os componentes dele
// (View, Text, TextInput, FileInput…) e uma lista curta de recursos: Object, Array, Map, Promise,
// JSON, Math, fetch, Response, timers. NÃO existem document, window, FileReader, atob, Uint8Array
// nem globalThis. Usar um deles deixa a página inteira em branco (aconteceu nas 0.2.0 e 0.2.1).
// Por isso o emulador não pode ser importado aqui. tools/test-app.mjs confere essa regra.
import { lang, setLang } from '../shared/idioma'
import { INCLUDED, PART, VERSION } from '../shared/jogos'
import { t } from '../shared/textos-celular'
import { feel, pct } from '../shared/verdict'
import { GAME_MAX, ZIP_MAX, gamesOf, refused } from '../shared/zip'
import { TOP, PANEL, WAIT, SPOT } from './arte'

const INK = '#17251c', DIM = '#5d6f62', LINE = '#e3e9e0', CARD = '#ffffff', GREEN = '#2f6b43', AMBER = '#8a5a00', RED = '#a3342a'
const DARK = '#141414', ONDARK = '#a7b0a9', PRINT = '#0f548b', PRINTBAD = '#8c1d14' // fundo da página, texto sobre ele e texto sobre o console
const A64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const why = (e) => String((e && e.message) || e)
let store = null, busy = false, asking = ''

const read = (k, or) => { try { return JSON.parse(store.getItem(k) || 'null') || or } catch (e) { return or } }
const write = (k, v) => store.setItem(k, JSON.stringify(v))
/** Mostra uma mensagem. Gravar no armazenamento é o que faz a página se redesenhar. */
const say = (text, bad) => write('aviso', { text, bad: !!bad, n: Date.now(), v: VERSION })
const redraw = () => write('tela', Date.now())
const dev = () => read('dev', 0) === 1
/** Idioma do celular ou, se o Zepp não disser qual é, o do relógio. */
function language() {
  let c = ''
  try { c = navigator.language } catch (e) {}
  setLang(c || read('idioma', ''))
}
/** Guarda o idioma da página, para os avisos escritos pelo lado sem tela. Só em resposta a um toque: gravar redesenha. */
const keepLanguage = () => { if (read('idiomacel', '') !== lang()) write('idiomacel', lang()) }

// ───── receber arquivo ─────
/** Bytes do arquivo escolhido, numa lista comum (aqui não existe Uint8Array para criar). */
async function bytes(file) {
  const all = [], from = new Response(file).body.getReader()
  for (;;) {
    const { done, value } = await from.read()
    if (done) return all
    for (let i = 0; i < value.length; i++) all.push(value[i])
  }
}
function toText(u, from, to) {
  let s = ''
  for (let i = from; i < to; i += 3) {
    const n = (u[i] << 16) | ((i + 1 < to ? u[i + 1] : 0) << 8) | (i + 2 < to ? u[i + 2] : 0)
    s += A64[n >> 18] + A64[(n >> 12) & 63] + (i + 1 < to ? A64[(n >> 6) & 63] : '=') + (i + 2 < to ? A64[n & 63] : '=')
  }
  return s
}
/** Guarda um jogo em pedaços. Sem espaço, desfaz o que gravou. */
async function keep(g) {
  let n = 0
  try {
    for (; n * PART < g.size; n++) {
      const key = 'p/' + g.id + '/' + n, text = toText(g.data, n * PART, Math.min(g.size, (n + 1) * PART))
      store.setItem(key, text)
      const back = store.getItem(key)
      if (!back || back.length !== text.length) throw Error(t('semEspaco'))
      if (n % 8 === 7) { say(t('guardando', g.name, pct((n * PART) / g.size))); await sleep(0) }
    }
  } catch (e) {
    for (; n >= 0; n--) { try { store.removeItem('p/' + g.id + '/' + n) } catch (x) {} }
    throw e
  }
  write('apagar', read('apagar', []).filter((id) => id !== g.id))
  write('jogos', [{ id: g.id, name: g.name, size: g.size, state: 'fila' }].concat(read('jogos', []).filter((x) => x.id !== g.id)))
}
/** Um .gb, ou todos os de um .zip. Devolve false se o app Zepp não deixou ler ou guardar. */
async function add(file) {
  const label = file.name || t('arquivo'), zip = /\.zip$/i.test(label)
  try {
    say(t('lendo', label))
    if (file.size > (zip ? ZIP_MAX : GAME_MAX)) { say(label + ': ' + t(zip ? 'zipGrande' : 'grande'), true); return true }
    const got = gamesOf(await bytes(file), label), fresh = got.good.filter((g) => !read('jogos', []).some((x) => x.id === g.id && x.state !== 'perdido'))
    for (const g of fresh) await keep(g)
    const done = fresh.length > 1 ? t('prontos', fresh.length) : fresh.length ? t('pronto', fresh[0].name) : got.good.length ? t('repetido', got.good[0].name) : ''
    say((done + ' ' + refused(got, done)).trim(), !done)
    return true
  } catch (e) {
    say(t('outroJeito', why(e)))
    return false
  }
}
/** O seletor entrega o arquivo aqui e depois guarda uma cópia, que o lado do celular sem tela sabe ler. */
const chooser = {
  name: '', job: null,
  onChange(file) {
    chooser.name = file && file.name
    busy = true
    keepLanguage()
    chooser.job = add(file || {})
    chooser.job.then(() => { busy = false; redraw() })
  },
  async onSuccess(path) {
    if (await chooser.job) return write('copias', read('copias', []).concat([path]).slice(-20))
    write('arquivos', read('arquivos', []).concat([{ path, name: chooser.name }]).slice(-20))
    say(t('terminar', chooser.name || t('oArquivo')))
  },
  async onError(e) {
    if (await chooser.job) return
    say(t('naoAbriu', why(e)), true)
  },
}
function remove(g) {
  for (let n = 0; n * PART < g.size; n++) store.removeItem('p/' + g.id + '/' + n)
  if (g.state === 'relogio') write('apagar', read('apagar', []).filter((x) => x !== g.id).concat([g.id]))
  asking = ''
  write('jogos', read('jogos', []).filter((x) => x.id !== g.id))
  if (g.path) write('copias', read('copias', []).concat([g.path])) // o lado sem tela apaga a cópia
}

// ───── tela ─────
const text = (value, style) => Text({ style: { display: 'block', color: INK, fontSize: '15px', lineHeight: '1.45', ...style } }, value)
const box = (style, children, onClick) => View(onClick ? { style: { cursor: 'pointer', ...style }, onClick } : { style }, children)
const small = (label, color, onClick) => box({ padding: '10px 0 10px 16px' }, [text(label, { color, fontSize: '14px' })], onClick)
const card = (children) => box({ background: CARD, borderRadius: '20px 20px 48px 20px', padding: '16px 16px 24px', marginBottom: '14px', position: 'relative' }, children)
const picture = (src) => ({ backgroundImage: 'url(' + src + ')', backgroundSize: '100% 100%', backgroundRepeat: 'no-repeat' })
const title = (value) => text(value, { fontWeight: '600', fontSize: '17px' })

function row(g) {
  const where = g.file ? t('vemComApp') : { fila: g.note ? t('falhou', g.note) : t('fila'), relogio: t('noRelogio'), perdido: t('saiu') }[g.state] || ''
  const value = dev() ? g.real || g.guess : 0
  const speed = value ? t(g.real ? 'medido' : 'previsao', pct(value), feel(value)) : ''
  return box({ display: 'flex', alignItems: 'center', padding: '12px 0', borderTop: '1px solid ' + LINE }, [
    box({ flex: '1', minWidth: '0' }, [
      text(g.name, { fontWeight: '600', fontSize: '16px' }),
      speed ? text(speed, { color: value >= 0.8 ? GREEN : value >= 0.5 ? AMBER : RED, fontSize: '14px' }) : null,
      text(where + (g.size ? ' · ' + Math.round(g.size / 1024) + '\u00a0KB' : ''), { color: DIM, fontSize: '13px' }),
    ]),
    g.file ? null : asking === g.id ? small(t('confirmar'), RED, () => remove(g)) : small(t('remover'), DIM, () => { asking = g.id; redraw() }),
  ])
}
/** Chave liga e desliga. O cartão inteiro responde ao toque. */
const toggle = (on) => box({ flex: 'none', width: '52px', height: '32px', borderRadius: '16px', background: on ? GREEN : '#c3ccc5', position: 'relative', marginLeft: '16px' }, [box({ position: 'absolute', top: '3px', left: on ? '23px' : '3px', width: '26px', height: '26px', borderRadius: '13px', background: '#ffffff' }, [])])
/** Primeira linha em destaque, o resto como detalhe. */
function result(r) {
  const l = r.split('\n')
  return box({ borderTop: '1px solid ' + LINE, padding: '10px 0', marginTop: '8px' }, [text(l[0], { fontSize: '15px', fontWeight: '600' })].concat(l.slice(1).map((x) => text(x, { color: DIM, fontSize: '13px' }))))
}
const FILL = { position: 'absolute', top: '0', left: '0', right: '0', bottom: '0' }, MIDDLE = { display: 'flex', alignItems: 'center', justifyContent: 'center' }
/**
 * Escolha de arquivo: o botão que a pessoa vê faz parte da foto (TOP). O componente do Zepp fica por cima,
 * invisível e ampliado, só para receber o toque. Assim tanto faz se ele mostra o nosso conteúdo ou o botão
 * padrão dele. Precisa ficar sempre na mesma posição da página: se mudar de lugar, perde o arquivo escolhido.
 */
function picker() {
  return box({ ...SPOT, position: 'absolute', overflow: 'hidden', borderRadius: '999px', opacity: '0', pointerEvents: busy ? 'none' : 'auto' }, [
    box({ ...FILL, ...MIDDLE, transform: 'scale(5)' }, [
      FileInput({ btnText: 'SELECT FILE .gb', onChange: chooser.onChange, onSuccess: chooser.onSuccess, onError: chooser.onError }, [box({ width: '120px', height: '36px' }, [])]),
    ]),
  ])
}
/** Topo: o console com o cartucho, o botão e, na tampa, a mensagem. A tampa cresce com o texto. */
function head(note) {
  const can = typeof FileInput === 'function', bad = !can || (note && note.bad), line = (value) => text(value, { color: bad ? PRINTBAD : PRINT, lineHeight: '1.6' })
  return box({}, [
    box({ ...picture(TOP), position: 'relative', paddingBottom: '34.75%' }, [
      can ? picker() : null,
      box({ ...picture(WAIT), ...SPOT, ...MIDDLE, position: 'absolute', display: busy || !can ? 'flex' : 'none', pointerEvents: 'none' }, [text(t(can ? 'aguarde' : 'indisponivel'), { color: '#ffffff', fontSize: '16px', fontWeight: '600' })]),
    ]),
    box({ ...picture(PANEL), ...MIDDLE, minHeight: '48px', padding: '10px 13.5% 32px' }, [
      box({}, !can ? [line(t('semSeletor'))] : note ? [line(note.text)] : [line(t('lema')), line(t('aceita'))]),
    ]),
  ])
}
function page() {
  const on = dev(), speeds = read('velocidades', {}), games = read('jogos', []).concat(INCLUDED.map((g) => ({ ...g, real: speeds[g.id] }))), last = read('aviso', null), note = last && last.v === VERSION ? last : null, results = read('medicoes', []), pc = read('pcnota', null)
  return box({ background: DARK, minHeight: '100vh', padding: '18px 16px 40px', boxSizing: 'border-box' }, [
    head(note),
    box({ position: 'relative', marginTop: '-22px' }, [ // os cartões sobem por cima do console
      card([title(t('seusJogos'))].concat(games.map(row))),
      card([
        box({ display: 'flex', alignItems: 'center' }, [
          box({ flex: '1', minWidth: '0' }, [title(t('dev')), text(t('devO'), { color: DIM, fontSize: '14px' })]),
          toggle(on),
        ], () => { keepLanguage(); write('dev', on ? 0 : 1); write('devnota', 1) }),
        read('devnota', 0) ? text(t(on ? 'devSim' : 'devNao'), { color: on ? GREEN : DIM, fontSize: '14px', marginTop: '8px' }) : null,
      ]),
      !on ? null : card([
        title(t('medicoes')),
        results.length
          ? box({}, results.slice(0, 6).map(result).concat([TextInput({ label: t('copiar'), settingsKey: 'resultado', multiline: true, rows: 8 })]))
          : text(t('semMedicao'), { color: DIM, fontSize: '14px' }),
      ]),
      !on ? null : card([
        title(t('doPc')),
        text(t('doPcO'), { color: DIM, fontSize: '14px', margin: '4px 0 8px' }),
        TextInput({ label: t('endereco'), settingsKey: 'pc', placeholder: '192.168.0.10:8777' }),
        pc ? text(pc.text, { color: pc.bad ? RED : GREEN, fontSize: '14px', marginTop: '8px' }) : null,
      ]),
    ]),
    text(t('direito'), { color: ONDARK, fontSize: '13px', marginBottom: '12px' }),
    text('GBW Emulator ' + VERSION, { color: ONDARK, fontSize: '12px', textAlign: 'center' }),
  ])
}

AppSettingsPage({
  build(props) {
    store = props.settingsStorage
    try { language(); return page() } catch (e) { return Text({}, 'GBW Emulator ' + VERSION + ', ' + t('erroPagina', why(e))) } // nunca em branco
  },
})
