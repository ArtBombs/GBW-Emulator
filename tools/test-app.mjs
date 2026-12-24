// Roda o app inteiro no computador, com relógio, celular e Bluetooth simulados.
// Serve para achar erro de lógica. NÃO mede nada do relógio de verdade.
// Uso: node tools/test-app.mjs [jogo=arquivo.gb] [pc=pasta] [copia=1..5] [tela=1] [estilo=1] [controle=1] [cores=1] [lento=ms por quadro] [tela_ms=ms por imagem] [phone=nao] [lingua=en] [chip=ZPS] [largura=466] [quadrado=1] [toques=4] [jogar=segundos] [out=pasta]
import { build } from 'esbuild'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { zip } from './fazer-zip.mjs'
import { color } from './ler-tga.mjs'
import * as english from './traduzir-de-volta.mjs'
const root = new URL('..', import.meta.url).pathname
const arg = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')))
const LAT = 35, KBS = 40, OUT = arg.out || '', PHONE = arg.phone !== 'nao', SLOW = +(arg.lento || 0)
let bad = 0
const check = (n, ok, x = '') => { console.log(ok ? 'ok   ' : 'FALHA', n, x); if (!ok) bad++ }

const zos = { name: 'zos', setup(b) { b.onResolve({ filter: /^@zos\// }, (a) => ({ path: a.path, namespace: 'zos' })); b.onLoad({ filter: /.*/, namespace: 'zos' }, (a) => ({ contents: `module.exports = __$$R$$__(${JSON.stringify(a.path)})`, loader: 'js' })) } }
const bundle = async (f) => {
  let t = (await build({ entryPoints: [root + f], bundle: true, write: false, format: 'iife', plugins: [zos], logLevel: 'silent' })).outputFiles[0].text
  t = t.replace(/function runFrame\d*\(\) \{/, (m) => m + ' if (globalThis.BREAK) throw Error("out of memory");')
  if (SLOW) t = t.replace(/function runFrame\(\) \{/, `function runFrame() { const z = performance.now(); while (performance.now() - z < ${SLOW}) {}`)
  if (arg.tela_ms) t = t.replace('left = now();', `{ const z = performance.now(); while (performance.now() - z < ${+arg.tela_ms}) {} } left = now();`)
  return t.replace('held |= bit;', 'globalThis.BIT = bit; held |= bit;')
}

// Os testes procuram os textos em português. Com lingua=en, o que aparece é traduzido de volta antes de comparar.
const EN = arg.lingua === 'en', CHIP = arg.chip || 'NXP', SQ = !!arg.quadrado, BASE = SQ ? 390 : 480, WIDE = +(arg.largura || BASE), K = WIDE / BASE, HIGH = SQ ? { 390: 450, 320: 380, 432: 514 }[WIDE] : WIDE, ASSETS = SQ ? 'gt.s' : 'gt.r'
const back = (s) => { if (EN && /[à-úç]/i.test(String(s).replace(/·/g, ''))) check('texto sem tradução', false, s); return EN ? english.back(s) : s || '' }

// ───── tela simulada ─────
let widgets = [], files = new Map(), shown = 0, shots = 0, unknownSrc = 0, sets = 0, born = 0
const handler = () => ({ get: (t, k) => k })
const W = new Proxy({}, { get: (t, k) => k })
const mk = (type, p) => {
  if (arg.limite && widgets.filter((w) => w.type === 'IMG').length >= +arg.limite) return null // relógio que recusa muitas imagens
  const w = { type, id: ++born, p: { ...p }, ev: {}, addEventListener(e, f) { this.ev[e] = f }, setProperty(k, v) {
    sets++; if (!widgets.includes(this)) check('ajuste em widget já apagado', false, type + ' ' + k)
    if (k === 'MORE') Object.assign(this.p, v); else if (k === 'TEXT') this.p.text = v
    else if (k === 'SRC') { this.p.src = v; shown++; const f = files.get(v.replace('data://', '')); if (!f) unknownSrc++; else this.p.png = f } else if (k === 'X') this.p.x = v; else if (k === 'Y') this.p.y = v; else if (k === 'VISIBLE') this.p.hidden = !v; else check('propriedade desconhecida', false, k) },
    rects: 0, drawRect() { this.rects++ }, createWidget(t, q) { const c = mk(t, q); c.up = this; return c } }
  { const f = files.get((p.src || '').replace('data://', '')); if (f) w.p.png = f }
  widgets.push(w); return w
}
const PORT = 20, SIDE = 4660
let deviceCb = null, sideCb = null, up = 0, down = 0, askedParts = 0
// colisao=ms: se os dois sentidos falam quase juntos, a mensagem espera esse tempo a mais
const JAM = +(arg.colisao || 0), lastAt = [-1e9, -1e9]
const later = (dir, bytes, f) => { const now = performance.now(); if (JAM && now - lastAt[1 - dir] < 25) { if (dir) up = Math.max(up, now) + JAM; else down = Math.max(down, now) + JAM } lastAt[dir] = now; const busy = dir ? up : down, start = Math.max(now, busy), end = start + bytes / KBS; if (dir) up = end; else down = end; setTimeout(f, end - now + LAT) }
const frameHead = (type, port2, payload) => { const b = Buffer.alloc(16 + payload.byteLength); b[0] = 1; b[1] = 1; b.writeUInt16LE(type, 2); b.writeUInt16LE(PORT, 4); b.writeUInt16LE(port2, 6); b.writeUInt32LE(1143269, 8); Buffer.from(payload).copy(b, 16); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }
const ble = {
  createConnect(cb) { deviceCb = cb }, disConnect() {}, addListener() {}, removeListener() {}, connectStatus: () => true,
  send(buf, len) {
    const b = Buffer.from(buf.slice(0, len)), type = b.readUInt16LE(2)
    if (!PHONE) return true
    if (type === 1) { startSide(); later(1, len, () => { const r = frameHead(1, SIDE, new ArrayBuffer(1)); later(0, r.byteLength, () => deviceCb?.(0, r, r.byteLength)) }) }
    if (type === 4) { const p = buf.slice(16, len); if (b.includes('"parte"')) askedParts++; later(1, len, () => sideCb && sideCb(p)) }
    return true
  },
}
let crown = null, locked = false, reads = 0
let page = null, stack = [], ended = null
const logger = { getLogger: () => new Proxy({}, { get: () => () => {} }) }
const mods = {
  '@zos/ble': ble, '@zos/ble/TransferFile': undefined,
  '@zos/ui': { widget: W, align: W, text_style: W, prop: W, event: W, createWidget: mk, deleteWidget: (w) => { widgets = widgets.filter((x) => x !== w) } },
  '@zos/utils': { px: (v) => (K === 1 ? v : Math.ceil(v * K - 1e-6)), log: logger, EventBus: class { m = {}; on(e, f) { (this.m[e] ||= []).push(f) } off(e, f) { this.m[e] = f ? (this.m[e] || []).filter((x) => x !== f) : [] } emit(e, ...a) { for (const f of [...(this.m[e] || [])]) f.apply(this, a) } } },
  '@zos/device': { getDeviceInfo: () => ({ width: WIDE, height: HIGH, deviceName: 'Simulado' }) },
  '@zos/display': { getBrightness: () => lamp.level, getAutoBrightness: () => lamp.auto, setAutoBrightness(o) { lamp.auto = o.autoBright }, setBrightness(o) { if (!lamp.auto) lamp.level = o.brightness; return 0 }, setPageBrightTime() { awake.add('brilho') }, resetPageBrightTime() { awake.delete('brilho') }, pauseDropWristScreenOff() { awake.add('pulso') }, resetDropWristScreenOff() { awake.delete('pulso') }, pausePalmScreenOff() { awake.add('palma') }, resetPalmScreenOff() { awake.delete('palma') }, setWakeUpRelaunch(o) { o.relaunch ? awake.add('voltar') : awake.delete('voltar') } },
  '@zos/interaction': { GESTURE_LEFT: 3, GESTURE_RIGHT: 4, onGesture(o) { swipe = o.callback }, offGesture() { swipe = null }, onDigitalCrown(o) { crown = o.callback }, offDigitalCrown() { crown = null } },
  '@zos/app': { getPackageInfo: () => ({ appId: 1143269, name: 'GBW Emulator' }) , onMessage: (k, f) => { (bus[k] ||= []).push(f) }, offMessage: (k, f) => { bus[k] = (bus[k] || []).filter((x) => x !== f) }, postMessage: (k, v) => { for (const f of bus[k] || []) f(k, v) } },
  '@zos/page': { scrollTo() {}, setScrollLock(o) { locked = o.lock } }, '@zos/settings': { getLanguage: () => (EN ? 2 : 20) }, '@zos/i18n': { getText: (s) => s },
  '@zos/timer': { setTimeout, clearTimeout },
  '@zos/storage': { localStorage: { d: {}, setItem(k, v) { this.d[k] = v }, getItem(k, v) { return k in this.d ? this.d[k] : v } } },
  '@zos/router': { push: ({ url, params }) => open(url, params), replace: ({ url, params }) => { const old = page; page = null; old?.onDestroy?.call(old); setTimeout(() => open(url, params), 5) }, back() {} },
  '@zos/fs': {
    O_CREAT: 1, O_RDWR: 2, O_TRUNC: 4, O_RDONLY: 0, mkdirSync: () => 0, statSync: ({ path }) => (files.has(path) ? { size: files.get(path).length } : undefined),
    openSync: ({ path, flag }) => { if (!(flag & 1) && !files.has(path)) return -2; if (flag & 4) files.set(path, Buffer.alloc(0)); fds.push({ path, at: 0, open: true }); return fds.length - 1 },
    closeSync: ({ fd }) => { fds[fd].open = false }, renameSync: ({ oldPath, newPath }) => { files.set(newPath, files.get(oldPath)); files.delete(oldPath); return 0 },
    writeSync: ({ fd, buffer, options }) => {
      const f = fds[fd], old = files.get(f.path), at = options.position ?? f.at, end = at + options.length
      if (!f.open) throw Error('arquivo fechado')
      if (at > old.length) throw Error('buraco no arquivo: ' + at + ' de ' + old.length)
      const b = Buffer.alloc(Math.max(old.length, end)); old.copy(b); Buffer.from(buffer, options.offset, options.length).copy(b, at)
      files.set(f.path, b); if (options.position == null) f.at = end
      return options.length
    },
    readSync: ({ fd, buffer, options }) => { if (!fds[fd].open) throw Error('arquivo fechado'); const f = files.get(fds[fd].path), n = Math.min(options.length, f.length - options.position); f.copy(Buffer.from(buffer), options.offset, options.position, options.position + n); reads++; return n },
    readdirSync: ({ path }) => [...files.keys()].filter((k) => k.startsWith(path)).map((k) => k.slice(path.length).replace(/^\//, '')), rmSync: ({ path }) => { files.delete(path); return 0 },
    readFileSync: ({ path }) => { const b = path === 'assets://sonda.png' ? readFileSync(root + 'tools/sondas/' + CHIP + '.tga') : path.startsWith('assets://') ? readFileSync(root + path.replace('assets://', 'assets/')) : files.get(path); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) },
  },
}
let swipe = null
const lamp = { level: 40, auto: true } // brilho do relógio, que o app precisa devolver
const fds = [], bus = {}, awake = new Set() // o que o app mudou no apagar da tela e ainda não devolveu
const R = (n) => { if (!(n in mods)) throw Error('módulo não simulado: ' + n); return mods[n] }
let app = null
const getApp = () => app
const code = { app: await bundle('app.js'), ...Object.fromEntries(await Promise.all(JSON.parse(readFileSync(root + 'app.json')).targets.gt.module.page.pages.map(async (p) => [p, await bundle(p + '.js')]))), setting: await bundle('setting/index.js'), side: await bundle('app-side/index.js') }
const scope = { __globals__: { __scopedGlobals__: {} } }
const watch = (src, extra) => new Function('__$$module$$__', '__$$app$$__', '__$$R$$__', 'App', 'Page', 'getApp', 'Logger', src)({ id: 'm' + Math.random() }, scope, R, (o) => { app = { _options: o }; o.onCreate?.call(o) }, extra, getApp, logger)
function open(url, params) { const old = page; page = null; old?.onDestroy?.call(old); let def; watch(code[url], (o) => (def = o)); widgets = []; page = def; def.onInit?.call(def, params); def.build?.call(def) }

const box = { on() {}, off() {}, getNextFile() {}, enqueueFile() {} }
globalThis.getApp = () => ({ port2: SIDE })
let settings = {}, sideOn = false
function startSide() {
  if (sideOn) return
  sideOn = true
  const messaging = { peerSocket: { addListener: (e, f) => { if (e === 'message') sideCb = f }, removeListener() {}, send: (buf) => { const r = frameHead(4, SIDE, buf); later(0, r.byteLength, () => deviceCb?.(0, r, r.byteLength)); return true } } }
  const st = { settingsStorage: { addListener() {}, removeListener() {}, getItem: (k) => settings[k], setItem: (k, v) => (settings[k] = v), clear() {}, removeItem: (k) => { delete settings[k] }, toObject: () => settings } }
  const shapes = [0, (b) => b, (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length), (b) => new Uint8Array(b), (b) => b.toString('base64'), (b) => ({ value: b.toString('base64'), encoding: 'base64' })]
  const phoneFs = { readFile: async (p) => { if (!copies[p]) throw Error('não existe'); return shapes[COPY || 1](copies[p]) }, removeFile: async (p) => { delete copies[p] } }
  new Function('fs', 'messaging', 'settings', 'sideService', 'AppSideService', 'getApp', 'Logger', 'mobile', 'transferFile', 'network', 'image', 'fetch', code.side)(phoneFs, messaging, st, { appInfo: { app: { appName: 'GBW Emulator' } }, launchReasons: {} }, (o) => o.onInit.call(o), () => ({ port2: SIDE }), logger, { getSystemInfo: () => ({ system: 'Simulado' }) }, { getInbox: () => box, getOutbox: () => box, inbox: box, outbox: box }, {}, {}, async (o) => ({ status: 200, body: await (await fetch(o.url, { method: o.method })).text() }))
}

// ───── roteiro ─────
const shot = (name) => { if (!OUT) return; mkdirSync(OUT, { recursive: true }); writeFileSync(`${OUT}/${name}.pagina.json`, JSON.stringify(settings)); writeFileSync(`${OUT}/${name}.json`, JSON.stringify(widgets.filter((w) => !w.p.hidden && !w.up?.p.hidden).map((w) => ({ type: w.type, p: { ...w.p, x: w.p.x + (w.up?.p.x || 0), y: w.p.y + (w.up?.p.y || 0), png: w.p.png?.toString('base64'), click_func: undefined }, rects: w.rects })))) }
const ART = { Sair: 'e/exit.png', Start: 'e/start', A: 'e/a_', B: 'e/b_' } // botões desenhados não têm texto
const named = (label) => (x) => x.type === 'BUTTON' && (back(x.p.text) === label || (ART[label] && x.p.normal_src.startsWith(ART[label])))
const tap = (label) => { const w = widgets.find(named(label)); if (!w) throw Error('botão ausente: ' + label); w.p.click_func() }
const button = (label) => widgets.find(named(label))
/** Qual tecla responde em um ponto: a do último botão criado ali, como no relógio. */
const keyAt = (x, y) => { const w = widgets.filter((w) => w.type === 'BUTTON' && x >= w.p.x && x < w.p.x + w.p.w && y >= w.p.y && y < w.p.y + w.p.h).pop(); globalThis.BIT = w && !w.ev.CLICK_DOWN ? -1 : 0; w?.ev.CLICK_DOWN?.(); w?.ev.CLICK_UP?.(); return globalThis.BIT }
/** Pontos de um desenho que o vidro mostra e que respondem por outra tecla. */
const wrongTouch = () => {
  const out = [], img = (n) => widgets.find((w) => (w.p.normal_src || w.p.src || '').startsWith('e/' + n)), seen = SQ ? (x, y) => { const q = 86 * K, dx = Math.max(q - x, x - (WIDE - q), 0), dy = Math.max(q - y, y - (HIGH - q), 0); return dx * dx + dy * dy < q * q } : (x, y) => (x - WIDE / 2) ** 2 + (y - WIDE / 2) ** 2 < (236 * K) ** 2
  const test = (n, bit, pts) => { const w = img(n); if (!w) return out.push(n + ' ausente'); const half = (/justo/.test(w.p.normal_src || '') ? 48 : 76) * K, cx = /corte/.test(w.p.normal_src || '') ? w.p.x + w.p.w - half : w.p.x + w.p.w / 2, cy = w.p.y + w.p.h / 2; let bad = 0, all = 0; for (const [a, b] of pts(w)) if (seen(cx + a, cy + b)) { all++; if (keyAt(cx + a, cy + b) !== bit) bad++ } if (bad > (K === 1 ? all / 10 : Math.max(1, all / 10))) out.push(n + ': ' + bad + ' de ' + all + ' pontos') }
  const disc = (w) => { const r = (/aro/.test(w.p.normal_src) ? 72 : 41) * K, l = [[0, 0]]; for (const k of [.35, .7, 1]) for (let i = 0; i < 24; i++) l.push([r * k * Math.cos(i * Math.PI / 12), r * k * Math.sin(i * Math.PI / 12)]); return l }
  const pill = () => [-26, -13, 0, 13, 26].flatMap((a) => [[a, -a / 2], [a, -a / 2 - 7], [a, -a / 2 + 7]]).map(small), small = (p) => p.map((v) => v * K), spot = () => [[0, 0], [-7, 0], [7, 0], [0, -7], [0, 7]].map(small)
  test('a_', 16, disc); test('b_', 32, disc); test('select', 64, pill); test('start', 128, pill)
  test('seta_dir', 1, spot); test('seta_esq', 2, spot); test('seta_cima', 4, spot); test('seta_baixo', 8, spot)
  return out
}
/** Cores usadas nas imagens do jogo que estão à vista. */
const palettes = () => { const k = new Set(); for (const w of widgets) { const b = w.p.png; if (w.type !== 'IMG' || w.p.hidden || !b || b[1] !== 1 || !/\/gb\//.test(w.p.src || '')) continue; const used = new Set(b.subarray(1088)); for (let i = 0; i < 4; i++) { const c = color(b, CHIP, i); if (used.has(i) && c[3]) k.add(Buffer.from(c.slice(0, 3)).toString('hex')) } } return k }
/** Imagens do estilo que faltam ou têm tamanho diferente do pedido. */
const badArt = () => widgets.flatMap((w) => [w.p.src, w.p.normal_src, w.p.press_src].filter((x) => x && x.startsWith('e/')).map((x) => { let b; try { b = readFileSync(new URL('../assets/' + ASSETS + '/' + x, import.meta.url)) } catch (e) { return x + ' não existe' } const a = b.readUInt32BE(16), h = b.readUInt32BE(20); return Math.abs(a * K - w.p.w) < 1 && Math.abs(h * K - w.p.h) < 1 ? null : `${x} ${a}x${h}, pedido ${w.p.w}x${w.p.h}` })).filter(Boolean)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const visible = () => widgets.filter((w) => w.type === 'IMG' && !w.p.hidden)
/** Toda imagem à vista precisa ter um arquivo que ainda existe. */
const orphans = () => visible().filter((w) => !(w.p.src || '').startsWith('e/') && !files.has((w.p.src || '').replace('data://', ''))).length
const temp = () => [...files.keys()].filter((k) => k.startsWith('gb/')).length
process.on('unhandledRejection', (e) => { check('sem promessa rejeitada', false, e?.stack || e) })


// ───── página do celular ─────
// Lista de recursos que o app Zepp deixa a página usar. Todo o resto fica undefined, como lá.
const FREE = 'Infinity NaN undefined isFinite isNaN parseFloat parseInt encodeURIComponent decodeURIComponent Object Array Boolean Symbol String Number Date RegExp Error RangeError ReferenceError TypeError URIError Promise Map Set fetch Headers Request Response console JSON Math setTimeout clearTimeout setInterval clearInterval Navigator navigator'.split(' ')
const hidden = [...new Set(Object.getOwnPropertyNames(globalThis).concat('window document self top parent localStorage FileReader File Blob Image alert require module process'.split(' ')))].filter((k) => /^[$_A-Z]\w*$/i.test(k) && !FREE.includes(k))
let form = null
const COPY = +(arg.copia || 0), copies = {} // copia=n: a página não consegue guardar, e o lado sem tela lê a cópia no formato n
const ui = (type) => (props, children) => ({ type, props: props || {}, children })
const parts = { AppSettingsPage: (o) => (form = o) }
for (const k of ['View', 'Text', 'Button', 'TextInput', 'Section', 'Link', 'Image', 'FileInput']) parts[k] = ui(k)
new Function('context', `var ${hidden.filter((k) => !(k in parts)).join(',')};var {${Object.keys(parts)}} = context;context = undefined;(function(){${code.setting}\n}).call({})`)(parts)
Object.defineProperty(globalThis, 'navigator', { value: { language: EN ? 'en-US' : 'pt-BR' }, configurable: true })
const props = { settingsStorage: { getItem: (k) => settings[k], setItem: (k, v) => { if (COPY && k.startsWith('p/')) throw Error('cheio'); settings[k] = String(v) }, removeItem: (k) => { delete settings[k] } } }
const tree = () => form.build(props)
const flat = (n) => (n == null || typeof n !== 'object' ? [] : Array.isArray(n) ? n.flatMap(flat) : [n, ...flat(n.children)])
const says = (n) => flat(n).filter((x) => x.type === 'Text').map((x) => back(x.children)).join(' / ')
const press = (label) => { const w = flat(tree()).filter((x) => x.props.onClick && says(x).includes(label)).pop(); if (!w) throw Error('botão ausente na página: ' + label); w.props.onClick() }
/** O que o componente FileInput do Zepp faz: entrega o arquivo e depois guarda uma cópia. */
const choose = async (u, name) => { const f = flat(tree()).find((x) => x.type === 'FileInput').props; f.onChange(new File([u], name)); await sleep(5); const path = 'data://temp/temp_' + Date.now(); copies[path] = Buffer.from(u); await f.onSuccess(path) }
const list = () => JSON.parse(settings.jogos || '[]')
const until = async (f, ms) => { const t = Date.now(); while (!f() && Date.now() - t < ms) await sleep(50); return !!f() }
const label = () => widgets.filter((w) => w.type === 'TEXT').map((w) => back(w.p.text)).join(' / ')

watch(code.app)
if (arg.pc) {
  const { spawn } = await import('node:child_process'), port = 8790
  const srv = spawn('node', [root + "tools/enviar-jogos.mjs", arg.pc, "--sem-navegador", "--lang=" + (EN ? "en" : "pt")], { env: { ...process.env, PORT: port } })
  const at = (p, o) => fetch('http://127.0.0.1:' + port + p, o).then((r) => r.json())
  process.on('exit', () => srv.kill())
  await until(() => false, 1500)
  const all = (await at('/estado')).games
  check('o computador listou os jogos', all.length > 0, all.map((g) => g.name).join(', '))
  settings.pc = '"http://127.0.0.1:' + port + '/"' // digitado do jeito errado de propósito
  settings.jogos = JSON.stringify([{ id: '00000000', name: 'Antigo', size: 32768, state: 'fila', pc: 1 }])
  open('page/index'); check('modo desenvolvedor desligado: ignora o computador', await until(() => /Conectado ao celular/.test(label()), 15000) && !settings.pcnota && !list().length && !/Enviar do computador/.test(says(tree()))); press('Modo desenvolvedor'); check('ligado: mostra o envio pelo computador', /Enviar do computador/.test(says(tree())))
  open('page/index'); check('nada marcado: só conecta', await until(() => /Conectado ao celular/.test(label()), 15000)); check('página do celular confirma', /Nenhum jogo marcado/.test(says(tree())))
  for (const g of all) await at('/marcar?id=' + g.id + '&on=1', { method: 'POST' })
  const t0 = Date.now(); open('page/index')
  check('relógio recebeu todos', await until(() => all.every((g) => files.has('jogos/' + g.id + '.gb')) && !page.busy, 240000), ((Date.now() - t0) / 1000).toFixed(1) + ' s para ' + Math.round(all.reduce((a, g) => a + g.size, 0) / 1024) + ' KB no Bluetooth simulado')
  const { crc } = await import('../shared/jogos.js')
  check('todos idênticos aos originais', all.every((g) => crc(files.get('jogos/' + g.id + '.gb')) === g.id))
  await sleep(600); const now = (await at('/estado')).games
  check('o computador sabe que chegaram', now.every((g) => g.done && !g.send)); check('página do celular lista no relógio', list().length === all.length && list().every((g) => g.state === 'relogio'))
  shot('8-menu-pc')
  srv.kill(); await sleep(300); open('page/index')
  check('computador desligado: avisa e não trava', await until(() => /computador não respondeu/.test(label()), 15000)); check('página do celular explica', /Não consegui falar com 127/.test(says(tree())))
  check('menu continua com os jogos', widgets.filter((w) => w.type === 'BUTTON').length >= all.length + 2)
} else {
  // 1. adicionar pela página
  const file = arg.jogo || root + 'assets/raw/dunas.bin', rom = readFileSync(file)
  check('página abre no ambiente restrito', /GBW Emulator/.test(says(tree())) && !/erro na página/.test(says(tree())))
  await choose(Buffer.from('isto não é um jogo'.repeat(3000)), 'foto.jpg')
  check('arquivo errado é recusado com motivo', /cabeçalho|Pequeno|chip/.test(says(tree())) && !list().length, JSON.parse(settings.aviso).text)
  await choose(rom, 'Jogo de Teste (World).gb')
  if (COPY) { check('sem espaço: pede para abrir no relógio', /terminar de adicionar/.test(says(tree()))); open('page/index') }
  check('jogo entrou na lista', await until(() => list()[0], 30000), JSON.stringify(list()[0]))
  check('nome limpo', list()[0]?.name === 'Jogo de Teste')
  const g = list()[0], path = 'jogos/' + g.id + '.gb'
  if (!COPY) await choose(rom, 'Jogo de Teste.gb'); check('repetido não duplica', list().length === 1)
  // 2. o relógio busca
  const t0 = Date.now(); if (!COPY) open('page/index'); await sleep(300); shot('1-menu')
  if (!PHONE) {
    check('sem celular: explica o que fazer', await until(() => /Abra o app Zepp/.test(label()), 20000), label().slice(0, 90))
    process.exit(bad ? 1 : 0)
  }
  if (rom.length > 100000) { await sleep(900); shot('2-recebendo') }
  check('relógio recebeu', await until(() => list()[0].state === 'relogio' && widgets.some((w) => /Jogo de Teste/.test(w.p.text || '') && w.type === 'BUTTON'), 120000), ((Date.now() - t0) / 1000).toFixed(1) + ' s para ' + (rom.length >> 10) + ' KB no Bluetooth simulado')
  check('arquivo idêntico ao original', files.get(path)?.equals(rom))
  check('o celular liberou o espaço', !Object.keys(settings).some((k) => k.startsWith('p/')) && !Object.keys(copies).length, Object.keys(copies).length + ' cópias')
  await sleep(100); shot('3-menu')
  if (arg.tela) { tap('Tela: 320'); check('botão troca o tamanho da tela', !!button('Tela: 360')) }
  if (arg.estilo) { tap('Estilo: Preto'); check('botão troca o estilo', !!button('Estilo: Console')) }
  if (arg.controle) { tap('Controle: Centralizado'); check('botão troca o controle', !!button('Controle: Clássico')) }
  if (arg.cores) { tap('Cores: do jogo'); check('botão troca as cores', !!button('Cores: 4 tons')) }
  { // luz do menu e as duas opções da tela
    const lit = () => !widgets.find((w) => w.p.src === 'e/menu_led.png').p.hidden
    check('luz do menu acesa com o celular', lit()); open('page/index'); check('e apagada enquanto procura', !lit()); await until(lit, 15000)
    const n = widgets.length; for (const o of ['Brilho máximo', 'Tela sempre ativa']) { tap(o + ': Sim'); check(o + ': Não', !!button(o + ': Não')) }
    check('trocar uma opção não redesenha o menu', widgets.length === n)
    widgets.find((w) => w.type === 'BUTTON' && /Jogo de Teste/.test(w.p.text)).p.click_func(); await sleep(600)
    check('as duas em Não: brilho e tempo de tela ficam como estavam', lamp.level === 40 && lamp.auto && [...awake].join() === 'voltar'); tap('Sair'); await sleep(100)
    for (const o of ['Brilho máximo', 'Tela sempre ativa']) tap(o + ': Não')
    await until(lit, 15000); await sleep(300)
  }
  { // tela Sobre: pelo botão e pelo gesto, com o QR grande
    const pic = (n) => widgets.some((w) => w.p.src === 'e/sobre_' + n + '.png'), touch = () => widgets.filter((w) => w.type === 'BUTTON').pop().p.click_func()
    tap('Sobre'); await sleep(60); check('Sobre abre com versão, texto e apoio no idioma', new RegExp('v' + JSON.parse(readFileSync(root + 'package.json')).version.replace(/\./g, '[.]')).test(label()) && /Projeto aberto/.test(label()) && pic('icone') && pic('logo') && pic('apoio_' + (EN ? 'en' : 'pt')) && pic('autor')); shot('7-sobre')
    check('artes do Sobre no tamanho certo', !badArt().length, badArt().join('; '))
    touch(); check('tocar no apoio abre o QR', pic('qr') && !pic('logo')); shot('8-qr'); touch(); check('tocar no QR fecha', pic('logo') && !pic('qr'))
    touch(); swipe(4); check('deslizar com o QR aberto volta ao Sobre', pic('logo')); check('deslizar para outro lado não é nosso', swipe(3) === false)
    swipe(4); await sleep(60); check('deslizar para a direita volta ao menu', !!page.home); swipe(3); await sleep(60); check('no menu, deslizar para a esquerda abre o Sobre', pic('logo')); swipe(4); await sleep(60)
    await until(() => /Conectado ao celular/.test(label()), 15000)
  }
  // 3. jogar
  widgets.find((w) => w.type === 'BUTTON' && /Jogo de Teste/.test(w.p.text)).p.click_func()
  await sleep(2500); check('rolagem travada no jogo', locked === true); check('brilho máximo e tela sempre ativa', lamp.level === 100 && !lamp.auto && awake.size === 4); check('imagem do jogo na tela', visible().length > 0, visible().length)
  const hit = async (n) => { const w = button(n); w.ev.CLICK_DOWN(); await sleep(80); w.ev.CLICK_UP(); await sleep(600) }
  check('artes do estilo existem no tamanho certo', !badArt().length, badArt().join('; '))
  check('cada desenho responde pela tecla dele', !wrongTouch().length, wrongTouch().join('; '))
  for (let i = 0; i < +(arg.toques || 4); i++) { await hit('Start'); await hit('A') }
  if (arg.jogar) { // segundos de partida ao acaso, para tirar fotos: empurra para os lados e segura para baixo
    const at = (x, y) => widgets.filter((w) => w.type === 'BUTTON' && x >= w.p.x && x < w.p.x + w.p.w && y >= w.p.y && y < w.p.y + w.p.h).pop(), hold = async (x, y, ms) => { const w = at(x, y); w?.ev.CLICK_DOWN?.(); await sleep(ms); w?.ev.CLICK_UP?.(); await sleep(60) }
    for (let i = 0, end = Date.now() + arg.jogar * 1000; Date.now() < end; i++) { const n = [4, -4, 0, 2, -2, 3, -1, 1, -3][i % 9]; for (let k = 0; k < Math.abs(n); k++) await hold(n < 0 ? 60 : 420, 200, 70); if (i % 3 === 1) await hit('A'); await hold(240, 300, 900) }
  }
  let lost = 0; for (let i = 0; i < 50; i++) { await sleep(100); lost += orphans() } shot('4-jogo')
  check('nenhuma imagem à vista sem arquivo', lost === 0, lost)
  { const k = palettes(); check(arg.cores ? 'só os 4 tons do estilo' : 'cores do jogo no cenário e nas peças', arg.cores ? k.size <= 4 : k.has('87cc59') && k.has('197b94') && !k.has('80a090'), [...k].join(' ')) }
  check('imagens no formato do chip', visible().filter((w) => w.p.png && /\/gb\//.test(w.p.src)).every((w) => w.p.png[26] === (CHIP === 'ZPS' ? 1 : 0)))
  await sleep(3000); tap('Sair'); const kept = () => JSON.parse(mods['@zos/storage'].localStorage.d.sessoes || '[]').length; await sleep(200)
  check('coroa e arquivos soltos', crown === null && fds.every((f) => !f.open), fds.filter((f) => f.open).length + ' abertos')
  check('tela volta a apagar como antes', !awake.size, [...awake].join()); check('e o brilho volta ao da pessoa', lamp.level === 40 && lamp.auto, JSON.stringify(lamp))
  lamp.level = 100; lamp.auto = false; mods['@zos/storage'].localStorage.d.luz = '{"level":40,"auto":true}'; open('page/index'); check('relógio reiniciou no meio da partida: o menu devolve o brilho', lamp.level === 40 && lamp.auto && !JSON.parse(mods['@zos/storage'].localStorage.d.luz))
  check('modo desenvolvedor desligado: a medição não sai do relógio', await until(() => /Conectado ao celular/.test(label()), 15000) && kept() === 1 && !settings.medicoes); check('nem aparece na página', !/Medições|Medido|Previsão|Enviar do computador/.test(says(tree())) && /Modo desenvolvedor/.test(says(tree())))
  press('Modo desenvolvedor'); check('ligado: página mostra as medições', /Medições/.test(says(tree())) && /Enviar do computador/.test(says(tree())))
  open('page/index'); check('ligado depois da partida: a medição dela chega mesmo assim', await until(() => /Jogo de Teste: \d+%/.test(settings.medicoes || ''), 15000)); await until(() => /enviadas/.test(label()), 15000); check('o relógio sabe que está ligado e avisa', mods['@zos/storage'].localStorage.d.dev === '1' && / DEV/.test(label()) && !kept())
  widgets.find((w) => w.type === 'BUTTON' && /Jogo de Teste/.test(w.p.text)).p.click_func(); await sleep(8500); tap('Sair'); const sent2 = mods['@zos/storage'].localStorage.d.sessoes; await sleep(200)
  check('medição da partida chegou ao celular', await until(() => JSON.parse(settings.medicoes || '[]').length === 2, 15000))
  check('a medição diz o chip', settings.medicoes.includes('Simulado ' + CHIP))
  console.log('\n' + JSON.parse(settings.medicoes || '["-"]')[0] + '\n')
  const total = JSON.parse(settings.medicoes).length
  mods['@zos/storage'].localStorage.d.sessoes = sent2; open('page/index'); await until(() => mods['@zos/storage'].localStorage.d.sessoes === '[]', 15000)
  check('medição reenviada não se repete', JSON.parse(settings.medicoes).length === total)
  check('página mostra o valor medido', /Medido no relógio: \d+%/.test(says(tree())))
  shot('5-menu')
  // 3a. modo desenvolvedor recém-ligado, com o endereço de um computador que não responde, e o jogo aberto logo
  {
    const mute = (await import('node:net')).createServer(() => {}); await new Promise((ok) => mute.listen(0, '127.0.0.1', ok))
    settings.pc = `"127.0.0.1:${mute.address().port}"`; settings.dev = '1'; delete settings.medicoes; delete settings.resultado; delete settings.velocidades; mods['@zos/storage'].localStorage.d.dev = '0'; files.delete('jogos/lista.json')
    open('page/index'); await sleep(1500); widgets.find((w) => w.type === 'BUTTON' && /Jogo de Teste/.test(w.p.text)).p.click_func(); await sleep(8500); tap('Sair')
    const t1 = Date.now(); check('computador mudo e jogo aberto sem esperar: a medição chega', await until(() => /Jogo de Teste: \d+%/.test(settings.medicoes || ''), 12000), Date.now() - t1 + ' ms')
    delete settings.pc; mute.close(); await sleep(7000); open('page/index'); await until(() => /Conectado|enviadas/.test(label()), 15000)
  }
  // 3b. o relógio travou e perdeu as chaves guardadas: a lista volta pela cópia ou, sem ela, pelos próprios arquivos
  const keys = () => mods['@zos/storage'].localStorage, menu = () => widgets.filter((w) => w.type === 'BUTTON').map((w) => back(w.p.text))
  keys().d = {}; watch(code.app); open('page/index')
  check('chaves perdidas: jogo e ajustes voltam pela cópia', menu().some((t) => /^Jogo de Teste/.test(t)) && (!arg.cores || menu().includes('Cores: 4 tons')) && (!arg.tela || menu().includes('Tela: 360')), menu().slice(0, 1).join())
  await until(() => page && /Conectado|enviadas/.test(label()), 15000)
  const title = rom.subarray(0x134, 0x144).toString('latin1').replace(/\0.*$/s, '').trim()
  for (const lost of ['{"jogos":[{"id"', null]) { // cópia cortada no meio, e cópia que não existe
    keys().d = {}; if (lost) files.set('jogos/lista.json', Buffer.from(lost)); else files.delete('jogos/lista.json')
    watch(code.app); open('page/index'); const first = menu()[0]
    check('sem lista nenhuma: o jogo aparece pelo arquivo', first.toLowerCase() === title.toLowerCase() || /^Jogo de Teste/.test(first), first)
    check('e o celular devolve o nome certo', await until(() => menu().some((t) => /^Jogo de Teste/.test(t)), 15000), menu()[0]); check('sem receber de novo', list()[0].state === 'relogio' && files.get(path)?.equals(rom))
  }
  settings.jogos = '[]'; open('page/index'); check('página do celular vazia: o relógio conta o que tem', await until(() => list()[0]?.id === g.id && list()[0].state === 'relogio', 15000), JSON.stringify(list()[0])); await sleep(200)
  // 3c. falta de memória no meio da partida: avisa, em vez de congelar
  widgets.find((w) => w.type === 'BUTTON' && /Jogo de Teste/.test(w.p.text)).p.click_func(); await sleep(1500); globalThis.BREAK = 1
  check('falta de memória: avisa na tela', await until(() => /sem memória/.test(label()), 5000), label()); globalThis.BREAK = 0; check('arquivos fechados', fds.every((f) => !f.open)); tap('Voltar'); await sleep(300); check('volta ao menu', !!page.home); check('tela devolvida depois do erro', !awake.size, [...awake].join())
  // 4. jogo de 1 MB: o relógio reinicia no meio e continua de onde parou
  if (!COPY && !arg.tela && !arg.estilo && !arg.controle) {
    const big = Buffer.alloc(0x100000); for (let i = 0; i < big.length; i += 4) big.writeUInt32LE(Math.imul(i + 1, 2654435761) >>> 0, i)
    rom.copy(big, 0, 0, 0x150); big[0x147] = 0x19; big[0x148] = 5; let x = 0; for (let i = 0x134; i < 0x14d; i++) x = (x - big[i] - 1) & 255; big[0x14d] = x
    await choose(big, 'Grande.gb'); await until(() => list().some((y) => y.name === 'Grande'), 30000)
    const id = list().find((y) => y.name === 'Grande').id, tmp = 'jogos/' + id + '.tmp', mine = () => files.get('jogos/' + id + '.gb')
    const crash = async (part) => { open('page/index'); const ok = await until(() => (files.get(tmp)?.length || 0) >= part * 0x100000 && page.busy, 120000); page.alive = false; page = null; for (const f of fds) f.open = false; deviceCb = null; watch(code.app); return ok } // app novo, como depois de reiniciar
    files.set('jogos/novo.tmp', Buffer.alloc(9))
    check('1 MB: caiu perto de 83%', await crash(0.83), files.get(tmp).length)
    check('o jogo pela metade não aparece no menu', !mine() && !JSON.parse(mods['@zos/storage'].localStorage.d.jogos).some((y) => y.id === id))
    const had = files.get(tmp).length; files.get(tmp).fill(0, had - 5000) // o fim não chegou a ser gravado
    askedParts = 0; open('page/index'); check('1 MB: terminou na segunda vez', await until(mine, 120000))
    check('continuou de onde parou', askedParts > 0 && askedParts < 50, askedParts + ' pedaços pedidos de 128'); check('1 MB idêntico ao original', mine()?.equals(big)); check('sobras apagadas', ![...files.keys()].some((k) => k.endsWith('.tmp')))
    // de novo, com um pedaço antigo estragado: precisa perceber, jogar fora e recomeçar
    await until(() => list().find((y) => y.id === id)?.state === 'relogio', 15000); await sleep(300); files.delete('jogos/' + id + '.gb')
    const L = JSON.parse(mods['@zos/storage'].localStorage.d.jogos); mods['@zos/storage'].localStorage.d.jogos = JSON.stringify(L.filter((y) => y.id !== id))
    settings.jogos = JSON.stringify(list().filter((y) => y.id !== id)); await choose(big, 'Grande.gb'); await until(() => list().some((y) => y.id === id && y.state === 'fila'), 30000)
    await crash(0.4); files.get(tmp)[70000] ^= 1; open('page/index')
    check('pedaço antigo estragado: avisa', await until(() => /Chegou com erro/.test(label()), 120000), label().slice(0, 90)); check('e não vira jogo', !mine() && !files.has(tmp))
    open('page/index'); check('na vez seguinte chega inteiro', await until(() => mine()?.equals(big), 120000)); await until(() => !page.busy, 5000)
    // tirado da fila no meio: o pedaço some
    await until(() => list().find((y) => y.id === id)?.state === 'relogio', 15000); files.set('jogos/outro.tmp', Buffer.alloc(9)); open('page/index'); check('pedaço de jogo fora da fila é apagado', await until(() => !files.has('jogos/outro.tmp'), 15000))
    await sleep(300)
  }
  // 4b. um .zip com dois jogos novos, um repetido, um ruim e coisas que não são jogos
  if (!arg.tela && !arg.estilo && !arg.controle && !arg.cores) {
    const A = readFileSync(root + 'assets/raw/adjustris.bin'), B = Buffer.from(readFileSync(root + 'assets/raw/dunas.bin')), had = list().length; A[0x7ff0] ^= 1; B[0x7ff0] ^= 1 // para não serem iguais ao jogo de teste
    await choose(zip([['capa.png', Buffer.alloc(900, 7)], ['jogos/Um (World).gb', A], ['jogos/Dois.gb', B, { guardar: 1 }], ['ruim.gb', Buffer.alloc(50)], ['de novo.gb', rom]]), 'pacote.zip')
    if (COPY) { check('zip sem espaço: pede para abrir no relógio', /terminar de adicionar pacote\.zip/.test(says(tree()))); open('page/index') }
    check('zip: dois jogos novos na lista', await until(() => ['Um', 'Dois'].every((n) => list().some((y) => y.name === n)), 30000) && list().length === had + 2, JSON.parse(settings.aviso).text)
    check('zip: explica o recusado', /Recusados: ruim\.gb: Pequeno demais/.test(says(tree())))
    await sleep(300); await until(() => !page || !page.busy, 30000); open('page/index'); const at = (n) => 'jogos/' + list().find((y) => y.name === n).id + '.gb'
    check('zip: os dois chegam inteiros', await until(() => files.get(at('Um'))?.equals(A) && files.get(at('Dois'))?.equals(B), 60000)); await until(() => !page.busy, 5000); await sleep(400)
    check('zip: o celular liberou o espaço', !Object.keys(settings).some((k) => k.startsWith('p/')) && !Object.keys(copies).length, Object.keys(copies).length + ' cópias'); shot('6-zip')
    await choose(zip([['a.txt', Buffer.from('oi')]]), 'texto.zip'); check('zip sem jogo: explica', /texto\.zip: Não há nenhum \.gb/.test(says(tree())), JSON.parse(settings.aviso).text)
    for (const n of ['Um', 'Dois']) { flat(tree()).filter((x) => x.props.onClick && says(x) === 'Remover')[list().findIndex((y) => y.name === n)].props.onClick(); press('Confirmar') }
    open('page/index'); check('zip: removidos', await until(() => [...files.keys()].filter((k) => /\.gb$/.test(k)).length === had, 15000), [...files.keys()].filter((k) => /\.gb$/.test(k)).length + ' jogos'); await sleep(500)
  }
  // 5. remover pela página
  press('Remover'); press('Confirmar')
  open('page/index'); check('relógio apagou o jogo removido', await until(() => !files.has(path), 15000)); await sleep(300)
  check('sumiu do menu', !widgets.some((w) => /Jogo de Teste/.test(w.p.text || '')))
}
if (EN) console.log('textos em inglês que este roteiro não mostrou: ' + english.missing().join(' | '))
check('nenhuma imagem apontou para arquivo inexistente', unknownSrc === 0, unknownSrc + ' de ' + shown)
check('imagens temporárias apagadas', temp() === 0, temp() + ' restantes')
process.exit(bad ? 1 : 0)
