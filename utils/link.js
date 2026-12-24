// Pede pedaços de jogo ao celular direto no transporte da ZML.
// O request() da ZML serve para recado curto. A cada chamada ele refaz a apresentação com o celular,
// repassa a resposta por uma mensagem interna do sistema e deixa uns 10 KB presos na memória (promessa
// que aponta para si mesma). Num jogo de 1 MB são 128 chamadas: o relógio reiniciava perto de 83%.
import { t } from '../shared/textos-relogio'

let next = 1000000 + (Date.now() % 1000000000) // não repete número entre uma abertura do app e outra

/** Resposta atrasada (de um pedido que já desistiu, ou de antes de o relógio reiniciar) é ignorada. Na ZML ela dá erro. */
export function calm(messaging) {
  const wire = messaging.transport
  wire.onResponse = (m) => { const slot = wire.handlers.get(m.traceId); if (slot && slot.handler) slot.handler(m) }
}
/** Devolve ask(método, dados, espera em ms), que entrega os bytes da resposta. */
export function link(messaging) {
  const wire = messaging.transport
  let ready = false
  return async (method, params, ms) => {
    if (!ready) { await wire.fork(5000); ready = true }
    wire.errorIfBleDisconnect(); wire.errorIfSideServiceDisconnect()
    const id = next++
    let timer = 0
    const answer = new Promise((ok, no) => {
      wire.handlers.set(id, { handler: (m) => ok(m.payload), task: null })
      timer = setTimeout(() => no(Error(t('semResposta'))), ms)
    })
    try {
      wire.sendJson({ requestId: id, json: { method, params }, type: 1, contentType: 2, dataType: 3 })
      return await answer
    } catch (e) {
      ready = false // a próxima tentativa se apresenta de novo
      throw e
    } finally { clearTimeout(timer); wire.handlers.delete(id) }
  }
}
