// Texto das medições (modo desenvolvedor), igual no celular e nas ferramentas do computador.
import { lang } from './idioma.js'
import { t } from './textos-celular.js'

export const pct = (v) => Math.round((v || 0) * 100) + '%'
const n1 = (v) => { const s = (Math.round((v || 0) * 10) / 10).toString(); return lang() === 'pt' ? s.replace('.', ',') : s }
const p2 = (v) => String(v).padStart(2, '0')

export const feel = (v) => t(v >= 0.95 ? 'normal' : v >= 0.8 ? 'quase' : v >= 0.5 ? 'camera' : 'lento')
export function toText(r) {
  const d = new Date(r.date), day = p2(d.getDate()), month = p2(d.getMonth() + 1)
  const l = [
    r.name + ': ' + pct(r.speed) + ', ' + feel(r.speed),
    t('m1', lang() === 'pt' ? day + '/' + month : d.getFullYear() + '-' + month + '-' + day, p2(d.getHours()) + ':' + p2(d.getMinutes()), Math.round(r.secs), r.device, r.version),
    t('m2', pct(r.worst), n1(r.fps), n1(r.emuMs), n1(r.drawMs), n1(r.gapMs)) + t('m3', n1(r.busyMs), n1(r.flipMs), n1(r.calmMs), n1(r.swapN), n1(r.flipN)),
    t('m4', r.size || '320', r.bg, n1(r.bgMs), r.patches || 0, n1(r.patchMs), r.sprites, n1(r.spriteMs), r.spare || 1) + t('m5', n1(r.swaps), r.bankUs ? t('cada', r.bankUs) : '', r.reads, r.slots, r.cuts || 0),
  ]
  if (r.err) l.push(t('erro', r.err))
  return l.join('\n')
}
