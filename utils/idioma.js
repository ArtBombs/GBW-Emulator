// Idioma do relógio. Cada página tem a sua cópia dos textos, então cada uma chama language() ao abrir.
import { getLanguage } from '@zos/settings'
import { lang, setLang } from '../shared/idioma'

const PT = [15, 20] // português de Portugal e do Brasil, na tabela de getLanguage
export function language() {
  let c = -1
  try { c = getLanguage() } catch (e) {}
  setLang(PT.indexOf(+c) >= 0 ? 'pt' : 'en')
  return lang()
}
