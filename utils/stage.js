// A tela do jogo no relógio. Tamanho e posição vêm de utils/layout.js.
// Ordem das camadas: cenário (até 4 cópias, para a rolagem dar a volta), remendos, janela, 40 peças (3 imagens cada),
// e por cima a moldura do estilo (ou tarjas pretas), que esconde o que passa da borda.
import { O_CREAT, O_RDWR, O_TRUNC, closeSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, writeSync } from '@zos/fs'
import { createWidget, deleteWidget, prop, widget } from '@zos/ui'
import { px } from '@zos/utils'
import { SPARE, learnChip } from '../shared/tga'
import { t as say } from '../shared/textos-relogio'
import { SQUARE, image, keep, rawImage, rawRect } from './ui'

const DIR = 'gb/'
const PATCHES = [[4, 6], [4, 6], [4, 6], [4, 6], [8, 8], [8, 8], [10, 16]] // remendos: largura e altura, em blocos de 8x8
// Cópias locais: dentro do pacote do zeus, usar prop.X ou px() direto é uma busca lenta a cada vez
const PX = prop.X, PY = prop.Y, SRC = prop.SRC, VISIBLE = prop.VISIBLE

const drop = (p) => { try { rmSync({ path: p }) } catch (e) {} }
export function cleanFiles() {
  let l = []
  try { l = readdirSync({ path: DIR }) || [] } catch (e) {}
  for (let i = 0; i < l.length; i++) drop(DIR + l[i])
}

// O relógio guarda imagens por nome, então cada gravação usa um nome que nunca existiu
let salt = '', n = 0
/** Começa uma tela nova: apaga as imagens da anterior. */
export function freshFiles() {
  cleanFiles()
  try { mkdirSync({ path: 'gb' }) } catch (e) {}
  salt = (Date.now() % 1679616).toString(36) + '_'; n = 0
}
/** Grava uma imagem e devolve o endereço dela. */
export function save(buffer, length) {
  const path = DIR + salt + ++n + '.png'
  const fd = openSync({ path, flag: O_RDWR | O_CREAT | O_TRUNC })
  if (!(fd >= 0)) throw Error('openSync ' + fd)
  try { writeSync({ fd, buffer, options: { offset: 0, length } }) } finally { closeSync({ fd }) }
  return 'data://' + path
}

export function createStage(layout) {
  // Nas telas de 480 e de 390x450 pontos, K é 1 e tudo fica como está no layout. Nas menores, a moldura e os botões encolhem na proporção; o jogo,
  // não: a ampliação continua múltipla de 0.125. Com moldura, a imagem enche o buraco dela, que esconde a sobra (até 5 pontos de cada
  // lado). Sem moldura, fica um pouco menor, para não cobrir os botões.
  // O zeus troca px(número) pelo resultado arredondado para cima; com um número grande, o arredondamento não pesa.
  const K = px(48000) / 48000, near = layout.scale * K * 8, S = K === 1 ? layout.scale : (layout.frame ? Math.ceil(near - 0.15) : Math.floor(near + 0.15)) / 8, W = 160 * S, H = 144 * S, MAP = 256 * S
  const X = K === 1 ? layout.x : Math.round((layout.x + 80 * layout.scale) * K - W / 2), Y = K === 1 ? layout.y : Math.round((layout.y + 72 * layout.scale) * K - H / 2)
  const at = K === 1 ? px : Math.round // daqui para baixo, X, Y e S já são pontos deste relógio
  freshFiles()
  try { learnChip(new Uint8Array(readFileSync({ path: 'assets://sonda.png' }))) } catch (e) { learnChip(null) } // antes da primeira imagem
  const cost = { bg: 0, sprites: 0, patches: 0 }
  const img = (w, h, scaled) => { const p = { x: at(X), y: at(Y), w: at(w), h: at(h), src: '' }; if (scaled) p.auto_scale = true; const o = keep(createWidget(widget.IMG, p)); return o }
  const hidden = (w) => { w.setProperty(VISIBLE, false); return w }

  const c = layout.shades
  const area = (x, y, w, h, color) => rawRect(Math.floor(x), Math.floor(y), Math.ceil(w), Math.ceil(h), color)
  area(X, Y, W, H, c ? (c[0] << 16) | (c[1] << 8) | c[2] : 0xe2ecdc)
  const flat = hidden(img(W, H, true)) // cenário de jogo que não rola
  let flatOn = false
  const bg = [0, 1, 2, 3].map(() => hidden(img(MAP, MAP, true))), bgOn = [false, false, false, false]
  const patch = PATCHES.map(([w, h]) => hidden(img(w * 8 * S, h * 8 * S, true))), patchOn = PATCHES.map(() => false)
  const strips = hidden(img(W, H, true)) // faixas fixas, como o placar
  const win = hidden(img(W, H, true)), bar = hidden(img(W, 24 * S, true)) // janela inteira e janela baixa
  // a primeira peça da lista do jogo fica na frente, então os widgets nascem de trás para a frente
  // cada peça tem algumas imagens de reserva; se o relógio recusar tantas, fica uma só
  let spare = SPARE, spr = pool(spare)
  if (spr === null) { spare = 1; spr = pool(1) }
  function pool(each) {
    const all = new Array(40 * each)
    try { for (let i = 40 * each - 1; i >= 0; i--) { const w = img(8 * S, 16 * S, false); if (!w) throw 0; all[i] = hidden(w) } return all } catch (e) {
      if (each === 1) throw Error(say('semPecas'))
      for (const w of all) if (w) try { deleteWidget(w) } catch (x) {}
      return null
    }
  }
  if (layout.frame && K === 1) layout.frame.forEach((f) => image(...f))
  else if (layout.frame) { // encolhidas, as 4 partes perdem frações de ponto: cada uma começa onde a outra acaba, para não abrir uma linha
    const cut = (v) => Math.floor(v * K + 0.01), part = (f, x, y) => rawImage(f[0], x, y, cut(f[3]), cut(f[4])), [top, low, left, right] = layout.frame, y = cut(top[4])
    area(0, layout.height * K - 4, layout.width * K, 44, 0xc8c9ca) // o pé da tela: as partes somadas ficam curtas, e a de 320x380 é mais comprida que o desenho
    part(top, 0, 0); part(low, 0, y + cut(left[4])); part(left, 0, y); part(right, Math.round(layout.width * K) - cut(right[3]), y)
  }
  else { const w = layout.width * K, h = layout.height * K + (SQUARE ? 40 : 0); area(0, 0, w, Y, 0); area(0, Y + H, w, h - Y - H, 0); area(0, Y, X, H, 0); area(X + W, Y, w - X - W, H, 0) }
  layout.extra.forEach((f) => image(...f))

  // última posição pedida: só o eixo que mudou vai para o relógio
  const lx = new Float32Array(160).fill(-9999), ly = new Float32Array(160).fill(-9999)
  const place = (w, i, x, y) => { if (lx[i] !== x) { lx[i] = x; w.setProperty(PX, at(x)) } if (ly[i] !== y) { ly[i] = y; w.setProperty(PY, at(y)) } }
  let bgSrc = '', oldBg = [], oldWin = [], oldStrips = [], oldPatches = [], sx = -1, sy = -1, wx = -999, wy = -999, winShown = null, oldBar = []
  // apaga com folga: a imagem que saiu ainda pode estar sendo desenhada
  const retire = (list, src) => { list.push(src); if (list.length > 3) drop(list.shift().replace('data://', '')) }

  const io = {
    patches: PATCHES,
    scale: S,
    spare,
    shades: layout.shades,
    objects: layout.objects,
    scene: layout.scene,
    savePatch(mem) { const t = Date.now(), s = save(mem, mem.byteLength); cost.patches += Date.now() - t; return s },
    patch(i, src, x, y) {
      const w = patch[i], on = src !== ''
      if (on) { w.setProperty(PX, at(X + x * 8 * S)); w.setProperty(PY, at(Y + y * 8 * S)); w.setProperty(SRC, src) }
      if (on !== patchOn[i]) { patchOn[i] = on; w.setProperty(VISIBLE, on) }
    },
    dropPatch: (src) => retire(oldPatches, src),
    saveBg(mem, isFlat) {
      const t = Date.now()
      bgSrc = save(mem, mem.byteLength)
      if (isFlat) flat.setProperty(SRC, bgSrc)
      else for (let i = 0; i < 4; i++) if (bgOn[i]) bg[i].setProperty(SRC, bgSrc)
      if (isFlat !== flatOn) { flatOn = isFlat; flat.setProperty(VISIBLE, isFlat) }
      retire(oldBg, bgSrc)
      cost.bg += Date.now() - t
    },
    saveWin(mem, low) {
      const t = Date.now(), s = save(mem, mem.byteLength)
      ;(low ? bar : win).setProperty(SRC, s)
      retire(low ? oldBar : oldWin, s)
      cost.bg += Date.now() - t
    },
    scroll(x, y) {
      if (x === sx && y === sy && bgOn[0]) return
      if (!bgSrc || flatOn) return
      sx = x; sy = y
      for (let i = 0; i < 4; i++) {
        const need = (i & 1 ? x > 96 : true) && (i & 2 ? y > 112 : true)
        if (need) place(bg[i], 120 + i, X + (i & 1 ? MAP : 0) - x * S, Y + (i & 2 ? MAP : 0) - y * S)
        if (need !== bgOn[i]) { if (need) bg[i].setProperty(SRC, bgSrc); bg[i].setProperty(VISIBLE, need); bgOn[i] = need }
      }
    },
    saveBands(mem) {
      const t = Date.now(), s = save(mem, mem.byteLength)
      strips.setProperty(SRC, s)
      retire(oldStrips, s)
      cost.bg += Date.now() - t
    },
    bands: (show) => strips.setProperty(VISIBLE, show),
    window(show, x, y, low) {
      const w = show ? (low ? bar : win) : null
      if (w !== winShown) {
        if (winShown !== null) winShown.setProperty(VISIBLE, false)
        if (w !== null) w.setProperty(VISIBLE, true)
        winShown = w; wx = -999
      }
      if (show && (x !== wx || y !== wy)) { wx = x; wy = y; w.setProperty(PX, at(X + x * S)); w.setProperty(PY, at(Y + y * S)) }
    },
    saveSprite(buffer, length) { const t = Date.now(), s = save(buffer, length); cost.sprites += Date.now() - t; return s },
    dropSprite: (src) => drop(src.replace('data://', '')),
    source: (i, src) => spr[i].setProperty(SRC, src),
    move(i, x, y) { place(spr[i], i, (X + x * S) | 0, (Y + y * S) | 0) },
    show: (i, v) => spr[i].setProperty(VISIBLE, v),
  }
  return { io, cost }
}
