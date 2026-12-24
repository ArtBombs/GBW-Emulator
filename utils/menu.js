// Desenho do menu do RELÓGIO, no layout do ArtBombs: faixa com o logo, painel dos jogos (cresce com a lista) e painel dos ajustes.
// As medidas são do desenho de 480 de largura. No quadrado, textos e botões ficam centralizados e as molduras são próprias (gt.s).
import { prop } from '@zos/ui'
import { t } from '../shared/textos-relogio'
import { C, MID, SQUARE, button, clearScreen, image, rect, remove, text } from './ui'

const PINE = 0x809880, GOLD = 0xcca537
const GAME = 90 // cada jogo ocupa isto, e a moldura ganha um pedaço de lado do mesmo tamanho
const P = SQUARE ? { x1: 8, x2: 8, w1: 374, w2: 374, foot: 266 } : { x1: 26, x2: 25, w1: 428, w2: 429, foot: 305 } // moldura dos jogos, dos ajustes e altura dos controles

/** Moldura em pedaços: o topo, os lados repetidos e a base. Assim ela não vira uma imagem do tamanho do menu. */
function frame(n, x, y, w, base, sides, size) {
  image('menu_topo' + n, x, y, w, 40)
  for (let i = 0; i < sides; i++) { image('menu_esq' + n, x, y + 40 + i * size, 4, size + 1); image('menu_dir' + n, x + w - 4, y + 40 + i * size, 4, size + 1) }
  image('menu_base' + n, x, y + 40 + sides * size, w, base)
}
const title = (icon, x, y, w, h, str, cx) => { image(icon, x + MID, y, w, h); text(cx - 100, y - 4, 200, 46, 26, PINE, str) }

/**
 * games: [{ name, tap }]. settings: [{ label(), next() }], as duas primeiras dividem uma linha.
 * about: abre a tela Sobre, no fim dos ajustes.
 * Devolve say(texto) e light(aceso), que mexem no aviso e na luz sem redesenhar o menu.
 */
export function drawMenu(version, said, lit, games, settings, about) {
  clearScreen()
  text(140, 5, 200, 24, 14, PINE, version)
  rect(0, 31, SQUARE ? 390 : 480, 71, PINE)
  image('menu_logo', 114 + MID, 57, 251, 28)
  image('menu_led_apagado', 91 + MID, 130, 22, 22)
  const led = image('menu_led', 91 + MID, 130, 23, 22), light = (on) => led.setProperty(prop.VISIBLE, on)
  light(lit)
  const note = text(120, 108, 300, 66, 22, C.dim, said, { wrap: true })

  frame(1, P.x1, 177, P.w1, 131, games.length, GAME)
  title('menu_cartucho', 127, 200, 36, 41, t('meusJogos'), 272)
  let y = 263
  for (const g of games) { button(70, y, 340, 76, g.name, false, g.tap, 28); y += GAME }
  text(90, y + 3, 300, 62, 20, GOLD, t('dica'), { wrap: true })

  y = 375 + games.length * GAME
  frame(2, P.x2, y, P.w2, P.foot, 1, 436)
  title('menu_engrenagem', 126, y + 24, 38, 39, t('meusAjustes'), 264)
  settings.forEach((s, i) => {
    const row = i < 2 ? 0 : i - 1, at = [i === 1 ? 246 : 70, y + 84 + row * 66, i < 2 ? 164 : 340, 56]
    let w = null
    const put = () => { w = button(...at, s.label(), false, () => { s.next(); remove(w); put() }, 20) } // só este botão muda: o menu fica onde está
    put()
  })
  button(70, y + 84 + 5 * 66, 340, 56, t('sobre'), false, about, 20)
  rect(0, y + 476 + P.foot + 44, 1, 1, C.bg) // folga no fim, para a base aparecer inteira no vidro redondo
  return { say: (s) => note.setProperty(prop.TEXT, s), light }
}
