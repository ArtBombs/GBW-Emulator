// Tela Sobre do RELÓGIO, na diagramação dos outros apps do ArtBombs: versão, ícone e nome, texto, apoio com QR e assinatura.
// Tocar no apoio abre o QR grande; tocar no QR fecha. Deslizar para a direita volta ao menu.
import { GESTURE_RIGHT, offGesture, onGesture } from '@zos/interaction'
import { scrollTo, setScrollLock } from '@zos/page'
import { replace } from '@zos/router'
import { lang } from '../shared/idioma'
import { VERSION } from '../shared/jogos'
import { t } from '../shared/textos-relogio'
import { language } from '../utils/idioma'
import { C, MID, SQUARE, clearScreen, image, rect, text, zone } from '../utils/ui'

const safe = (f) => { try { return f() } catch (e) { console.log('GBW', String((e && e.message) || e)) } }
const PINE = 0x809880, GOLD = 0xcca537
// Alturas na tela redonda (480x480) e na quadrada (390x450)
const Y = SQUARE ? { version: 16, icon: 52, body: 150, link: 252, help: 306, author: 390, qr: 65 } : { version: 28, icon: 73, body: 174, link: 288, help: 348, author: 426, qr: 80 }

Page({
  build() {
    language()
    safe(() => { scrollTo({ y: 0 }); setScrollLock({ lock: true }) })
    safe(() => onGesture({ callback: (g) => { if (g !== GESTURE_RIGHT) return false; this.back(); return true } }))
    this.about()
  },
  onDestroy() { safe(() => offGesture()) },
  back() {
    if (this.open) return this.about()
    if (this.gone) return
    this.gone = true
    replace({ url: 'page/index' })
  },

  about() {
    this.open = false
    clearScreen()
    text(140, Y.version, 200, 28, 20, PINE, 'v' + VERSION)
    image('sobre_icone', 78 + MID, Y.icon, 78, 78)
    image('sobre_logo', 176 + MID, Y.icon + 15, 231, 26)
    text(178, Y.icon + 43, 230, 30, 22, C.dim, 'Retro Gaming', { left: true })
    text(SQUARE ? 60 : 40, Y.body, SQUARE ? 360 : 400, SQUARE ? 104 : 112, 20, C.ink, t('sobreTexto'), { wrap: true })
    text(40, Y.link, 400, 30, 20, GOLD, 'github.com/ArtBombs/GBW-Emulator')
    image('sobre_apoio_' + lang(), 146 + MID, Y.help, 185, 57)
    image('sobre_autor', 162 + MID, Y.author, 124, 21)
    zone(130 + MID, Y.help - 12, 217, 78, () => this.code())
  },
  /** O QR do tamanho que a câmera do celular lê. */
  code() {
    this.open = true
    clearScreen()
    rect(0, 0, SQUARE ? 390 : 480, SQUARE ? 450 : 480, C.bg)
    image('sobre_qr', 80 + MID, Y.qr, 320, 320)
    zone(0, 0, SQUARE ? 390 : 480, SQUARE ? 450 : 480, () => this.about())
  },
})
