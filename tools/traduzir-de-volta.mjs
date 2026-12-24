// Para os testes: leva o que o app mostra em inglês de volta ao português, para a mesma conferência valer nos dois idiomas.
import { readFileSync } from 'node:fs'
const table = (f) => new Function('texts', readFileSync(new URL('../shared/' + f, import.meta.url), 'utf8').replace(/^import .*$/gm, '').replace('export const t =', 'return'))((x) => x)
const PAIRS = [...Object.values(table('textos-relogio.js')), ...Object.values(table('textos-celular.js')), ['Preto', 'Black'], ['Clássico', 'Classic'], ['Centralizado', 'Centered'], ['do jogo', 'original'], ['4 tons', '4 shades'], ['Sim', 'Yes'], ['Não', 'No']]
  .map(([pt, en]) => { const q = en.replace(/[.*+?^$()|[\]\\]/g, '\\$&'); return { pt, en, order: (en.match(/\{\d\}/g) || []).map((x) => +x[1]), all: new RegExp('^' + q.replace(/\{\d\}/g, '(.*?)') + '$', 's'), some: new RegExp(q.replace(/\{\d\}/g, '(.+?)')) } })
  .sort((a, b) => b.en.length - a.en.length)
export const seen = new Set()
export const missing = () => PAIRS.filter((p) => !seen.has(p.en)).map((p) => p.en)
export function back(s) {
  const put = (p, m, f) => { seen.add(p.en); return p.pt.replace(/\{(\d)\}/g, (x, n) => f(m[1 + p.order.indexOf(+n)])) }
  if (!s) return ''
  for (const p of PAIRS) { const m = s.match(p.all); if (m) return put(p, m, back) }
  for (const p of PAIRS) if (p.en.length > 9) { const m = s.match(p.some); if (m) s = s.replace(m[0], put(p, m, (x) => x)) }
  return s
}
