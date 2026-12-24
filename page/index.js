// Menu do RELÓGIO: lista de jogos e conversa com o celular (recebe jogos, entrega medições).
// O jogo em si roda em page/game.js, sem a biblioteca de mensagens na memória.
import { BasePage } from '@zeppos/zml/base-page'
import { resetPageBrightTime, setPageBrightTime } from '@zos/display'
import { GESTURE_LEFT, offGesture, onGesture } from '@zos/interaction'
import { scrollTo, setScrollLock } from '@zos/page'
import { replace } from '@zos/router'
import { pick } from '../shared/idioma'
import { PART, VERSION, check } from '../shared/jogos'
import { t } from '../shared/textos-relogio'
import { pct } from '../shared/verdict'
import { language } from '../utils/idioma'
import { allGames, cleanParts, find, forget, incoming, pageFor, readKey, received, remember, writeKey } from '../utils/library'
import { CONTROLS, SIZES, STYLES, TINTS } from '../utils/layout'
import { calm, link } from '../utils/link'
import { drawMenu } from '../utils/menu'
import { cleanFiles } from '../utils/stage'
import { YESNO, brightBack } from '../utils/tela'
import { clearScreen } from '../utils/ui'

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const safe = (f) => { try { return f() } catch (e) { console.log('GBW', String((e && e.message) || e)) } }

Page(
  BasePage({
    build() {
      this.alive = true
      this.lang = language()
      safe(() => setScrollLock({ lock: false }))
      safe(() => cleanFiles())
      brightBack() // se o relógio reiniciou no meio de uma partida
      safe(() => calm(this.messaging))
      safe(() => onGesture({ callback: (g) => { if (g !== GESTURE_LEFT) return false; this.about(); return true } })) // deslizar para a esquerda abre o Sobre
      this.home()
      this.sync()
    },
    onDestroy() { this.alive = false; safe(() => offGesture()) },
    about() { this.go('page/sobre') },

    home() {
      safe(() => scrollTo({ y: 0 }))
      const dev = readKey('dev', 0), speed = dev ? readKey('vel', {}) : {}
      const games = allGames().map((g) => {
        const v = speed[g.id], name = g.name.length > 17 ? g.name.slice(0, 16) + '…' : g.name
        return { name: v ? name + '  ' + pct(v) : name, tap: () => this.open(g.id) }
      })
      const now = (key, list) => readKey(key, 0) % list.length
      const settings = [['tela', SIZES], ['estilo', STYLES], ['controle', CONTROLS], ['cores', TINTS], ['brilho', YESNO], ['ativa', YESNO]].map(([key, list]) => ({
        label: () => t(key, pick(list[now(key, list)].name)), next: () => writeKey(key, (now(key, list) + 1) % list.length),
      }))
      this.menu = drawMenu('v' + VERSION + (dev ? ' DEV' : ''), this.said || t('procurando'), !!this.linked, games, settings, () => this.about())
    },
    say(s) { this.said = s; safe(() => this.menu.say(s)) },
    /** A luz do menu acende com o celular respondendo. */
    light(on) { this.linked = on; safe(() => this.menu.light(on)) },
    open(id) { this.go(pageFor(find(id)), { id }) },
    go(url, params) {
      if (!this.alive) return
      if (this.busy) return this.say(t('espere'))
      this.alive = false
      clearScreen() // solta as imagens do menu antes de o jogo pedir memória
      replace({ url, params: JSON.stringify(params || {}) })
    },

    /**
     * Pergunta se o modo desenvolvedor está ligado no celular e, se estiver, entrega as medições guardadas. Vem antes da lista, que
     * pode demorar esperando o computador. Com o modo desligado, elas não saem do relógio. Devolve quantas entregou.
     */
    async report() {
      const dev = (await this.request({ method: 'ola', params: { lang: this.lang } }, { timeout: 20000 })).dev ? 1 : 0, sessions = readKey('sessoes', [])
      if (dev !== readKey('dev', 0)) { writeKey('dev', dev); if (this.alive) this.home() }
      if (!dev || !sessions.length) return 0
      await this.request({ method: 'medicoes', params: { sessions } }, { timeout: 12000 })
      const last = sessions[sessions.length - 1].date
      writeKey('sessoes', readKey('sessoes', []).filter((s) => s.date > last)) // uma partida pode ter acabado enquanto isso
      return sessions.length
    },
    /** Entrega as medições, apaga o que foi removido no celular e busca o que falta. */
    async sync() {
      let news, sent = 0
      const have = received(), mine = have.map((g) => g.id)
      try {
        sent = await this.report()
        if (!this.alive) return
        this.light(true)
        if (sent) this.say(t('enviadas'))
        news = await this.request({ method: 'lista', params: { mine, have, lang: this.lang } }, { timeout: 20000 })
      } catch (e) {
        if (this.alive && !sent) { this.light(false); this.say(t('abraZepp')) }
        return
      }
      if (!this.alive) return
      let changed = false
      for (const id of news.remove || []) if (mine.indexOf(id) >= 0) { forget(id); changed = true }
      for (const g of received()) if (g.found && news.names && news.names[g.id]) { remember({ id: g.id, name: news.names[g.id], size: g.size }); changed = true }
      const wanted = (news.games || []).filter((g) => mine.indexOf(g.id) < 0)
      if (!news.note) safe(() => cleanParts(wanted.map((g) => g.id))) // com o computador desligado, a fila está incompleta
      if (!wanted.length) { this.say(t(sent ? 'enviadas' : news.note ? 'semPc' : 'conectado')); if (changed) this.home(); return }
      this.busy = true
      safe(() => setPageBrightTime({ brightTime: 600000 }))
      let error = ''
      for (const g of wanted) {
        try { await this.receive(g); changed = true } catch (e) { error = String((e && e.message) || e); console.log('GBW', error) }
        if (!this.alive) return
      }
      this.busy = false
      safe(() => resetPageBrightTime())
      this.said = error || t('pronto')
      this.home()
    },
    async receive(g) {
      const ask = link(this.messaging), file = incoming(g), room = new Uint8Array(PART + 4) // um só espaço para todos os pedaços
      const say = (key, x) => this.say(t(key, g.name, pct(x > 1 ? 1 : x)))
      let broken = false
      try {
        for (let at = file.at; at < g.size; at += PART) {
          const n = Math.min(PART, g.size - at)
          await this.part(ask, g.id, at, n, room)
          file.add(room.buffer, 4, n, at)
          if (!this.alive) throw Error(t('interrompido'))
          say('recebendo', (at + PART) / g.size)
        }
        // Cada pedaço já foi conferido ao chegar. Só confere tudo se parte dele é de uma vez anterior.
        if (file.at && !(await file.same((x) => { say('conferindo', x); return wait(10) }))) { broken = true; throw Error(t('comErro')) }
        file.done()
      } catch (e) {
        if (broken) file.cancel(); else file.pause() // o que já chegou fica guardado para continuar depois
        this.tell('falhou', { id: g.id, error: String((e && e.message) || e) })
        throw e
      }
      remember({ id: g.id, name: g.name, size: g.size })
      await this.tell('recebido', { id: g.id })
    },
    /** Um pedaço em `room`: 4 bytes de conferência e os dados. O Bluetooth engasga, então insiste. */
    async part(ask, id, at, n, room) {
      let why = t('semResposta')
      for (let i = 0; i < 4 && this.alive; i++) {
        try {
          const u = await ask('parte', { id, at }, 12000)
          if (u.length === n + 4) {
            room.set(u)
            if ((room[0] | (room[1] << 8) | (room[2] << 16) | (room[3] << 24)) === check(room, 4, n + 4)) return
          }
          why = t('incompleto', u.length)
        } catch (e) { why = String((e && e.message) || e) }
        await wait(500)
      }
      throw Error(why)
    },
    tell(method, params) { return this.request({ method, params }, { timeout: 12000 }).catch(() => {}) },
  }),
)
