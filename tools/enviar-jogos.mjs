// Manda jogos do computador para o relógio, pela rede Wi-Fi de casa.
// Uso: node tools/enviar-jogos.mjs "C:\pasta\dos\jogos"
//
// Abre uma página no navegador com a velocidade prevista de cada jogo e uma caixa para marcar
// quais enviar. O serviço do app Zepp, no celular, busca os marcados e repassa ao relógio.
// Aceita .gb e .zip, inclusive em subpastas. Em português ou inglês, conforme o sistema (ou --lang=en).
// Nada vai para a internet. Feche com Ctrl+C ou fechando a janela.
import { exec } from 'node:child_process'
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { networkInterfaces } from 'node:os'
import { join } from 'node:path'
import { lang, setLang } from '../shared/idioma.js'
import { VERSION } from '../shared/jogos.js'
import { predict } from '../shared/previsao.js'
import { t as phone } from '../shared/textos-celular.js'
import { PC, t } from '../shared/textos-pc.js'
import { feel, pct } from '../shared/verdict.js'
import { GAME_MAX, ZIP_MAX, gamesOf } from '../shared/zip.js'

const dir = process.argv[2], PORT = +(process.env.PORT || 8777), quiet = process.argv.includes('--sem-navegador')
setLang((process.argv.find((a) => a.startsWith('--lang=')) || '').slice(7) || Intl.DateTimeFormat().resolvedOptions().locale)
if (!dir || dir.startsWith('--')) { console.log(t('uso') + '\n  node tools/enviar-jogos.mjs "' + t('pasta') + '"'); process.exit(1) }

const games = [], refused = []
const walk = (d, deep) => {
  for (const name of readdirSync(d)) {
    const p = join(d, name)
    let s
    try { s = statSync(p) } catch (e) { continue }
    if (s.isDirectory()) { if (deep < 4) walk(p, deep + 1); continue }
    const zip = /\.zip$/i.test(name)
    if (!zip && !/\.gbc?$/i.test(name)) continue
    if (s.size > (zip ? ZIP_MAX : GAME_MAX)) { refused.push(name + ': ' + phone(zip ? 'zipGrande' : 'grande')); continue }
    const got = gamesOf(readFileSync(p), name)
    refused.push(...got.bad)
    for (const g of got.good) if (!games.some((x) => x.id === g.id)) games.push({ ...g, data: Buffer.from(g.data), file: name, guess: null, send: false, done: false })
  }
}
try { walk(dir, 0) } catch (e) { console.log(t('semPasta', e.message)); process.exit(1) }
if (!games.length) { console.log(t('nenhum')); for (const r of refused) console.log('  ' + r); process.exit(1) }
games.sort((a, b) => a.name.localeCompare(b.name))

// Endereços deste computador na rede, sem os virtuais, que o celular não alcança
const nets = Object.entries(networkInterfaces()).flatMap(([n, l]) => l.filter((a) => (a.family === 'IPv4' || a.family === 4) && !a.internal && !a.address.startsWith('169.254.')).map((a) => [n, a.address]))
const real = nets.filter(([n]) => !/vethernet|wsl|virtual|vmware|docker|hyper-v|vbox|tailscale|zerotier|vpn/i.test(n))
const ips = (real.length ? real : nets).map((x) => x[1]).sort((a, b) => b.startsWith('192.168.') - a.startsWith('192.168.'))
const address = (ips[0] || '127.0.0.1') + ':' + PORT
let seen = 0

const json = (res, o, code) => { res.writeHead(code || 200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)) }
const server = createServer((req, res) => {
  const u = new URL(req.url, 'http://x'), g = games.find((x) => x.id === u.searchParams.get('id'))
  const here = /^(::1|::ffff:127\.|127\.)/.test(req.socket.remoteAddress || '')
  if (u.pathname === '/lista') { if (!here) seen = Date.now(); return json(res, { app: 'gbw-emulator', games: games.filter((x) => x.send).map(({ id, name, size, guess }) => ({ id, name, size, guess: guess || 0 })) }) }
  if (u.pathname === '/parte' && g) { const at = Math.max(0, +u.searchParams.get('at') || 0); return json(res, { d: g.data.subarray(at, at + 65536).toString('base64') }) }
  if (u.pathname === '/entregue' && g) { g.send = false; g.done = true; console.log(t('chegou', g.name)); return json(res, { ok: 1 }) }
  if (u.pathname === '/estado') return json(res, { lang: lang(), address, others: ips.slice(1), seen, refused, games: games.map(({ data, ...x }) => ({ ...x, feel: x.guess === null ? '' : feel(x.guess) })) })
  // só este computador escolhe o que vai
  if (u.pathname === '/marcar' && g && here && req.method === 'POST') { g.send = u.searchParams.get('on') === '1'; if (g.send) g.done = false; return json(res, { ok: 1 }) }
  if (u.pathname === '/') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(readFileSync(new URL('../web/enviar.html', import.meta.url), 'utf8').replace('/*TEXTOS*/{}', JSON.stringify(PC))) }
  json(res, { error: '404' }, 404)
})
const browse = (then) => exec((process.platform === 'win32' ? 'start "" ' : process.platform === 'darwin' ? 'open ' : 'xdg-open ') + 'http://localhost:' + PORT, then || (() => {}))
server.on('error', (e) => {
  if (e.code !== 'EADDRINUSE') { console.log(e.message); process.exit(1) }
  console.log(t('jaAberto'))
  if (quiet) process.exit(1)
  browse(() => process.exit(0))
})
server.listen(PORT, '0.0.0.0', async () => {
  console.log('GBW Emulator ' + VERSION + ': ' + t('aceitos', games.length, refused.length) + '\n')
  console.log(t('digite', address))
  if (ips.length > 1) console.log(t('outros', ips.slice(1).map((x) => x + ':' + PORT).join('  ')))
  console.log(t('marque', 'http://localhost:' + PORT))
  console.log(t('rede') + '\n')
  if (!quiet) browse()
  const pause = () => new Promise((r) => setImmediate(r))
  for (const g of games) { try { g.guess = await predict(g.data, pause, 15000) } catch (e) { g.guess = 0 } }
  const lines = [...games].sort((a, b) => b.guess - a.guess).map((g) => pct(g.guess).padStart(5) + '  ' + g.name.padEnd(26) + feel(g.guess).padEnd(28) + Math.round(g.size / 1024) + ' KB')
  const report = t('relatorio') + '\n\n' + lines.join('\n') + (refused.length ? '\n\n' + t('recusados') + '\n' + refused.map((r) => '  ' + r).join('\n') : '') + '\n'
  console.log(report)
  try { writeFileSync(new URL('../previsao.txt', import.meta.url), report) } catch (e) {}
})
