// Velocidade prevista no Amazfit Balance, para o computador (tools/enviar-jogos.mjs): roda o jogo
// escondido e soma o trabalho de cada quadro. Não importe isto na página do celular.
// Calibração: 20854 de trabalho por quadro custaram 14,9 ms, medidos no relógio em 22/12/2026.
// Os 15% e os 1,9 ms são o resto (tela e sistema), ajustados às 12 partidas medidas na 0.3.0.
import { V, load, mapD, runFrame, setKeys, stat, tileD } from './core-contador.js'

/** pause: devolve o controle de vez em quando, para a tela não travar. limit em ms. */
export async function predict(u, pause, limit) {
  let worst = 0
  const began = Date.now()
  // Cada jogo entra na partida com um número diferente de toques em Start, e um toque a mais pode
  // deixá-lo na pausa. Vale a tentativa mais pesada, que é a que de fato jogou.
  for (const starts of [3, 4, 5]) {
    load(u)
    let from = 0, f = 0
    for (; f < 1600 && Date.now() - began < limit; f++) {
      if (f === 700) from = stat.work
      const t = f % 120
      setKeys(f < starts * 120 ? (t > 20 && t < 26 ? 128 : t > 70 && t < 76 ? 16 : 0) : (((f >> 4) & 15) < 11 ? 1 : 2) | (f % 50 < 8 ? 16 : 0))
      runFrame()
      mapD.fill(0); tileD.fill(0); V.mapN = V.tileN = 0
      if (f % 50 === 0) await pause()
    }
    if (f > 900) worst = Math.max(worst, (stat.work - from) / (f - 700))
  }
  return worst ? Math.min(1, 16.74 / (worst * (14.9 / 20854) * 1.15 + 1.9)) : 0
}
