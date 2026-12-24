// Peças visuais. px() ajusta as medidas para telas maiores ou menores que a do desenho: 480x480 na redonda, 390x450 na quadrada.
import { align, createWidget, deleteWidget, prop, text_style, widget } from '@zos/ui'
import { getDeviceInfo } from '@zos/device'
import { px } from '@zos/utils'

export const C = { bg: 0x000000, ink: 0xe2ecdc, dim: 0x9db59a, line: 0x223026, accent: 0xa9d6a5, dark: 0x101a13, warn: 0xffb84d, bad: 0xff7a68 }
export const levelColor = (l) => (l === 'good' ? C.accent : l === 'slow' ? C.warn : C.bad)

/** Relógio de tela quadrada? A redonda tem largura e altura iguais. */
export const SQUARE = (() => { try { const i = getDeviceInfo(); return i.width !== i.height } catch (e) { return false } })()
export const MID = SQUARE ? (390 - 480) / 2 : 0 // textos e botões são escritos para 480 de largura e ficam centralizados na quadrada

const pic = (name) => 'e/' + name + '.png'
let live = []
export const keep = (w) => { live.push(w); return w }
/** Apaga uma peça só. */
export function remove(w) { live = live.filter((x) => x !== w); try { deleteWidget(w) } catch (e) {} }
export function clearScreen() { for (const w of live) try { deleteWidget(w) } catch (e) {} live = [] }

/** Já em pontos deste relógio, sem px(). */
export const rawRect = (x, y, w, h, color) => keep(createWidget(widget.FILL_RECT, { x, y, w, h, color, radius: 0 }))
export const rawImage = (name, x, y, w, h) => keep(createWidget(widget.IMG, { x, y, w, h, src: pic(name) }))

export const rect = (x, y, w, h, color, radius) => keep(createWidget(widget.FILL_RECT, { x: px(x), y: px(y), w: px(w), h: px(h), color, radius: px(radius || 0) }))
export const text = (x, y, w, h, size, color, str, o) =>
  keep(createWidget(widget.TEXT, { x: px(x + MID), y: px(y), w: px(w), h: px(h), text: str, text_size: px(size), color, align_h: (o && o.left && align.LEFT) || (o && o.right && align.RIGHT) || align.CENTER_H, align_v: align.CENTER_V, text_style: o && o.wrap ? text_style.WRAP : text_style.NONE }))
export const button = (x, y, w, h, str, primary, onTap, size) =>
  keep(createWidget(widget.BUTTON, { x: px(x + MID), y: px(y), w: px(w), h: px(h), text: str, text_size: px(size || (primary ? 32 : 28)), radius: px(Math.min(w, h) / 2), color: primary ? C.dark : C.ink, normal_color: primary ? C.accent : 0x1f2b22, press_color: primary ? 0x7fae7c : 0x35493a, click_func: onTap || (() => {}) }))
/** Imagem do estilo, sem ampliar. */
export const image = (name, x, y, w, h) => keep(createWidget(widget.IMG, { x: px(x), y: px(y), w: px(w), h: px(h), src: pic(name) }))
/** Botão desenhado: a imagem com final _p aparece enquanto o dedo está em cima. */
export const picButton = (name, x, y, w, h, onTap) =>
  keep(createWidget(widget.BUTTON, { x: px(x), y: px(y), w: px(w), h: px(h), text: '', normal_src: pic(name), press_src: pic(name + '_p'), click_func: onTap || (() => {}) }))
/** Área de toque invisível: BUTTON com imagem transparente, que recebe o toque no relógio. */
export const zone = (x, y, w, h, onTap) => keep(createWidget(widget.BUTTON, { x: px(x), y: px(y), w: px(w), h: px(h), text: '', normal_src: 'px.png', press_src: 'px.png', click_func: onTap || (() => {}) }))
