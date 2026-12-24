// A tela durante a partida: sempre ativa e no brilho máximo, se a pessoa quiser. Tudo volta ao que era quando o jogo fecha.
import { getAutoBrightness, getBrightness, pauseDropWristScreenOff, pausePalmScreenOff, resetDropWristScreenOff, resetPageBrightTime, resetPalmScreenOff, setAutoBrightness, setBrightness, setPageBrightTime, setWakeUpRelaunch } from '@zos/display'
import { readKey, writeKey } from './library'

export const YESNO = [{ name: ['Sim', 'Yes'] }, { name: ['Não', 'No'] }] // o primeiro é o padrão
const safe = (f) => { try { return f() } catch (e) { console.log('GBW', String((e && e.message) || e)) } }

/**
 * O brilho é um ajuste do relógio inteiro, não do app. O valor da pessoa fica guardado em `luz` antes da troca: se o relógio
 * reiniciar no meio da partida, o menu devolve na próxima vez.
 */
export function brightBack() {
  const old = readKey('luz', null)
  if (!old) return
  safe(() => setBrightness({ brightness: old.level }))
  safe(() => setAutoBrightness({ autoBright: !!old.auto }))
  writeKey('luz', 0)
}
export function screenOn() {
  safe(() => setWakeUpRelaunch({ relaunch: true }))
  if (readKey('ativa', 0) === 0) {
    safe(() => setPageBrightTime({ brightTime: 1800000 })) // tela ligada, mesmo com o braço parado
    safe(() => pauseDropWristScreenOff({ duration: 0 }))
    safe(() => pausePalmScreenOff({ duration: 0 }))
  }
  if (readKey('brilho', 0) === 0) safe(() => {
    const level = getBrightness(), auto = !!getAutoBrightness()
    if (!(level >= 0)) return // sem saber o valor da pessoa, não mexe
    if (!readKey('luz', null)) writeKey('luz', { level, auto })
    setAutoBrightness({ autoBright: false }) // com o automático ligado, setBrightness não faz nada
    setBrightness({ brightness: 100 })
  })
}
/** Sem isto a pausa valeria com o jogo já fechado, gastando bateria. */
export function screenBack() {
  brightBack()
  safe(() => resetPageBrightTime())
  safe(() => resetDropWristScreenOff())
  safe(() => resetPalmScreenOff())
  safe(() => setWakeUpRelaunch({ relaunch: false }))
}
