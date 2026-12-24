// A partida, no RELÓGIO. Ela é sempre medida, e o menu entrega o resultado ao celular se o modo desenvolvedor estiver ligado lá.
// `core` é o núcleo do grupo do jogo: cada página de page/game*.js entrega o seu.
import { getDeviceInfo } from '@zos/device'
import { offDigitalCrown, offGesture, onDigitalCrown, onGesture } from '@zos/interaction'
import { scrollTo, setScrollLock } from '@zos/page'
import { replace } from '@zos/router'
import { event } from '@zos/ui'
import { colors } from '../shared/cores'
import { VERSION } from '../shared/jogos'
import { t } from '../shared/textos-relogio'
import { chipName } from '../shared/tga'
import { createVideo } from '../shared/video'
import { language } from './idioma'
import { find, openGame, readKey, readSave, writeKey, writeSave } from './library'
import { PER_MS, createRunner } from './runner'
import { layoutOf } from './layout'
import { cleanFiles, createStage } from './stage'
import { screenBack, screenOn } from './tela'
import { C, SQUARE, button, clearScreen, image, picButton, text, zone } from './ui'

const K = { RIGHT: 1, LEFT: 2, UP: 4, DOWN: 8, A: 16, B: 32, SELECT: 64, START: 128 }
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const r2 = (v) => Math.round(v * 100) / 100
const safe = (f) => { try { return f() } catch (e) { console.log('GBW', String((e && e.message) || e)) } }

export const gamePage = (core) => ({
  onInit(params) { try { this.want = JSON.parse(params) } catch (e) { this.want = {} } },
  build() {
    this.alive = true
    language()
    screenOn()
    // o cenário do jogo é maior que a tela; sem a trava, o dedo rolaria a página
    safe(() => { scrollTo({ y: 0 }); setScrollLock({ lock: true }) })
    safe(() => onGesture({ callback: () => true })) // sem isto, arrastar para a direita fecha o app
    this.start()
  },
  onDestroy() { this.finish() },

  async start() {
    try {
      const g = (this.game = find(this.want.id))
      if (!g) throw Error(t('semJogo'))
      text(60, 200, 360, 60, 30, C.ink, t('abrindo', g.name), { wrap: true })
      await wait(60)
      if (!this.alive) return
      this.boot()
      core.setSave(readSave(g.id))
      clearScreen()
      this.layout = layoutOf(readKey('tela', 0), readKey('estilo', 0), readKey('controle', 0), SQUARE)
      if (readKey('cores', 0) === 0) { const c = colors(core); this.layout.shades = c.bg; this.layout.objects = c.obj; this.layout.scene = c.scene }
      this.stage = createStage(this.layout)
      this.video = createVideo(this.stage.io, core)
      this.play()
    } catch (e) { this.fail(e) }
  },
  boot() {
    if (this.source) this.source.close()
    const s = (this.source = openGame(this.game))
    core.load(s.first, s.banks, s.fetch)
    s.first = null
  },
  fail(e) {
    let msg = String((e && e.message) || e)
    const began = !!this.runner
    console.log('GBW erro', msg)
    clearScreen() // primeiro solta as imagens: se faltou memória, o resto precisa dela
    this.finish()
    if (/memory/i.test(msg)) msg = t('semMemoria')
    if (began) msg += ' ' + t('guardado')
    text(60, 130, 360, 50, 34, C.bad, t(began ? 'parou' : 'naoAbriu'))
    text(60, 190, 360, 120, 24, C.ink, msg, { wrap: true })
    button(120, 330, 240, 72, t('voltar'), true, () => replace({ url: 'page/index' }))
  },
  /** Para o jogo, guarda o progresso e a medição. Pode ser chamado mais de uma vez. */
  finish() {
    if (!this.alive) return
    this.alive = false
    if (this.runner) this.runner.stop()
    if (this.game) safe(() => writeSave(this.game.id, core.getSave()))
    if (this.source) this.source.close()
    safe(() => this.report())
    // Solta a memória já, sem esperar o relógio desmontar a página
    core.unload()
    this.video = this.stage = this.runner = null
    cleanFiles()
    safe(() => offGesture())
    safe(() => offDigitalCrown())
    screenBack()
  },
  leave() { this.finish(); replace({ url: 'page/index' }) },

  play() {
    let held = 0, tapped = 0
    const bind = (w, bit) => {
      const down = () => { held |= bit; tapped |= bit }, up = () => { held &= ~bit }
      w.addEventListener(event.CLICK_DOWN, down)
      w.addEventListener(event.CLICK_UP, up)
      w.addEventListener(event.MOVE_OUT, up)
    }
    const L = this.layout, z = L.touch, P = L.pics
    for (const k in L.arrows) { const side = k === 'esq' || k === 'dir'; image('seta_' + k, ...L.arrows[k], side ? 13 : 14, side ? 14 : 13) }
    bind(zone(...z.left), K.LEFT)
    bind(zone(...z.right), K.RIGHT)
    bind(zone(...z.up), K.UP)
    bind(zone(...z.down), K.DOWN)
    bind(zone(...z.sel), K.SELECT)
    bind(zone(...z.sta), K.START)
    if (z.a) bind(zone(...z.a), K.A)
    if (z.b) bind(zone(...z.b), K.B)
    zone(...L.leave, () => this.leave())
    bind(picButton(P.select, ...L.select, 76, 53), K.SELECT)
    bind(picButton(P.start, ...L.start, 76, 53), K.START)
    bind(picButton(P.b, ...L.b), K.B)
    bind(picButton(P.a, ...L.a), K.A)
    if (z.dip) bind(zone(...z.dip), K.DOWN)
    picButton('exit', ...L.exit, 78, 31, () => this.leave())
    let turned = 0
    safe(() => onDigitalCrown({ callback: (key, degree) => { // coroa: sentido horário move para a direita
      const now = Date.now()
      if (!degree || now - turned < 90) return
      turned = now
      tapped |= degree < 0 ? K.RIGHT : K.LEFT
    } }))
    // os primeiros segundos analisam o código do jogo; a medida começa depois deles
    this.watch(() => held | tapped, (s, n) => { if (n) tapped = 0; return s.frames >= 120 })
  },

  /** Roda o jogo e acumula a medição. ready(s, n) diz quando ela começa. */
  watch(keys, ready) {
    const m = (this.meter = { from: null, worst: 9, last: null, at: 0, c: 0 })
    this.runner = createRunner(core, this.video, keys, (s, n) => {
      if (!this.alive) return false
      const now = Date.now(), ok = ready(s, n)
      if (!m.at) { m.at = now; m.c = s.cycles }
      if (ok && !m.from) { m.from = { t: now, c: s.cycles, f: s.frames, emu: s.emu, draw: s.draw, gap: s.gap, p: s.passes, sw: core.stat.swaps }; m.at = now; m.c = s.cycles }
      if (now - m.at >= 1000) {
        const v = (s.cycles - m.c) / ((now - m.at) * PER_MS)
        if (m.from && v < m.worst) m.worst = v
        m.at = now; m.c = s.cycles
      }
    }, (e) => this.fail(e))
  },
  report() {
    const m = this.meter, s = this.runner && this.runner.stats
    if (!m || !m.from || !s) return
    const a = m.from, now = Date.now(), ms = now - a.t, f = s.frames - a.f, p = s.passes - a.p
    if (ms < 5000 || !f || !p) return // curta demais para dizer algo
    const stat = core.stat, info = getDeviceInfo() || {}, cost = this.stage.cost, count = this.video.count
    const r = {
      version: VERSION, date: now, device: (info.deviceName || '') + ' ' + chipName(), id: this.game.id, name: this.game.name, secs: r2(ms / 1000),
      speed: r2((s.cycles - a.c) / (ms * PER_MS)), fps: r2((p * 1000) / ms),
      emuMs: r2((s.emu - a.emu) / f), drawMs: r2((s.draw - a.draw) / p), gapMs: r2((s.gap - a.gap) / p),
      size: this.layout.name + ' ' + this.layout.style + (this.layout.objects ? ' ' + t('emCores') : ''), swapN: r2(count.swaps / (s.passes || 1)), busyMs: r2(count.busy / (count.busyN || 1)), calmMs: r2(count.calm / (count.calmN || 1)), flipN: r2(count.flips / (s.passes || 1)), flipMs: r2(count.flip / (count.flipN || 1)), spare: this.stage.io.spare, patches: count.patches, patchMs: r2(cost.patches / (count.patches || 1)), bg: count.bg, bgMs: r2(cost.bg / (count.bg || 1)), sprites: count.sprites, spriteMs: r2(cost.sprites / (count.sprites || 1)),
      swaps: r2((stat.swaps - a.sw) / f), reads: stat.reads, slots: stat.slots, cuts: stat.cuts, err: s.err || (count.lost ? t('semImagem', count.lost, String((count.why && count.why.message) || count.why)) : ''),
    }
    r.worst = r2(m.worst > 8 ? r.speed : m.worst)
    const from = Date.now()
    let k = 0, q = 0
    safe(() => { while (Date.now() - from < 30 && (q = core.flipBanks(8))) k += q }) // custo de trocar de banco, medido com o jogo já parado
    r.bankUs = k ? Math.round(((Date.now() - from) * 1000) / k) : 0
    console.log('GBW', JSON.stringify(r))
    writeKey('sessoes', readKey('sessoes', []).concat([r]).slice(-10))
    const v = readKey('vel', {}); v[r.id] = r.speed; writeKey('vel', v)
  },
})
