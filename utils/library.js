// Jogos guardados no relógio: os do pacote e os que vieram do celular.
import { O_CREAT, O_RDONLY, O_RDWR, O_TRUNC, closeSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, renameSync, rmSync, statSync, writeSync } from '@zos/fs'
import { localStorage } from '@zos/storage'
import { t } from '../shared/textos-relogio'
import { INCLUDED, crcAdd, crcEnd, pageOf, titleOf } from '../shared/jogos'

const DIR = 'jogos/', BANK = 0x4000, BLOCK = 0x10000
const quiet = (f, or) => { try { return f() } catch (e) { return or } }
// O relógio guarda todas as chaves num arquivo só e, se travar na hora errada, perde todas. O que faz falta tem uma cópia aqui.
const COPY = 'lista.json', SAFE = ['jogos', 'tela', 'estilo', 'controle', 'cores', 'brilho', 'ativa', 'luz', 'dev']
let kept = null
function copy() {
  if (!kept) kept = quiet(() => { const u = new Uint8Array(readFileSync({ path: DIR + COPY })); let s = ''; for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return JSON.parse(s) }, null) || {}
  return kept
}
export function readKey(k, or) {
  const s = quiet(() => localStorage.getItem(k, ''), '')
  return (s ? quiet(() => JSON.parse(s), null) : SAFE.indexOf(k) >= 0 ? copy()[k] : null) || or
}
export function writeKey(k, v) {
  if (SAFE.indexOf(k) >= 0) quiet(() => {
    copy()[k] = v
    const s = JSON.stringify(kept).replace(/[^ -~]/g, (c) => '\\u' + ('000' + c.charCodeAt(0).toString(16)).slice(-4)), u = new Uint8Array(s.length)
    for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i)
    const w = writer(COPY); w.add(u.buffer, 0, u.length); w.close()
  })
  quiet(() => localStorage.setItem(k, JSON.stringify(v)))
}

const sizeOf = (id) => quiet(() => statSync({ path: DIR + id + '.gb' }).size, 0) || 0
/** 16 bytes do cabeçalho, sem ler o jogo inteiro. */
function title(id) {
  return quiet(() => {
    const u = new Uint8Array(16), fd = openSync({ path: DIR + id + '.gb', flag: O_RDONLY })
    try { readSync({ fd, buffer: u.buffer, options: { offset: 0, length: 16, position: 0x134 } }) } finally { closeSync({ fd }) }
    return titleOf(u)
  }, '')
}
/**
 * Jogos que vieram do celular. Quem manda são os arquivos: se a lista se perder, ela se refaz por eles, com o nome que está no
 * cabeçalho (found) até o celular dizer o nome certo.
 */
export function received() {
  const old = readKey('jogos', []), files = quiet(() => readdirSync({ path: 'jogos' }), null) || []
  const list = old.filter((g) => files.indexOf(g.id + '.gb') >= 0 || sizeOf(g.id) > 0)
  for (const f of files) {
    const id = f.slice(0, -3)
    if (!/^[0-9a-f]{8}\.gb$/.test(f) || list.some((g) => g.id === id)) continue
    const size = sizeOf(id)
    if (size >= 0x8000) list.push({ id, name: title(id).toLowerCase().replace(/(^|[ .])[a-z]/g, (c) => c.toUpperCase()) || t('jogo', id), size, found: 1 })
  }
  if (list.length !== old.length || list.some((g) => g.found && old.indexOf(g) < 0) || (list.length && !copy().jogos)) writeKey('jogos', list)
  return list
}
/** Guarda um jogo na lista, ou troca o que já está nela. */
export const remember = (g) => writeKey('jogos', received().filter((x) => x.id !== g.id).concat([g]))
/** Página que roda o jogo: cada grupo tem um núcleo só com os atalhos dele. */
export const pageFor = (g) => (!g || g.file ? 'page/game' : pageOf(title(g.id)))
export const allGames = () => received().concat(INCLUDED)
export const find = (id) => allGames().filter((g) => g.id === id)[0]
export const drop = (p) => quiet(() => rmSync({ path: p }))

export function forget(id) {
  drop(DIR + id + '.gb'); drop(DIR + id + '.sav'); drop(DIR + id + '.tmp')
  writeKey('jogos', received().filter((g) => g.id !== id))
}

/** Abre um jogo para o núcleo. Os grandes ficam no arquivo e são lidos aos poucos. */
export function openGame(g) {
  if (g.file) return { first: new Uint8Array(readFileSync({ path: 'assets://raw/' + g.file })), banks: 2, fetch: null, close() {} }
  const fd = openSync({ path: DIR + g.id + '.gb', flag: O_RDONLY })
  if (!(fd >= 0)) throw Error(t('semArquivo'))
  const read = (buffer, position, length) => { const n = readSync({ fd, buffer, options: { offset: 0, length, position } }); if (n !== length) throw Error(t('leitura', n, length)) }
  const first = new Uint8Array(0x8000)
  read(first.buffer, 0, 0x8000)
  return { first, banks: g.size >> 14, fetch: (b, into) => read(into.buffer, b * BANK, BANK), close: () => quiet(() => closeSync({ fd })) }
}
export function readSave(id) {
  return quiet(() => { const s = statSync({ path: DIR + id + '.sav' }); return s && s.size ? new Uint8Array(readFileSync({ path: DIR + id + '.sav' })) : null }, null)
}
export function writeSave(id, u) {
  if (!u) return
  quiet(() => mkdirSync({ path: 'jogos' }))
  const w = writer(id + '.sav')
  w.add(u.buffer, 0, u.length); w.close()
}
/** Grava em arquivo temporário e só troca o nome no fim: transferência cortada não vira jogo. */
export function writer(name) {
  quiet(() => mkdirSync({ path: 'jogos' }))
  const tmp = DIR + 'novo.tmp', fd = openSync({ path: tmp, flag: O_RDWR | O_CREAT | O_TRUNC })
  if (!(fd >= 0)) throw Error(t('semEspaco', fd))
  return {
    add(buffer, offset, length) { const n = writeSync({ fd, buffer, options: { offset, length } }); if (n !== length) throw Error(t('semEspaco', n + '/' + length)) },
    close() { closeSync({ fd }); drop(DIR + name); renameSync({ oldPath: tmp, newPath: DIR + name }) },
    cancel() { quiet(() => closeSync({ fd })); drop(tmp) },
  }
}
/**
 * Jogo chegando do celular. O arquivo é fechado a cada 64 KB, então o que já veio sobrevive se o app
 * fechar ou o relógio desligar, e a próxima vez continua dali (`at`), um bloco antes por segurança.
 */
export function incoming(g) {
  quiet(() => mkdirSync({ path: 'jogos' }))
  drop(DIR + 'novo.tmp') // sobra de transferência cortada até a 0.6.0
  const path = DIR + g.id + '.tmp', s = quiet(() => statSync({ path }), null), had = s && s.size ? s.size : 0
  const at = had > g.size ? 0 : Math.max(0, ((had / BLOCK) | 0) - 1) * BLOCK
  const open = (flag) => { const f = openSync({ path, flag }); if (!(f >= 0)) throw Error(t('semEspaco', f)); return f }
  let fd = open(at ? O_RDWR : O_RDWR | O_CREAT | O_TRUNC)
  const shut = () => { if (fd >= 0) closeSync({ fd }); fd = -1 }
  return {
    at,
    add(buffer, offset, length, position) {
      if (fd < 0) fd = open(O_RDWR)
      const n = writeSync({ fd, buffer, options: { offset, length, position } })
      if (n !== length) throw Error(t('semEspaco', n + '/' + length))
      if ((position + length) % BLOCK === 0) shut()
    },
    /** Lê tudo de volta e compara com a soma do original, que é o próprio id. rest: pausa para a tela. */
    async same(rest) {
      shut(); fd = open(O_RDONLY)
      const u = new Uint8Array(BANK)
      let c = -1
      for (let p = 0; p < g.size; p += BANK) {
        if (readSync({ fd, buffer: u.buffer, options: { offset: 0, length: BANK, position: p } }) !== BANK) break
        c = crcAdd(c, u)
        await rest((p + BANK) / g.size)
      }
      shut()
      return crcEnd(c) === g.id
    },
    done() { shut(); drop(DIR + g.id + '.gb'); renameSync({ oldPath: path, newPath: DIR + g.id + '.gb' }) },
    pause() { quiet(shut) },
    cancel() { quiet(shut); drop(path) },
  }
}
/** Apaga pedaços de jogos que saíram da fila. */
export function cleanParts(keep) {
  for (const n of quiet(() => readdirSync({ path: 'jogos' }), null) || []) if (/\.tmp$/.test(n) && keep.indexOf(n.slice(0, -4)) < 0) drop(DIR + n)
}
