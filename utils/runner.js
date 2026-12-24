// O ritmo do jogo. O relógio só desenha quando o JavaScript devolve o controle, e cada
// devolução custa alguns milissegundos. Então cada passada roda os quadros que faltam até o
// tempo real, atualiza a tela uma vez e devolve o controle.

const now = Date.now // nomes do sistema custam caro dentro do pacote do zeus
export const PER_MS = 1048.576 // ciclos do jogo por milissegundo
const FRAME = 17556, MOST = 6 // no máximo 6 quadros por passada, ou ~85 ms (60 em jogo que rola), para a tela e o toque não travarem

/** onBreak: a emulação falhou, quase sempre por falta de memória. */
export function createRunner(core, video, keysAt, onPass, onBreak) {
  const runFrame = core.runFrame, setKeys = core.setKeys
  const s = { frames: 0, cycles: 0, emu: 0, draw: 0, gap: 0, passes: 0, err: '' }
  let alive = true, due = 0, last = 0, left = 0, asked = 0
  const tick = () => {
    if (!alive) return
    const a = now()
    if (last) {
      due += (a - last) * PER_MS
      const g = a - left - asked
      if (g > 0) { s.gap += g; video.after(g) }
    } else due = FRAME
    last = a
    if (due > FRAME * 8) due = FRAME * 8 // travou: segue daqui, sem disparar para recuperar
    const long = video.rolls() ? 60 : 85
    let n = 0
    try {
      while (due >= FRAME && n < MOST && (n === 0 || now() - a < long)) {
        setKeys(keysAt(s.frames, n))
        const used = runFrame()
        due -= used; s.cycles += used; s.frames++; n++
      }
    } catch (e) { // sem isto o laço morria calado e a tela ficava congelada
      alive = false; s.err = String((e && e.message) || e)
      onBreak(e)
      return
    }
    const b = now()
    if (n) {
      try { const late = due >= FRAME; video.present(b, late ? 100 : 60, late) } catch (e) { s.err = String((e && e.message) || e) }
      s.passes++
    }
    const c = now()
    s.emu += b - a; s.draw += c - b
    if (onPass(s, n) === false) alive = false
    if (!alive) return
    left = now()
    asked = due >= FRAME ? 0 : (((FRAME - due) / PER_MS) | 0) - (left - last)
    if (asked < 0) asked = 0
    setTimeout(tick, asked)
  }
  setTimeout(tick, 0)
  return { stats: s, stop() { alive = false } }
}
