// ARQUIVO GERADO por tools/gen-core.mjs. Edite o gerador, não este arquivo.
// Núcleo Game Boy (DMG) sem som, para rodar dentro do relógio. Código próprio.
//
// - A memória é um vetor só; trocar de banco é uma cópia nativa. Jogos grandes ficam no arquivo
//   e só as partes em uso (16 KB cada, com o código já analisado) moram na memória.
// - Vídeo e timer são eventos: nada é calculado por linha se o jogo não pede.
// - Laços que só esperam o próximo quadro são pulados; laços de cópia viram uma chamada (loop).
// - Cada endereço da ROM é analisado uma vez e aponta para a função que serve (CODE / decode). Em jogo com bancos, a
//   tabela de cada banco fica com ele (code): trocar de banco copia só os 16 KB de dados, não a tabela.
// - O núcleo não desenha: anota o que mudou (V) e a tela decide o que refazer.

export const M = new Uint8Array(65536 + 4)
let bank = 1, mbc = 0, bankHi = 0
let nbanks = 2, fetchBank = null, code = null // código analisado do banco à vista
let slots = [], slotOf = null, clock = 0, most = 8
let ramStore = null, ramBank = 0, ramBanks = 0, battery = false
export const stat = { work: 0, calls: 0, swaps: 0, reads: 0, slots: 0, cuts: 0 }
// NUNCA use var fora de função: o zeus põe a página dentro de um bloco with, o var sai desse
// bloco e cada leitura passa a consultar antes um objeto do sistema. Na 0.1.0 isso deixou o
// jogo umas 50 vezes mais lento. let e const ficam dentro do bloco e não pagam nada.
// Pelo mesmo motivo, nada de Math, Date ou undefined no caminho de cada quadro.
let A = 0, B = 0, C = 0, D = 0, E = 0, H = 0, L = 0, SP = 0, PC = 0
let Z = 1, HN = 0, CY = 0, IME = 0, eiDelay = 0, halted = 0, asleep = 0, odd = 0
let cyc = 0, limit = 0, end = 0
let evVid = 0, fs = 0, vpos = 0, lcdOn = 0 // vídeo: início do quadro, último evento, próximo evento
let evTimer = 0x3fffffff, tStep = 0, tBase = 0, divBase = 0, evSer = 0x3fffffff
let keys = 0, frames = 0, onSerial = null
const VB = 16416, FR = 17556, NEVER = 0x3fffffff

/** O que mudou desde a última vez que a tela olhou. */
export const V = { mapN: 0, tileN: 0, oam: 1, segN: 0 }
export const mapQ = new Uint16Array(2048), mapD = new Uint8Array(2048)
export const tileQ = new Uint16Array(384), tileD = new Uint8Array(384)
// trechos do quadro com os mesmos registradores: linha, LCDC, SCY, SCX, BGP, WY, WX
export const seg = new Uint8Array(160 * 7)
/**
 * Cores que o próprio jogo escolhe para cada cena (só Pokémon, ver pkCena em atalhos.mjs). use: a tela quer saber.
 * n: conta as mudanças. ids: as 4 paletas em uso, primeiro as do cenário, depois as das peças. table: as paletas do jogo. area: qual das 4 vale em cada lugar, 32 por linha.
 * fixed 0: a área é um lugar da tela (Red e Blue). fixed 1: é um lugar dos dois mapas do jogo, e anda com eles (Yellow).
 */
export const tint = { use: 0, n: 0, ids: new Uint8Array(8), area: new Uint8Array(2048), table: null, fixed: 0, maps: null }

function rd(a) {
  if (a < 0xe000) return M[a]
  if (a < 0xfe00) return M[a - 0x2000]
  if (a < 0xff00 || a > 0xff7f) return M[a]
  if (a === 0xff44) return lcdOn ? lyNow() : 0
  if (a === 0xff04) return ((cyc - divBase) >> 6) & 255
  if (a === 0xff05) return tStep === 0 ? M[a] : timaNow()
  if (a === 0xff41) return statNow()
  if (a === 0xff0f) return M[a] | 0xe0
  return M[a]
}
function wr(a, v) {
  if (a >= 0xc000) {
    if (a < 0xe000) { M[a] = v; return }
    if (a >= 0xff80) { M[a] = v; if (a === 0xffff) limit = 0; return }
    if (a >= 0xff00) return wrIo(a, v)
    if (a >= 0xfe00) { M[a] = v; V.oam = 1; return }
    M[a - 0x2000] = v
    return
  }
  if (a < 0x8000) return wrMbc(a, v)
  if (a >= 0xa000) { M[a] = v; return }
  if (M[a] === v) return
  M[a] = v
  if (a >= 0x9800) { a -= 0x9800; if (mapD[a] === 0) { mapD[a] = 1; mapQ[V.mapN++] = a } }
  else { a = (a - 0x8000) >> 4; if (tileD[a] === 0) { tileD[a] = 1; tileQ[V.tileN++] = a } }
}
function pushSlow(h, l) { SP = (SP - 1) & 65535; wr(SP, h); SP = (SP - 1) & 65535; wr(SP, l) }

// A tabela de código de um banco ocupa o dobro dos dados dele, e metade dos bancos só tem mapa, desenho ou texto. Então ela só
// nasce quando o jogo executa algo ali (decode). Até lá o banco usa VOID, que devolve undefined, e a tabela F atende por esse nome.
const VOID = new Uint16Array(0)
let tables = [] // tabelas de bancos que saíram, para reaproveitar
function newTable() {
  if (tables.length > 0) { const t = tables.pop(); t.fill(0); return t }
  try { return new Uint16Array(0x4000) } catch (e) { return null } // sem memória: o banco roda sem tabela, mais devagar
}
/** Traz um banco para a memória. Cheia, reaproveita o lugar do que não é usado há mais tempo. */
function loadSlot(b) {
  let s = null
  if (slots.length < most) {
    // Só cresce se ainda sobra uma boa folga: no limite, o relógio faz faxina a cada objeto criado, e o app pode travar
    try { if (slots.length > 3 && new Uint8Array(0x10000).length + new Uint8Array(0x10000).length + new Uint8Array(0x10000).length === 0) throw 0; s = { data: new Uint8Array(0x4000), code: VOID, bank: b, used: 0 }; slots.push(s) }
    catch (e) { s = null; most = slots.length }
  }
  if (s === null) {
    for (let i = 0; i < slots.length; i++) if (slots[i].bank !== bank && (s === null || slots[i].used < s.used)) s = slots[i]
    slotOf[s.bank] = -1
    s.bank = b
    if (s.code !== VOID) { tables.push(s.code); s.code = VOID }
  }
  slotOf[b] = slots.indexOf(s)
  fetchBank(b, s.data)
  for (let i = 0; i < PKAT.length; i += 3) if (PKAT[i] === b) { const t = newTable(); if (t !== null) { s.code = t; pkMark(b, t) } break }
  stat.reads++; stat.slots = slots.length
  return s
}
function setBank(b) {
  if (nbanks < 3) return // jogo de 32 KB: já está inteiro em M
  b = b % nbanks
  if (b === bank) return
  const s = slotOf[b] < 0 ? loadSlot(b) : slots[slotOf[b]]
  s.used = ++clock
  bank = b; code = s.code
  M.set(s.data, 0x4000)
  stat.swaps++
}
/** Os dados de um banco, sem pôr esse banco à vista. O que vier daqui vale até a próxima chamada. */
function bankOf(b) {
  const i = slotOf[b], s = i < 0 ? loadSlot(b) : slots[i]
  s.used = ++clock
  return s.data
}
function setRam(b) {
  if (ramBanks < 2 || (b = b % ramBanks) === ramBank) return
  ramStore.set(M.subarray(0xa000, 0xc000), ramBank << 13)
  ramBank = b
  M.set(ramStore.subarray(b << 13, (b + 1) << 13), 0xa000)
}
function wrMbc(a, v) {
  if (mbc === 0) return
  if (mbc === 1) {
    if (a >= 0x2000 && a < 0x4000) setBank((bankHi << 5) | (v & 31 || 1))
    else if (a >= 0x4000 && a < 0x6000) { bankHi = v & 3; if (nbanks > 32) setBank((bankHi << 5) | (bank & 31 || 1)); else setRam(bankHi) }
  } else if (mbc === 2) { if (a < 0x4000 && a & 256) setBank(v & 15 || 1) }
  else if (mbc === 3) { if (a >= 0x2000 && a < 0x4000) setBank(v & 127 || 1); else if (a >= 0x4000 && a < 0x6000 && v < 4) setRam(v) }
  else if (mbc === 5) { if (a >= 0x2000 && a < 0x3000) setBank((bank & 256) | v); else if (a >= 0x3000 && a < 0x4000) setBank((bank & 255) | ((v & 1) << 8)); else if (a >= 0x4000 && a < 0x6000) setRam(v & 15) }
}

function joyp() {
  const s = M[0xff00] & 0x30
  let n = 15
  if ((s & 0x10) === 0) n &= ~(keys & 15)
  if ((s & 0x20) === 0) n &= ~(keys >> 4)
  M[0xff00] = 0xc0 | s | (n & 15)
}
/** Bits: 0 direita, 1 esquerda, 2 cima, 3 baixo, 4 A, 5 B, 6 Select, 7 Start */
export function setKeys(k) {
  if (k === keys) return
  if (k & ~keys) M[0xff0f] |= 16
  keys = k
  joyp()
}

function timaNow() {
  let n = M[0xff05] + (((cyc - tBase) / tStep) | 0)
  while (n > 255) n = n - 256 + M[0xff06]
  return n
}
function tPhase() { tBase = tStep === 0 ? cyc : cyc - ((cyc - divBase) % tStep) }
function timerPlan() { evTimer = tStep === 0 ? NEVER : tBase + (256 - M[0xff05]) * tStep }

// ───── vídeo ─────
function lyNow() { const l = ((cyc - fs) / 114) | 0; return l > 153 ? 0 : l }
function statNow() {
  const st = 0x80 | (M[0xff41] & 0x78)
  if (!lcdOn) return st
  let p = cyc - fs
  if (p >= FR) p -= FR
  const l = (p / 114) | 0, x = p - l * 114
  return st | (l === M[0xff45] ? 4 : 0) | (l > 143 ? 1 : x < 20 ? 2 : x < 63 ? 3 : 0)
}
/** Próximo instante em que o vídeo interessa ao jogo. */
function plan() {
  if (!lcdOn) { evVid = NEVER; return }
  const st = M[0xff41]
  let b = vpos < VB ? VB : FR
  // O aviso de linha fica ligado até o jogo atender. Já ligado, os próximos não mudam nada: não precisa parar a cada linha
  const told = M[0xff0f] & 2
  if (st & 64 && !told) { const p = M[0xff45] * 114; if (p > vpos && p < b) b = p }
  if (st & 40 && !told && vpos < VB) {
    const l = (vpos / 114) | 0, x = vpos - l * 114
    if (st & 32 && (l + 1) * 114 < b) b = (l + 1) * 114
    if (st & 8) { const p = (x < 63 ? l : l + 1) * 114 + 63; if (p < b) b = p }
  }
  evVid = fs + b
}
/** Algo que muda os avisos foi mexido agora. Se há um evento vencido, ele mesmo refaz a conta. */
function replan() { if (lcdOn && cyc < evVid) { vpos = cyc - fs; plan() } }
function vidEvent() {
  let p = evVid - fs
  const st = M[0xff41]
  if (p === FR) { fs += FR; p = 0; firstSeg() }
  else if (p === VB) { M[0xff0f] |= st & 16 ? 3 : 1; frames++; end = cyc }
  if (st & 64 && p === M[0xff45] * 114) M[0xff0f] |= 2
  if (st & 40 && p < VB) { const x = p % 114; if ((x === 0 && st & 32) || (x === 63 && st & 8)) M[0xff0f] |= 2 }
  vpos = p
  plan()
}
function putSeg(k, line) {
  seg[k] = line; seg[k + 1] = M[0xff40]; seg[k + 2] = M[0xff42]; seg[k + 3] = M[0xff43]; seg[k + 4] = M[0xff47]; seg[k + 5] = M[0xff4a]; seg[k + 6] = M[0xff4b]
}
function firstSeg() { V.segN = 1; putSeg(0, 0) }
/** Registrador de tela mudou no meio do quadro: abre um trecho novo. */
function midFrame() {
  if (!lcdOn) return
  const p = cyc - fs
  if (p >= VB) return
  let l = (p / 114) | 0
  if (p - l * 114 >= 63) l++
  if (l > 143) return
  if (l > seg[(V.segN - 1) * 7]) V.segN++
  putSeg((V.segN - 1) * 7, l)
}

function wrIo(a, v) {
  switch (a) {
    case 0xff00: M[a] = v & 0x30; joyp(); return
    // Cabo: sem outro aparelho, quem dá o ritmo recebe 0xff depois de 8 bits, e quem espera, espera para sempre
    case 0xff02: M[a] = v | 0x7e; evSer = (v & 0x81) === 0x81 ? cyc + 1024 : NEVER; limit = 0; if (v === 0x81 && onSerial) onSerial(M[0xff01]); return
    case 0xff04: if (tStep !== 0) { M[0xff05] = timaNow(); tBase = cyc; timerPlan(); limit = 0 } divBase = cyc; return
    case 0xff05: M[a] = v; tPhase(); timerPlan(); limit = 0; return
    case 0xff07:
      if (tStep !== 0) M[0xff05] = timaNow()
      M[a] = v | 0xf8
      tStep = v & 4 ? [256, 4, 16, 64][v & 3] : 0
      tPhase(); timerPlan(); limit = 0; return
    case 0xff0f: M[a] = v & 31; replan(); limit = 0; return
    case 0xff40: {
      const on = v >> 7
      if (M[a] === v) return
      M[a] = v
      if (on !== lcdOn) { lcdOn = on; fs = cyc; vpos = 0; firstSeg(); plan(); limit = 0; if (!on && end > cyc + FR) end = cyc + FR }
      else midFrame()
      return
    }
    case 0xff41: {
      // Ligar um aviso cuja condição já vale avisa na hora
      const on = v & ~M[a], m = statNow() & 7
      M[a] = v & 0x78
      if (lcdOn && ((on & 8 && (m & 3) === 0) || (on & 16 && (m & 3) === 1) || (on & 32 && (m & 3) === 2) || (on & 64 && m & 4))) M[0xff0f] |= 2
      replan(); limit = 0; return
    }
    case 0xff44: return
    case 0xff45:
      M[a] = v
      if (lcdOn && M[0xff41] & 64 && lyNow() === v) M[0xff0f] |= 2
      replan(); limit = 0; return
    case 0xff46: { const s = (v > 0xdf ? v - 0x20 : v) << 8; M[a] = v; M.copyWithin(0xfe00, s, s + 160); V.oam = 1; return }
    case 0xff42: case 0xff43: case 0xff47: case 0xff4a: case 0xff4b: if (M[a] !== v) { M[a] = v; midFrame() } return
    case 0xff48: case 0xff49: M[a] = v; V.oam = 1; return
    default: M[a] = v
  }
}

// ───── laços ─────
// Um salto curto para trás pode ser: 1 laço comum, 2 espera por registrador, 3 atraso,
// 4 espera por algo que só uma interrupção muda, 5 e 9 multiplicação (HL += DE, contando em B
// ou em A), 6 e 7 espera pela fase do vídeo, 8 divisão (HL += DE, A -= B), 10 ou mais espera de
// qualquer formato, ou um objeto que descreve uma cópia.
const KIND = new Map()
function classify(from, stop) {
  const k = shape(from, stop)
  return k === 1 && stop - from < 65 && quiet(from, from, stop, false, false, 0, 0) ? 10 : k
}
/** Há um caminho de from até o salto de volta que só lê e compara? Então o laço pode ser uma espera. */
function quiet(p, from, stop, fresh, reads, deep, set) { // set: pares que o laço recarrega a cada volta, e por isso podem andar
  while (p >= from && p < stop) {
    const o = M[p], s = o & 7
    if (o === 0x18 || o === 0xc3 || (o & 0xe7) === 0x20 || (o & 0xe7) === 0xc2) {
      const near = o < 0x40, next = p + (near ? 2 : 3), to = near ? next + ((M[p + 1] << 24) >> 24) : M[p + 1] | (M[p + 2] << 8)
      if (to === from) return reads
      if (o === 0x18 || o === 0xc3) { if (to <= p) return false; p = to; continue }
      if (to > p && deep < 6 && quiet(to, from, stop, fresh, reads, deep + 1, set)) return true
      p = next
    }
    // fresh: A veio da memória nesta volta. Sem isso, contas em A seriam um contador, e não uma espera
    else if (o === 0xf0) { reads = fresh = true; p += 2 }
    else if (o === 0xfa) { reads = fresh = true; p += 3 }
    else if (o === 0x0a || o === 0x1a || o === 0xf2) { reads = fresh = true; p++ }
    else if (o === 0x3e) { fresh = true; p += 2 }
    else if (o === 0x01 || o === 0x11 || o === 0x21) { set |= 1 << (o >> 4); p += 3 }
    else if (o < 0x30 && (o & 7) === 3) { if ((set & (1 << (o >> 4))) === 0) return false; p++ }
    else if (o === 0x2a || o === 0x3a) { if ((set & 4) === 0) return false; reads = fresh = true; p++ }
    else if (o < 0x40 && s === 6 && o !== 0x36) p += 2
    else if (o === 0 || o === 0x37 || o === 0x3f) p++
    else if (o === 0x07 || o === 0x0f || o === 0x17 || o === 0x1f || o === 0x2f || o === 0x3c || o === 0x3d) { if (!fresh) return false; p++ }
    else if (o < 0x40 || (o > 0x6f && o < 0x78)) return false
    else if (o < 0x80) { if (s === 6) reads = true; if (o > 0x77) fresh = fresh || s === 6; p++ }
    else if (o < 0xc0) { if (s === 6) reads = true; if (o < 0xa0 && !fresh) return false; if (o === 0xaf) fresh = true; else if (o > 0xa7 && o < 0xb0 && !fresh) return false; p++ }
    else if (o === 0xcb) { const n = M[p + 1]; if ((n & 7) === 6) { if (n < 0x40 || n > 0x7f) return false; reads = true } else if ((n < 0x40 || n > 0x7f) && ((n & 7) !== 7 || !fresh)) return false; p += 2 }
    else if (s === 6) { if ((o < 0xe0 || o === 0xee) && !fresh) return false; p += 2 }
    else return false
  }
  return false
}
// ───── ensaio de uma volta ─────
// Laço que só espera: ensaia uma volta com cópias dos registradores. Se eles terminam como começaram,
// todas as voltas até o próximo evento serão iguais, e o tempo delas pode ser somado de uma vez.
const RV = new Uint8Array(8) // B C D E H L - A
let tz = 0, tc = 0, soon = 0, napFrom = 0, napEnd = 0
/** Leitura no ensaio. soon = até quando o valor lido não muda. */
function peek(a) {
  if (a > 0xfeff && a < 0xff80) {
    let t = NEVER
    if (a === 0xff44 || a === 0xff41) {
      if (lcdOn) {
        const l = ((cyc - fs) / 114) | 0, x = cyc - fs - l * 114
        t = fs + l * 114 + (a === 0xff44 || x > 62 || l === 144 || l > 144 && l < 154 ? 114 : x > 19 ? 63 : 20)
      }
    } else if (a === 0xff04) t = divBase + ((((cyc - divBase) >> 6) + 1) << 6)
    else if (a === 0xff05 && tStep !== 0) t = tBase + ((((cyc - tBase) / tStep) | 0) + 1) * tStep
    if (t < soon) soon = t
  }
  return rd(a)
}
/** Conta de um byte no ensaio: k é a operação (add adc sub sbc and xor or cp). */
function calc(k, v) {
  const a = RV[7]
  let x = 0
  if (k === 0) { x = a + v; tc = x >> 8 } else if (k === 1) { x = a + v + tc; tc = x >> 8 }
  else if (k === 2 || k === 7) { x = a - v; tc = x < 0 ? 1 : 0 } else if (k === 3) { x = a - v - tc; tc = x < 0 ? 1 : 0 }
  else { x = k === 4 ? a & v : k === 5 ? a ^ v : a | v; tc = 0 }
  tz = x & 255
  if (k !== 7) RV[7] = x
}
/** Uma volta inteira, só com leituras. Devolve a duração em ciclos, ou 0 se ela mudaria alguma coisa. */
function dry(from) {
  RV[0] = B; RV[1] = C; RV[2] = D; RV[3] = E; RV[4] = H; RV[5] = L; RV[7] = A
  tz = Z; tc = CY; soon = limit
  let p = from, t = 0
  for (let k = 0; k < 40; k++) {
    stat.work += 30;
    const o = M[p], s = o & 7, n = M[p + 1]
    if (o === 0x18 || o === 0xc3 || (o & 0xe7) === 0x20 || (o & 0xe7) === 0xc2) {
      const near = o < 0x40, c = (o >> 3) & 3
      if (o === 0x18 || o === 0xc3 || (c === 0 ? tz !== 0 : c === 1 ? tz === 0 : c === 2 ? tc === 0 : tc !== 0)) {
        p = near ? p + 2 + ((n << 24) >> 24) : n | (M[p + 2] << 8); t += near ? 3 : 4
        if (p === from) return RV[7] === A && RV[0] === B && RV[1] === C && RV[2] === D && RV[3] === E && RV[4] === H && RV[5] === L && (tz === 0) === (Z === 0) && tc === CY ? t : 0
        if (p < from || p > from + 64) return 0
      } else { p += near ? 2 : 3; t += near ? 2 : 3 }
    }
    else if (o === 0xf0) { RV[7] = peek(0xff00 | n); p += 2; t += 3 }
    else if (o === 0xfa) { RV[7] = peek(n | (M[p + 2] << 8)); p += 3; t += 4 }
    else if (o > 0x7f && o < 0xc0) { calc((o >> 3) & 7, s === 6 ? peek((RV[4] << 8) | RV[5]) : RV[s]); p++; t += s === 6 ? 2 : 1 }
    else if (o > 0xbf && s === 6) { calc((o >> 3) & 7, n); p += 2; t += 2 }
    else if (o === 0xcb) {
      const q = n & 7, b = (n >> 3) & 7, v = q === 6 ? peek((RV[4] << 8) | RV[5]) : RV[q]
      if (n > 0x3f && n < 0x80) tz = v & (1 << b)
      else if (q === 6) return 0
      else if (n > 0x7f) RV[q] = n > 0xbf ? v | (1 << b) : v & ~(1 << b)
      else {
        const c = tc
        tc = b === 6 ? 0 : b === 0 || b === 2 || b === 4 ? v >> 7 : v & 1
        tz = RV[q] = b === 0 ? (v << 1) | tc : b === 1 ? (v >> 1) | (tc << 7) : b === 2 ? (v << 1) | c : b === 3 ? (v >> 1) | (c << 7) : b === 4 ? v << 1 : b === 5 ? (v >> 1) | (v & 128) : b === 6 ? (v >> 4) | (v << 4) : v >> 1
        tz = RV[q]
      }
      p += 2; t += q === 6 ? 3 : 2
    }
    else if (o > 0x3f && o < 0x80) { const d = (o >> 3) & 7; if (d === 6) return 0; RV[d] = s === 6 ? peek((RV[4] << 8) | RV[5]) : RV[s]; p++; t += s === 6 ? 2 : 1 }
    else if (o === 0x0a || o === 0x1a) { RV[7] = peek(o === 0x0a ? (RV[0] << 8) | RV[1] : (RV[2] << 8) | RV[3]); p++; t += 2 }
    else if (o === 0xf2) { RV[7] = peek(0xff00 | RV[1]); p++; t += 2 }
    else if (o === 0x01 || o === 0x11 || o === 0x21) { RV[(o >> 4) * 2] = M[p + 2]; RV[(o >> 4) * 2 + 1] = n; p += 3; t += 3 }
    else if (o < 0x30 && s === 3) { const i = (o >> 4) * 2, w = ((RV[i] << 8) | RV[i + 1]) + (o & 8 ? -1 : 1); RV[i] = w >> 8; RV[i + 1] = w; p++; t += 2 }
    else if (o === 0x2a || o === 0x3a) { const w = (RV[4] << 8) | RV[5], v = w + (o === 0x2a ? 1 : -1); RV[7] = peek(w); RV[4] = v >> 8; RV[5] = v; p++; t += 2 }
    else if (o < 0x40 && s === 6 && o !== 0x36) { RV[(o >> 3) & 7] = n; p += 2; t += 2 }
    else if (o === 0x3c || o === 0x3d) { RV[7] += o === 0x3c ? 1 : -1; tz = RV[7]; p++; t++ }
    else if (o === 0x07 || o === 0x17) { const v = RV[7], c = v >> 7; RV[7] = (v << 1) | (o === 0x07 ? c : tc); tc = c; tz = 1; p++; t++ }
    else if (o === 0x0f || o === 0x1f) { const v = RV[7], c = v & 1; RV[7] = (v >> 1) | ((o === 0x0f ? c : tc) << 7); tc = c; tz = 1; p++; t++ }
    else if (o === 0x2f) { RV[7] = ~RV[7]; p++; t++ }
    else if (o === 0x37 || o === 0x3f) { tc = o === 0x37 ? 1 : tc ^ 1; p++; t++ }
    else if (o === 0) { p++; t++ }
    else return 0
  }
  return 0
}
function nap(from, id, k) {
  if (from === napFrom && cyc < napEnd) return // já pulou até perto do evento
  const d = dry(from)
  stat.work += 60;
  if (d === 0) { if (id >= 0) KIND.set(id, k > 17 ? 1 : k + 1); return } // depois de 8 ensaios seguidos à toa, desiste deste laço
  if (k !== 10 && id >= 0) KIND.set(id, 10)
  const n = (((soon - cyc) / d) | 0) - 1
  if (n > 0) cyc += n * d
  napFrom = from; napEnd = soon
}
function shape(from, stop) {
  if (stop - from > 16) return 1
  // ldh a,(41) / and n / (or a) / jr: espera o vídeo mudar de fase, de tela em tela ou byte a byte
  if (M[from] === 0xf0 && M[from + 1] === 0x41 && M[from + 2] === 0xe6 && (M[stop - 2] & 0xf7) === 0x20 && (stop - from === 6 || (stop - from === 7 && (M[from + 4] === 0xb7 || M[from + 4] === 0xa7)))) return stop - from
  if (M[from] === 0x19 && M[from + 1] === 0x90 && M[from + 2] === 0x30 && stop - from === 4) return 8 // add hl,de / sub b / jr nc
  if (M[from] === 0x3d && M[from + 1] === 0x20 && stop - from === 3) return 3
  if (M[from] === 0x19 && M[from + 2] === 0x20 && stop - from === 4 && (M[from + 1] === 0x05 || M[from + 1] === 0x3d)) return M[from + 1] === 0x05 ? 5 : 9
  const c = copyLoop(from, stop)
  if (c) return c
  let p = from, reads = 0, io = false
  if (M[stop - 3] === 0xc2 && (M[stop - 2] | (M[stop - 1] << 8)) === from) return 1 // os de salto longo ficam com quiet()
  while (p < stop - 2) {
    const o = M[p]
    if (o === 0xf0) { const r = M[p + 1]; if (r === 0x04 || r === 0x05 || r === 0x41) return 1; if (r === 0x44 || r === 0x0f || r === 0) io = true; reads++; p += 2 }
    else if (o === 0xfa) { if (M[p + 2] === 0xff && M[p + 1] < 0x80) return 1; reads++; p += 3 }
    else if (o === 0x7e) { if (H === 255 && L < 0x80) return 1; reads++; p++ }
    else if (o === 0xfe || o === 0xe6) p += 2
    else if (o === 0xa7 || o === 0xb7 || o === 0 || (o >= 0xb8 && o <= 0xbf && o !== 0xbe) || (o >= 0xa0 && o <= 0xa5)) p++
    else if (o === 0xcb && M[p + 1] >= 0x40 && M[p + 1] < 0x80 && (M[p + 1] & 7) !== 6) p += 2
    else return 1
  }
  return p === stop - 2 && reads ? (io ? 2 : 4) : 1
}
/** Reconhece "leia, grave, avance, conte, repita": cópia ou preenchimento de memória. Sem leitura nem gravação, é só espera. */
function copyLoop(from, stop) {
  const far = M[stop - 3] === 0xc2 && (M[stop - 2] | (M[stop - 1] << 8)) === from, q = stop - (far ? 3 : 2)
  if (!far && M[q] !== 0x20) return null // só jr nz e jp nz
  let src = 0, dst = 0, sStep = 0, dStep = 0, cnt = 0, low = 0, cycles = far ? 4 : 3
  const step = [0, 0, 0, 0] // avanço de BC, DE, HL
  for (let p = from; p < q; p++) {
    const o = M[p]
    if (cnt > 4) return null
    if ((o === 0x2a || o === 0x1a || o === 0x0a) && !src && !dst) { src = o === 0x2a ? 3 : o === 0x1a ? 2 : 1; if (src === 3) step[2]++; cycles += 2 }
    else if ((o === 0x22 || o === 0x32 || o === 0x12 || o === 0x02) && !dst) { dst = o === 0x12 ? 2 : o === 0x02 ? 1 : 3; if (dst === 3) step[2] += o === 0x22 ? 1 : -1; cycles += 2 }
    else if (o === 0x13 || o === 0x03 || o === 0x23) { step[o === 0x03 ? 0 : o === 0x13 ? 1 : 2]++; cycles += 2 }
    // inc e, inc c e inc l: o ponteiro anda dentro da mesma página
    else if (o === 0x0c || o === 0x1c || o === 0x2c) { low |= 2 << (o >> 4); step[o >> 4]++; cycles++ }
    else if (o === 0x05 || o === 0x0d || o === 0x15 || o === 0x1d) { if (cnt) return null; cnt = 1 + [0x05, 0x0d, 0x15, 0x1d].indexOf(o); cycles++; if (p !== q - 1) return null }
    else if ((o === 0x0b || o === 0x1b) && p === q - 3) {
      const x = M[p + 1], y = M[p + 2], bc = o === 0x0b
      if (bc ? !((x === 0x78 && y === 0xb1) || (x === 0x79 && y === 0xb0)) : !((x === 0x7a && y === 0xb3) || (x === 0x7b && y === 0xb2))) return null
      if (!src && dst) return null // o teste do contador estraga A, que é o valor do preenchimento
      cnt = bc ? 5 : 6; cycles += 4; p = q - 1
    } else if (o === 0 || (o > 0x3f && o < 0x80 && o !== 0x76 && (o & 7) === ((o >> 3) & 7))) cycles++ // não faz nada
    else return null
  }
  if (cnt && !dst) return src || step[0] || step[1] || step[2] ? null : { src, dst, dStep, cnt, cycles, low }
  if (!dst || !cnt || src === dst) return null
  dStep = step[dst - 1]; sStep = src ? step[src - 1] : 0
  if ((dStep !== 1 && dStep !== -1) || (src && sStep !== 1)) return null
  // o contador não pode ser parte de um dos ponteiros, e nenhum outro par pode andar
  const pair = cnt < 3 || cnt === 5 ? 1 : 2
  if (pair === src || pair === dst) return null
  for (let i = 1; i < 4; i++) if (i !== src && i !== dst && step[i - 1]) return null
  return { src, dst, dStep, cnt, cycles, low }
}
function pair(w) { return w === 1 ? (B << 8) | C : w === 2 ? (D << 8) | E : (H << 8) | L }
function setPair(w, v) { if (w === 1) { B = v >> 8; C = v & 255 } else if (w === 2) { D = v >> 8; E = v & 255 } else { H = v >> 8; L = v & 255 } }
/**
 * Faz de uma vez todas as voltas que cabem até o próximo evento, menos a última.
 * Nada aqui (nem no resto do caminho de cada quadro) pode criar objeto, lista ou função:
 * quando a memória está cheia, cada criação dispara uma faxina completa no relógio.
 */
function copyRun(k) {
  var c = k.cnt, n = (c === 1 ? B : c === 2 ? C : c === 3 ? D : c === 4 ? E : pair(c - 4)) - 1
  var t = ((limit - cyc) / k.cycles) | 0
  if (t < n) n = t
  if (n < 2) return
  stat.work += 90;
  if (k.dst !== 0) {
    var step = k.dStep, d = pair(k.dst), s = k.src ? pair(k.src) : 0
    var lo = step > 0 ? d : d - n + 1, hi = lo + n
    if (k.low !== 0 && ((k.low & (1 << k.dst) && (d & 255) + n > 255) || (k.low & (1 << k.src) && (s & 255) + n > 255))) return // viraria a página
    if (lo < 0x8000 || (hi > 0xe000 && (lo < 0xff80 || hi > 0xffff)) || (lo < 0xa000 && hi > 0xa000) || (s + n > 0xe000 && (s < 0xff80 || s + n > 0xffff))) return
    if (lo >= 0xa000) {
      if (!k.src) M.fill(A, lo, hi)
      else if (step > 0 && !(d > s && d < s + n)) M.copyWithin(d, s, s + n)
      else for (var i = 0; i < n; i++) M[d + i * step] = M[s + i]
    } else for (var i = 0; i < n; i++) wr(d + i * step, k.src ? M[s + i] : A)
    if (k.src) { A = M[s + n - 1]; setPair(k.src, s + n) }
    setPair(k.dst, (d + n * step) & 65535)
  }
  if (c === 1) B -= n; else if (c === 2) C -= n; else if (c === 3) D -= n; else if (c === 4) E -= n
  else setPair(c - 4, pair(c - 4) - n)
  cyc += n * k.cycles
}
function loop(from, stop) {
  // O mesmo começo pode ter vários saltos de volta, e o mesmo endereço muda de banco. Código em RAM pode mudar
  const id = from > 0x7fff ? -1 : from | ((stop - from) << 16) | (from > 0x3fff ? bank << 23 : 0)
  let k = (id < 0 ? 0 : KIND.get(id)) || 0
  if (k === 0) { k = classify(from, stop); if (id >= 0) KIND.set(id, k) }
  if (k === 1) return
  if (k > 9) return nap(from, id, k)
  if (k === 6 || k === 7) { // a leitura cai 2 ciclos depois do começo de cada volta
    soon = limit
    const v = peek(0xff41) & M[from + 3], n = soon - cyc - 3
    if (n >= 0 && (v !== 0) === (M[stop - 2] === 0x20)) {
      let q = ((n / (k + 2)) | 0) + 1, most = ((limit - cyc) / (k + 2)) | 0
      cyc += (q < most ? q : most) * (k + 2)
    }
    return
  }
  if (k === 8) {
    if (B === 0) return
    let n = (A / B) | 0, t = ((limit - cyc) / 6) | 0
    if (t < n) n = t
    if (n > 0) { t = ((H << 8) | L) + ((D << 8) | E) * n; H = (t >> 8) & 255; L = t & 255; A -= B * n; cyc += n * 6 }
    return
  }
  stat.work += 26;
  if (typeof k === 'object') return copyRun(k)
  if (k === 3) { let n = ((limit - cyc) / 4) | 0; if (n > A - 1) n = A - 1; if (n > 0) { A -= n; cyc += n * 4 } return }
  if (k > 4) { // 5 e 9
    let n = ((limit - cyc) / 6) | 0, c = (k === 5 ? B : A) - 1
    if (n > c) n = c
    if (n > 0) { n |= 0; c = ((H << 8) | L) + ((D << 8) | E) * n; H = (c >> 8) & 255; L = c & 255; if (k === 5) B -= n; else A -= n; cyc += n * 6 }
    return
  }
  if (k === 4 && IME === 1) { asleep = 1; limit = 0; return }
  // espera por LY e afins: avança até a próxima linha ou o próximo evento
  let t = limit
  if (lcdOn) { const n = fs + (((cyc - fs) / 114) | 0) * 114 + 114; if (n < t) t = n }
  if (cyc < t) cyc = t
}

// ───── código do jogo ─────
let CODE = VOID // para cada endereço da ROM fora dos bancos, a função em F que serve
const LEN = new Uint8Array([1, 3, 1, 1, 1, 1, 2, 1, 3, 1, 1, 1, 1, 1, 2, 1, 2, 3, 1, 1, 1, 1, 2, 1, 2, 1, 1, 1, 1, 1, 2, 1])
const IDX = new Uint16Array([2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,67,68,69,70,71,72,73,74,75,76,77,78,79,80,81,82,83,84,85,86,87,88,89,90,91,92,93,94,95,96,97,98,99,100,101,102,103,104,105,106,107,108,109,110,111,112,113,114,115,116,117,118,119,120,121,122,123,124,125,126,127,128,129,130,131,132,133,134,135,136,137,138,139,140,141,142,143,144,145,146,147,148,149,150,151,152,153,154,155,156,157,158,159,160,161,162,163,164,165,166,167,168,169,170,171,172,173,174,175,176,177,178,179,180,181,182,183,184,185,186,187,188,189,190,191,192,193,194,195,196,197,198,199,200,201,202,203,204,1,205,206,207,208,209,210,211,1,212,213,214,215,216,217,218,1,219,1,220,221,222,223,224,1,1,225,226,227,228,229,230,1,1,1,231,232,233,234,235,236,1,237,238,239,240,241,242,243,1,1,244,245,1,1,1,1,1,1,1,1,246,247,1,1,1,1,1,1,248,249,250,251,252,1,253,254,1,1,1,255,256,257,258,259,1,260,261,262,1,1,1,263,1,264,1,1,1,1,1,265,1,1,1,1,1,1,1,266,1,267,268,269,270,1,271,272,273,1,1,1,1,274,275,276,277,1,1,1,1,1,278,279,280,1,1,1,1,1,281,282,283,1,1,1,1,1,1,284,285,286,1,1,1,1,1,287,288,289,1,1,1,1,1,290,1,291,1,1,1,1,1,292,293,294,295,1,296,1,1,297,1,1,1,1,1,1,298,1,1,1,1,1,1,1,299,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,300,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,301,1,302,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,303,1,1,304,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,305,306,307,308,309,310,311,312,313,314,315,316,317,318,319,320]) // instrução -> função
const FLAT = new Uint16Array([0,4,446,0,0,0,3,563,0,0,2,326,0,0,3,619,9,193,2,528,9,2,533,207,2,656,206,0,2,386,3,0,4,506,10,512,513,3,712,29,517,2,488,10,0,3,599,12,516,2,582,12,0,2,330,517,2,490,32,2,609,518,2,616,194,0,5,515,33,9,126,224,3,452,33,9,3,503,128,224,2,548,205,0,2,622,7,2,664,220,0,2,592,516,0,4,487,120,177,517,0,2,385,517,2,549,205,0,2,402,517,2,409,32,0,4,697,25,134,519,3,598,1,205,3,696,25,134,2,376,25,2,470,205,2,486,1,0,2,327,19,2,398,220,2,414,28,0,2,371,26,2,493,19,0,2,636,30,2,704,95,0,4,578,94,35,86,3,406,144,519,3,655,126,201,3,687,5,517,2,536,126,0,6,604,512,19,26,512,513,5,596,19,135,135,135,4,600,512,19,26,4,673,167,62,518,2,447,19,2,523,167,2,605,34,2,632,166,2,705,198,0,2,477,517,0,4,472,175,190,518,3,469,350,518,3,667,326,192,2,362,9,2,365,205,2,373,126,2,389,52,2,433,25,2,445,175,2,520,42,2,534,6,2,539,515,2,572,516,2,629,326,0,6,391,44,44,44,12,517,6,396,35,35,35,5,517,4,378,44,44,44,3,390,35,35,3,551,62,34,3,587,5,517,3,720,19,513,2,473,34,2,496,19,0,6,607,513,512,126,254,518,6,684,35,35,35,13,517,4,419,35,35,35,4,480,126,512,513,4,634,58,183,202,3,381,5,517,3,606,513,512,2,325,35,2,525,86,2,527,58,0,2,594,25,0,6,662,18,28,42,18,28,5,562,18,19,13,32,4,510,102,111,233,3,388,18,19,3,397,102,111,3,546,18,28,2,566,230,2,569,79,0,4,683,119,254,519,2,642,119,0,3,374,44,44,3,602,5,517,2,336,44,0,2,618,205,0,2,369,230,0,3,555,106,205,0,3,595,9,516,0,6,676,111,38,126,224,201,5,675,111,38,126,224,3,501,254,519,0,2,347,517,2,544,512,2,590,514,0,6,404,224,240,240,240,240,6,547,224,240,240,47,230,4,522,512,62,512,3,422,206,103,2,341,224,2,344,512,2,352,206,2,356,514,2,400,234,2,430,34,2,453,205,2,567,516,2,612,518,2,713,33,2,716,517,2,718,119,0,2,630,66,0,3,680,46,205,0,2,449,513,2,521,10,0,3,639,102,205,0,3,554,169,167,0,5,699,230,119,17,25,4,586,513,169,161,3,698,230,119,2,498,513,2,614,515,0,3,670,42,230,2,524,518,0,3,526,35,86,0,6,635,22,25,94,35,86,2,401,22,0,2,652,516,0,2,543,205,0,2,394,111,2,608,205,0,2,542,205,0,2,637,45,0,2,657,38,0,4,615,38,126,224,2,375,38,0,2,711,201,0,6,456,18,19,121,18,19,3,358,177,517,3,451,18,19,2,355,177,0,6,702,230,193,313,313,520,5,624,512,62,224,201,5,701,230,193,313,313,4,597,34,62,34,3,412,18,19,3,461,254,518,3,700,230,193,2,665,230,0,4,584,512,125,512,2,431,514,2,495,512,0,4,499,514,124,514,3,581,254,519,2,439,514,2,475,512,2,538,230,0,6,497,512,35,126,512,513,5,682,35,35,150,43,3,416,254,518,3,427,512,513,3,438,167,518,3,633,183,194,3,681,35,35,3,703,254,517,2,407,224,2,408,183,2,432,512,2,440,230,2,643,60,0,2,482,224,0,3,659,111,519,2,517,111,0,4,558,172,167,202,2,557,172,0,4,691,133,111,519,3,540,250,214,3,573,135,135,2,417,135,2,603,1,2,644,225,0,2,399,519,0,2,541,169,0,4,623,198,254,519,2,585,43,0,2,556,34,0,5,560,67,513,343,518,2,418,518,2,559,67,0,2,382,518,2,545,202,2,690,517,0,2,511,167,2,531,161,2,532,214,0,2,628,207,0,6,650,34,11,120,177,517,4,460,34,272,519,4,464,2,3,516,3,443,2,3,3,455,18,19,3,516,185,192,2,363,514,2,383,34,2,476,512,2,509,185,2,649,224,0,4,424,79,515,230,2,359,79,2,610,201,0,2,565,518,2,571,196,2,577,517,2,617,202,0,2,677,519,0,2,494,207,0,2,329,519,2,442,518,0,6,626,229,125,514,124,514,5,695,78,175,281,519,3,367,213,229,3,694,78,175,2,357,213,2,463,229,2,671,78,0,6,459,111,175,18,19,37,6,550,79,62,206,71,10,5,435,111,62,206,103,5,457,79,125,18,19,5,458,111,175,18,19,5,574,95,62,206,87,4,530,79,62,206,4,564,95,62,206,3,450,79,125,3,589,254,519,2,350,111,2,364,79,2,462,95,2,489,34,2,552,205,0,3,715,225,201,2,354,193,0,6,627,1,9,193,5,194,5,379,209,193,241,217,5,686,35,35,35,35,4,625,1,9,193,3,368,209,193,3,428,241,217,2,479,201,2,693,193,0,2,611,213,0,3,478,34,10,2,387,34,2,583,119,0,6,710,111,38,126,254,518,5,518,240,47,230,176,4,331,230,183,517,4,343,240,240,240,4,348,230,183,518,4,395,240,47,230,4,669,33,326,192,3,322,230,183,3,334,230,517,3,411,135,208,3,492,230,224,3,709,111,38,2,321,230,2,323,240,2,410,135,2,666,205,0,3,512,61,517,2,339,217,2,505,201,2,621,234,0,2,570,242,0,5,448,197,213,229,205,4,380,197,213,229,4,685,229,42,79,4,692,229,513,33,4,719,240,230,517,3,668,229,205,3,672,62,234,2,377,229,0,2,674,224,0,3,471,254,202,2,437,167,2,504,214,2,646,514,0,2,324,518,2,335,202,2,340,519,2,342,517,2,393,520,2,454,200,2,491,194,2,579,210,2,708,127,0,2,661,271,0,2,426,519,0,2,403,519,0,4,654,35,61,517,2,620,35,0,5,648,287,230,34,10,4,588,230,34,10,0,3,500,281,519,0,2,580,274,2,706,519,0,2,481,295,0,2,519,71,0,4,707,281,61,517,2,653,281,0,2,689,313,0,3,631,319,319,2,420,319,0,2,405,518,0,2,421,518,0,2,351,518,0,6,514,295,295,6,128,224,5,507,3,10,512,513,4,529,62,224,201,3,465,62,224,3,513,295,295,3,591,19,26,2,338,513,2,641,62,2,647,234,2,651,201,0,5,502,79,60,254,519,5,688,150,198,254,519,3,346,254,192,3,361,167,518,3,370,254,518,3,413,167,200,3,425,160,518,3,429,167,517,3,483,167,40,3,485,167,192,3,553,343,518,3,568,254,204,3,576,71,513,3,658,61,512,3,660,134,224,2,328,167,2,333,254,2,360,230,2,392,79,2,468,224,2,474,512,2,535,134,2,593,327,2,601,33,2,613,34,2,638,198,2,645,351,2,663,214,2,717,205,0,2,415,201,2,423,514,2,441,515,2,444,205,0,4,537,224,515,224,3,345,183,194,3,372,144,518,3,384,167,518,3,434,167,517,3,466,254,210,3,467,254,208,3,561,183,518,3,640,254,202,3,679,254,517,3,714,167,200,2,332,183,2,337,167,2,349,254,2,353,230,2,366,144,2,436,224,2,484,71,2,508,103,2,575,111,2,678,60,0]) // sequências: ver tools/gen-core.mjs
const START = new Uint16Array([1,14,28,32,45,53,66,84,0,91,0,95,101,108,0,0,0,115,138,148,0,0,155,0,0,162,183,0,0,222,0,0,0,226,273,315,0,0,0,0,0,362,366,403,412,0,424,428,0,0,0,432,0,0,437,0,0,0,0,0,442,460,470,0,530,0,0,0,0,0,534,539,0,546,0,0,551,0,0,556,0,0,0,0,0,0,0,578,0,0,0,0,0,0,586,591,602,0,0,606,0,0,610,0,0,0,617,621,0,0,625,629,0,0,0,0,0,0,0,638,642,661,0,0,701,713,732,0,785,0,0,0,0,789,797,806,0,0,0,0,0,0,0,0,829,0,0,0,833,0,837,0,0,0,0,0,0,0,0,846,850,0,0,0,0,0,0,863,0,873,883,0,0,0,0,887,0,932,0,0,0,0,0,944,957,961,0,0,0,0,965,0,0,0,0,0,0,972,1003,0,0,0,0,0,0,0,0,0,0,1075,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1083,0,0,0,1122,1126,0,0,0,0,0,0,0,0,0,1137,1208,1222,0,0,1226,1264,0,0,0,1268,0,0,0,1282,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1310,1314,0,0,0,0,0,0,0,0,1318,0,0,0,0,1322,1331,1343,0,0,1348,0,0,0,1355,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1359,1363,1372,0,0,0,0,0,1376,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1384,0,0,0,0,0,0,1388,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1392,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1396,1439,1546,1559,0,0,0,0,0,0,0,0,0,0])
let size = 1
/** Número da instrução em p, já na variante certa. O tamanho fica em size. */
function single(p) {
  var o = M[p], n = M[p + 1], i = o
  size = o < 0x20 ? LEN[o] : o < 0x40 ? ((o & 7) === 0 || (o & 7) === 6 ? 2 : (o & 15) === 1 ? 3 : 1) : 1
  if (o === 0xcb) { i = 256 + n; size = 2 }
  else if (o === 0xe0) { size = 2; if (n > 127 && n !== 255) i = 512 }
  else if (o === 0xf0) { size = 2; if (n > 127) i = 513 }
  else if (o === 0xea || o === 0xfa) { size = 3; var h = M[p + 2]; if (h > 0xbf && h < 0xe0) i = o === 0xea ? 514 : 515 }
  else if (o === 0x18 || (o & 0xe7) === 0x20) { var d = (n << 24) >> 24; if (d >= 0 || classify(p + 2 + d, p + 2) === 1) i = o === 0x18 ? 516 : 517 + ((o >> 3) & 3) }
  else if (o === 0xc3 || (o & 0xe7) === 0xc2) { size = 3; var w = n | (M[p + 2] << 8); if (w < p && p - w < 64 && (w ^ p) < 0x4000 && classify(w, p + 3) !== 1) i = o === 0xc3 ? 525 : 521 + ((o >> 3) & 3) }
  else if (o >= 0xc0) { var l = o & 7; if (l === 6 || o === 0xe8 || o === 0xf8) size = 2; else if (o === 0xcd || (l === 4 && o < 0xe0)) size = 3 }
  return i
}
/** A função que serve em um endereço: a da sequência mais longa que casa com o que está ali. */
function choose(at) {
  var first = single(at), next = at + size, best = IDX[first], edge = at < 0x4000 ? 0x4000 : 0x8000
  for (var q = START[first]; q !== 0 && FLAT[q] !== 0; q += FLAT[q] + 1) {
    var k = 2, n = FLAT[q], p = next
    while (k <= n && p < edge && single(p) === FLAT[q + k]) { p += size; k++ }
    if (k > n) { best = FLAT[q + 1]; break }
  }
  return best
}
/** Primeira visita a um endereço. */
function decode() {
  if (PC >= 0x8000) { PC &= 65535; return F[IDX[M[PC]]]() } // código em RAM: sempre relido
  var best = choose(PC)
  if (code !== null && PC > 0x3fff) {
    if (code === VOID) { const t = newTable(); if (t !== null) slots[slotOf[bank]].code = code = t }
    if (code !== VOID) code[PC - 0x4000] = best
  } else CODE[PC] = best
  F[best]()
}

// ───── atalhos ─────
// Vêm de tools/atalhos.mjs

// ───── Super Mario Land 2: jogador e inimigos ─────
let LC = 0 // resposta das rotinas auxiliares: encostou, ou está dentro do limite
// O jogo troca de banco a cada rotina. Dentro de uma corrente (SOFT = 1) o pedido fica só anotado em a24e, e os dados são
// lidos direto do banco (bankOf). Quando a corrente termina, solta() põe à vista o banco que o jogo pediu por último.
let SOFT = 0
const troca = (b) => { M[0xa24e] = b; if (SOFT === 0) wrMbc(0x2100, b) }
const solta = () => { SOFT = 0; wrMbc(0x2100, M[0xa24e]) }
/** Está neste ponto, com tempo de seguir? */
const segue = (at) => PC === at && cyc < limit
/** Faz a chamada que está em at, se for ali mesmo que o jogo está. */
const chama = (at, ret, to) => {
  if (PC !== at || limit - cyc < 8) return false
  put(ret >> 8, ret & 255); PC = to; cyc += 6
  return true
}
const g16 = (a) => M[a] | (M[a + 1] << 8)
const s16 = (a, v) => { M[a] = v; M[a + 1] = v >> 8 }
/** Casa do mapa em uma posição da fase. */
const mlCasa = (y, x) => rd(((((((y - 16) & 65535) >> 4) + 0xb0) & 255) << 8) | ((((x - 8) & 65535) >> 4) & 255))

/** Troca de banco e segue: o jogo repete esse bloco dezenas de vezes. */
function mlBanco() {
  if (near(20)) return norm()
  var p = PC, o = M[p + 8]
  A = M[p + 1]; troca(A)
  if (o === 0xc9) { cyc += 14; back() }
  else {
    PC = M[p + 9] | (M[p + 10] << 8); cyc += 14
    if (o === 0xcd) { put((p + 11) >> 8, (p + 11) & 255); cyc += 2 }
  }
  stat.work += 60;
}

// ── jogador ──
/** O corpo encosta em algo sólido, add pontos à frente? Resposta em LC. Devolve os ciclos, ou 0 se achou uma casa especial. */
function mlEncosta(add) {
  var y = g16(0xffc0), x = g16(0xffc2) + add, k = 0x20, v = 0, t = 5
  if (M[0xa216] === 0) t += 3
  else if (M[0xa291] !== 0) t += 10
  else { t += 9; k = 0x14 }
  for (;;) {
    v = mlCasa(y + k, x); t += 86
    if (v < 0x38) { t += 17; LC = 1; A = v; Z = (v - 0x38) & 255; break }
    if ((v & 0xfe) === 0x48) return 0
    t += 23
    if (k === 0x28) { t += 15; LC = 0; A = v & 0xfe; Z = (A - 0x48) & 255; break }
    k = k === 0x14 ? 0x20 : 0x28
  }
  s16(0xffb7, y + k); s16(0xffb9, x); M[0xa20d] = v; HN = 0; CY = LC
  stat.work += 110;
  return t
}
function mlPiso() {
  if (near(440)) return norm()
  var first = PC === 0x1e7f, t = mlEncosta(first ? 0x0b : 0x14)
  if (t === 0) return norm()
  cyc += t + (first ? 31 : 28); back()
  stat.work += 40;
}
/** Os dois lados do corpo. */
function mlLados() {
  if (near(840)) return norm()
  var t = mlEncosta(0x0b)
  if (t === 0) return norm()
  t += 40
  if (LC === 1) { cyc += t + 3; PC = 0x1440; return }
  cyc += t + 2; PC = 0x143a
  t = mlEncosta(0x14)
  if (t === 0) return
  t += 34
  if (LC === 1) { cyc += t + 3; PC = 0x1467 } else { cyc += t + 6; back() }
  stat.work += 60;
}
/** Portas, moedas e escadas no lugar do jogador. */
function mlPorta() {
  var w = M[0xa287], y = g16(0xffc0), x = g16(0xffc2) + 16, v = 0, t = 46
  if (near(360) || w & 2) return norm()
  if (M[0xa216] === 0) t += 3
  else if (M[0xa291] !== 0) t += 10
  else { v = mlCasa(y + 0x16, x) & 0xfe; if (v === 0x50) return norm(); t += 99 }
  v = mlCasa(y + 0x1c, x)
  if ((v & 0xfe) === 0x50 || (v & 0xfc) === 0x4c || (v & 0xfe) === 0x4a || (v > 0x51 && v < 0x58)) return norm()
  M[0xa27b] = M[0xa26d]; M[0xa26d] = 0; s16(0xffb7, y + 0x1c); s16(0xffb9, x); M[0xa20d] = v
  A = Z = CY = 0; HN = 512
  cyc += t + 130 + (v < 0x52 ? 9 : 13) + 23; back()
  stat.work += 150;
}
/** Chão sob os pés. */
function mlTeto() {
  if (near(440)) return norm()
  var a = M[0xa201], q = (M[0xffc0] - 4) & 15, y = g16(0xffc0) + 0x2c, x = g16(0xffc2), v = 0, t = 48, hit = false
  if (a > 0x18) { A = a; Z = a - 0x19; HN = a ^ 0x19 ^ Z | 512; CY = 0; cyc += 11; back(); return }
  if (M[0xa26b] !== 0) return norm()
  if (q > 4) t += 3
  else {
    x += 12; v = mlCasa(y, x); t += 104
    if (v < 0x48) { hit = true; t += 3 }
    else { x += 8; v = mlCasa(y, x); t += 88; hit = v < 0x48 }
  }
  t += 13
  if (hit) {
    if ((v & 0xfe) === 4 || (v & 0xfe) === 8 || M[0xa268] !== 0 || M[0xa283] !== q) return norm()
    t += 58; M[0xa214] = 255; M[0xa221] = 0
    A = B = q; Z = CY = 0; HN = 512
  } else {
    t += 7
    if (M[0xa214] === 0) t += 3
    else if (((M[0xa200] - 0x48) & 255) < 0x78) t += 13
    else { t += 18; M[0xa201] = 0x1c }
    t += 9; M[0xa214] = 0; A = Z = HN = CY = 0
  }
  M[0xa2de] = 0
  if (q < 5) { s16(0xffb7, y); s16(0xffb9, x); M[0xa20d] = v }
  cyc += t; back()
  stat.work += 200;
}
/** Guarda a posição e chama a corrente do jogador. */
function mlVez() {
  if (near(60) || M[0xa224] === 255 || M[0xa20e] !== 0) return norm()
  M[0xa229] = M[0xffc0]; M[0xa22a] = M[0xffc1]; M[0xa227] = M[0xffc2]; M[0xa228] = M[0xffc3]
  M[0xa25c] = A = Z = HN = CY = 0; put(6, 0x12); PC = 0xf74; cyc += 54
  stat.work += 70;
}
function mlJoga() {
  var j = M[0xa214] | M[0xa26b], k = M[0xff80], t = 6, w = M[0xa287]
  if (near(150) || M[0xa221] > 15 || (w !== 0 && M[0xa24f] === 0)) return norm()
  if (M[0xa28b] !== 0) t += 10
  else if (j === 0) t += 22
  else { if (k === 0x82 || k === 0x42) return norm(); t += 37 }
  B = M[0xa28b] !== 0 ? B : M[0xa214]
  t += 44 + 6 + (M[0xa24f] !== 0 ? 10 : 17) + 6
  M[0xa202] = M[0xa218] = M[0xa283] = M[0xa221] = 0
  A = M[0xa24f] !== 0 ? M[0xa24f] : w; Z = A; HN = 16; CY = 0
  put(0x0f, 0x87); PC = 0x1c02; cyc += t
  stat.work += 110;
}
/** Agachar, pular, atirar e a altura do pulo: de f8d a f9c. */
function mlMeio() {
  if (near(460)) return norm()
  var k = M[0xff80], on = M[0xa24f], shake = M[0xa2b3], air = M[0xa214], m = M[0xa216], w = M[0xa287], a = M[0xa201], d = 0, h = 0, t = 0, go = false, done = false, y = 0
  if (k & 128) return norm()
  t = 16 + (on !== 0 ? 5 : 12) + 23 + 11
  if (shake !== 0) t += 5
  else {
    t += 7
    if (air !== 0) { t += 8; go = true }
    else if (M[0xa26d] === 0) t += 15
    else { t += 13; go = true }
    if (go) {
      t += 6
      if (m === 2) { if (k & 1) return norm(); t += 14 } else { if (M[0xff81] & 1) return norm(); t += 15 }
    }
  }
  t += 11
  if (on !== 0) t += 5
  else {
    t += 7
    if (shake !== 0) t += 5
    else {
      t += 8
      if (m !== 2) t += 7
      else {
        t += 7
        if (w !== 0) t += 7
        else {
          t += 8
          if (a > 0x47) t += 7
          else { if (M[0xff81] & 1 || M[0xa284] !== 0) return norm(); t += 7 + 2 + 5 + 7 }
        }
      }
    }
  }
  t += 12
  if (w & 2) t += 3
  else { t += 7; d = M[0xa24d]; if (d !== 0) { t += 11; done = true } else t += 3 }
  if (!done) {
    t += 5
    if (air !== 0) t += 5
    else {
      t += 22
      if (a < 0x21) t += 3
      else {
        t += 7
        if (M[0xa2de] !== 0) t += 3
        else { t += 7; if (k & 1) t += 3; else { t += 8; a = 0x21 } }
      }
      t += 5
      if (a === 0) t += 3
      else {
        t += 9; a--
        if (a !== 0x30) t += 3
        else { if (w !== 0) return norm(); t += 18; a = 0x18 }
      }
      t += 8
      if (w !== 0) { h = 0x194a; t += 3 }
      else { t += 10; if (M[0xa26d] === 0) { h = 0x18b2; t += 3 } else { h = 0x18fe; t += 5 } }
      t += 45 + 6; y = g16(0xffc0)
      M[0xa229] = y; M[0xa22a] = y >> 8; M[0xa201] = a
      s16(0xffc0, y + ((M[h + a] + 16) & 255) - 16)
      if (a > 0x18) { M[0xa291] = M[0xa268] = 0; if (d !== 0) M[0xa24d] = d - 1; put(0x0f, 0x9c); PC = 0x15b9; cyc += t + 3; return }
      t += 14
    }
  }
  M[0xa291] = M[0xa268] = 0
  if (d !== 0 && done) M[0xa24d] = d - 1
  if (air !== 0 && shake === 0) M[0xa215] = 0
  PC = 0xf9c; cyc += t
  stat.work += 260;
}
/** Velocidade para os lados: devolve a nova e soma os ciclos em LC. */
function mlRitmo(v, k, w, free) {
  var t = 11 + 8, slow = false, fast = false
  if (M[0xa2b3] !== 0) { LC = t + 5; return v }
  t += 7
  if (M[0xa291] !== 0) { LC = t + 8; return v }
  t += 8
  if (M[0xa218] !== 0) { LC = t + 8; return v }
  t += 8
  if (k & 16) {
    M[0xa22b] = 1; v = (v + 8) & 255; t += 28
    if (free) {
      t += 8
      if (w !== 0) { t += 3; slow = true } else { t += 7; if (k & 2) { t += 3; fast = true } else { t += 2; slow = true } }
    } else { t += 10; if ((v & 0xf0) !== 0xc0) { t += 3; fast = true } else { v = 0xb8; t += 16 } }
    if (slow) { if (v < 0xc0) t += 13; else { v = 0xbf; t += 21 } }
    if (fast) { if (v < 0xf4) t += 13; else { v = 0xf3; t += 21 } }
  } else {
    t += 8
    if (k & 32) {
      M[0xa22b] = 255; v = (v - 8) & 255; t += 28
      if (free) {
        t += 8
        if (w !== 0) { t += 3; slow = true } else { t += 7; if (k & 2) { t += 3; fast = true } else { t += 2; slow = true } }
      } else { t += 10; if ((v & 0xf0) !== 0x40) { t += 3; fast = true } else { v = 0x48; t += 15 } }
      if (slow) { if (v > 0x47) t += 13; else { v = 0x48; t += 21 } }
      if (fast) { if (v > 7) t += 13; else { v = 8; t += 18 } }
    } else t += 7
  }
  LC = t
  return v
}
/** Corrida, parada, passo e animação: de f9c ao fim da corrente. */
function mlCorre() {
  if (near(1000) || M[0xa24f] !== 0) return norm()
  var k = M[0xff80], w = M[0xa287], air = M[0xa214], b = M[0xa26d], v = M[0xa200], t = 0, go = false, q = 0, h = 0x1a02, x = 0, n = 0, left = false, r = 0
  v = mlRitmo(v, k, w, (b | air) !== 0); t = LC + 11
  if (b !== 0) { t += 3; go = true }
  else { t += 8; if (w & 2) { t += 3; go = true } else { t += 7; if (air === 0) t += 5; else { t += 2; go = true } } }
  if (go) {
    t += 8; q = v & 0xfc
    if (q === 0x80) { t += 13; v = 0x80 }
    else if (q < 0x80) { t += 19; v += 4 }
    else { t += 18; v -= 4 }
  }
  M[0xa200] = v
  t += 35
  if (b !== 0) { t += 3; h = 0x1b02 }
  else { t += 8; if ((w & 2) === 0) t += 6; else { t += 7; if (air !== 0) { t += 3; h = 0x1b02 } else t += 5 } }
  q = M[0xa202]; n = (q + M[h + ((v + (M[0xff97] & 7)) & 255)]) & 255
  x = g16(0xffc2); M[0xa227] = x; M[0xa228] = x >> 8
  M[0xa219] = q; M[0xa202] = n; s16(0xffc2, x + ((n + 16) & 255) - 16)
  left = n > 127
  cyc += t + 72 + (left ? 3 : 2)
  t = mlEncosta(left ? 0x0b : 0x14)
  if (t === 0) { put(0x0f, 0xa5); PC = left ? 0x1889 : 0x1882; return }
  cyc += t + (left ? 37 : 34)
  if (LC === 1) { cyc += left ? 2 : 5; put(0x0f, 0xa5); PC = 0x188e; return }
  cyc += 7; PC = 0xfa5
  // longe das bordas da câmera
  r = (M[0xffc2] - M[0xffca] + 0x60) & 255
  if (r < 16 || r > 0x9f) return
  t = 19 + 10 + 12 + 5
  if (w !== 0) { t += 5; q = 1 } else { t += 11 + 5 + 3; q = ((k & 2) >> 1) + 1 }
  t += 11; q = (M[0xa222] + q) & 255
  if (q < 12) t += 5; else { t += 11; q = 0 }
  M[0xa222] = q
  t += 5
  if (n === 0) t += 5
  else { t += 4; if (left) { t += 13; M[0xa236] = -n } else { t += 10; M[0xa235] = n } }
  cyc += t; PC = 0xfab
  if (M[0xa221] !== 0 || M[0xa224] !== 0 || M[0xa26c] !== 0) return
  cyc += 48; PC = 0xfb4
  if (M[0xff81] & 2) return
  cyc += 16; PC = 0xfb7
  if (M[0xa880] !== 0 || M[0xa890] !== 0) return
  H = 0xa8; L = 0xa0; B = 0; C = 16; A = 0xa0; Z = CY = 0; HN = 512
  cyc += 92 + 4; back()
  stat.work += 420;
}
/** Bordas do mapa: uma por quadro. */
function mlBorda() {
  if (near(70)) return norm()
  var v = M[0xff97] & 3, bit = v === 0 ? 64 : v === 1 ? 128 : v === 2 ? 32 : 16
  A = M[0xa258]; troca(A)
  M[0xffaf] = 0; M[0xffb0] = 0xaa; M[0xa24c] = 0
  cyc += 32 + (v === 0 ? 3 : v === 1 ? 7 : v === 2 ? 11 : 16)
  CY = 0
  if (M[0xa223] & bit) { A = v; Z = 0; HN = v === 0 ? 16 : 512; PC = v === 0 ? 0x8a5 : v === 1 ? 0x8d7 : v === 2 ? 0x908 : 0x93a; if (IME === 0 || limit - cyc > 400) mlPrepara(v); return }
  A = M[0xa223]; Z = 0; HN = 16; cyc += 11; back()
  stat.work += 110;
}
/** Que fileira ou coluna do mapa vai entrar na tela, e onde. */
function mlPrepara(v) {
  var x = (g16(0xffca) + (v === 3 ? 0x70 : -0x80)) & 4095, y = (g16(0xffc8) + (v === 1 ? 0x78 : -0x78)) & 4095, m = 0x9800 + ((y & 0xf0) << 2) + ((x & 0xf0) >> 3)
  M[0xa24c] = 255; s16(0xffce, x); s16(0xffcc, y); M[0xa223] = M[0xa223] & (v < 2 ? 0x3f : 0xcf); M[0xffae] = 16; s16(0xffaa, m)
  H = (((y >> 8) << 4) + 0xb0) & 255; L = (x >> 8) << 4; D = 0; E = (x & 0xf0) >> 3
  M[0xa204] = H | ((y >> 4) & 15); A = Z = M[0xa203] = L | ((x >> 4) & 15); HN = CY = 0
  cyc += v === 1 ? 163 : 164; PC = v < 2 ? 0x9c1 : 0xa8d
  stat.work += 90;
  mlFila()
}
/** A câmera segue o jogador, presa às bordas da sala. */
function mlCamera() {
  if (near(460) || M[0xa28b] & 0xf0 || M[0xa20e] !== 0 || M[0xa2c8] !== 0) return norm()
  var t = 13, v = M[0xa2e0], x = g16(0xffca), y = g16(0xffc8), i = ((M[0xffc9] << 4) | (M[0xffc9] >> 4)) & 255 | M[0xffcb], lim = M[0xa960 + i]
  var a = x & 255, d = 0, r = 0, s = M[0xa223], near2 = M[0xa232], near3 = M[0xa233], go = true, px = M[0xffc2], py = M[0xffc0], b = M[0xa20c], q = M[0xa2d9]
  if (v === 0) t += 3; else { if ((v & 0xf0) === 0) return norm(); t += 6 }
  t += 44
  if (lim & 1) {
    if (a === 0xb0) return norm()
    t += 11
    if (a < 0xb0) t += 3; else { t += 24; x = (x - 1) & 4095; go = false }
  } else t += 3
  if (go) {
    d = M[0xa235]; t += 5
    if (d === 0) t += 3
    else {
      t += 7
      if (near2 === 0) t += 3
      else {
        t += 48; near3 = 0; x = (x + d) & 4095; s |= 16; r = (px - x + 0x60) & 255
        if (r > 0x3f) { t += 23; x = (x + 1) & 4095 }
        else { t += 5; if (r === 0x3f) t += 3; else { t += 20; x = (x - 1) & 4095 } }
      }
    }
  }
  t += 5; go = true
  if (lim & 2) {
    t += 7; a = x & 255
    if (a === 0x50) { if (M[0xa23c] < 15) return norm(); t += 12; go = false }
    else { t += 3; if (a > 0x50) t += 3; else { t += 23; x = (x + 1) & 4095; go = false } }
  } else t += 3
  if (go) {
    d = M[0xa236]; t += 5
    if (d === 0) t += 3
    else {
      t += 7
      if (near3 === 0) t += 3
      else {
        t += 48; near2 = 0; x = (x - d) & 4095; s |= 32; r = (px - x + 0x60) & 255
        if (r < 0x70) { t += 23; x = (x - 1) & 4095 }
        else { t += 5; if (r === 0x70) t += 3; else { t += 20; x = (x + 1) & 4095 } }
      }
    }
  }
  t += 31; r = (py - y + 0x60) & 255; d = (py - b) & 255; a = y & 255; v = b
  if (d === 0) t += 4
  else if (d & 128) {
    d = 256 - d; t += 9 + 21; s |= 64
    if (lim & 4) {
      t += 7
      if (a === 0x48) { if (M[0xa23b] < 0x1b) return norm(); t += 11 }
      else {
        t += 3
        if (a < 0x48) { t += 23; y = (y + 1) & 4095 }
        else {
          t += 8 + (q !== 0 ? 7 : 8)
          if (r >= (q !== 0 ? 0x40 : 0x38)) t += 3; else { t += 25 + (q !== 0 ? 3 : 0); y -= d; v = d }
        }
      }
    } else {
      t += 8 + (q !== 0 ? 7 : 8)
      if (r >= (q !== 0 ? 0x40 : 0x28)) t += 3; else { t += 22 + (q !== 0 ? 3 : 0); y -= d; v = d }
    }
  } else {
    t += 8 + 19; s |= 128
    if (lim & 8) {
      t += 7
      if (a === 0xc0) { if (M[0xa23b] > 0x8f) return norm(); t += 12 }
      else {
        t += 3
        if (a > 0xc0) { t += 24; y = (y - 1) & 4095 }
        else { t += 8; if (r < 0x58) t += 4; else { t += 27; y += d; v = d } }
      }
    } else { t += 8; if (r < 0x50) t += 4; else { t += 27; y += d; v = d } }
  }
  M[0xff98] = lim; M[0xff99] = r; M[0xa223] = s; M[0xa232] = near2; M[0xa233] = near3; M[0xa235] = M[0xa236] = M[0xa237] = M[0xa238] = 0
  s16(0xffca, x); s16(0xffc8, y); M[0xa20c] = A = py
  B = v; D = 0; E = i; H = 0xa9 + (0x60 + i >> 8); L = 0x60 + i & 255; Z = HN = CY = 0
  cyc += t + 20; back()
  stat.work += 360;
}
/** Posição da tela a partir da câmera. */
function mlMira() {
  if (near(40)) return norm()
  var v = M[0xa2b3], a = M[0xffca], r = a - 0x50
  B = v & 3; M[0xa2b0] = M[0xffc8] - 0x48 - B
  A = M[0xa2b1] = Z = r & 255; HN = a ^ 0x50 ^ r | 512; CY = r >>> 31
  cyc += v === 0 ? 33 : 35; back()
  stat.work += 60;
}
/** Escolhe a figura do jogador e chama quem a desenha. */
function mlVeste() {
  if (near(330) || M[0xa221] > 15 || M[0xa268] !== 0 || M[0xa2b3] !== 0 || M[0xa271] !== 0) return norm()
  var right = M[0xa22b] === 1, w = M[0xa287], air = M[0xa214], v = M[0xa200], m = M[0xa216], f = 0, t = 11 + 11 + 6 + (right ? 3 : 4) + 6, d = 0, done = false, more = true
  if ((w & 2) === 0) t += 3
  else {
    t += 7
    if (air !== 0) t += 3
    else {
      t += 12; d = M[0xa285]; f = right ? 0x12 : 0x14; done = true
      if (d === 0) t += 4; else { t += 17; f++; M[0xa285] = d - 1 }
    }
  }
  if (!done) {
    t += 5
    if (M[0xa291] !== 0) { f = right ? 14 : 15; t += right ? 11 : 10 }
    else {
      t += 13
      if ((air | M[0xa26b]) !== 0) {
        t += 8
        if (right ? v < 0x80 : v > 0x80) { f = right ? 13 : 12; t += right ? 17 : 16; M[0xa460] = 4 }
        else {
          t += 14; f = right ? 0 : 4
          if (v === 0x80) t += 4; else { t += 22; f += ((M[0xa222] & 12) >> 2) + 1 }
        }
      } else {
        t += 13; f = right ? 8 : 9
        if (M[0xa215] !== 0) t += right ? 4 : 3; else { t += right ? 12 : 11; f += 2 }
      }
    }
  }
  t += 5; d = M[0xa217]
  if (d !== 0) { d--; M[0xa217] = d; t += 9; if (d & 4) { t += 13; f += 0x20; more = false } else t += 3 }
  else { t += 8; if (m === 0) { t += 13; f += 0x20; more = false } else t += 3 }
  if (more) {
    t += 6
    if (m === 2) {
      f += 0x45; t += 15; d = M[0xa24d]
      if (d === 0) t += 3; else { t += 4; if ((d & 4) === 0) t += 3; else { t += 13; f += 0x1a } }
    } else {
      t += 9
      if (m !== 3) t += 3
      else {
        f += 0x70; t += 15; d = M[0xa25a]
        if (d === 0) t += 3; else { t += 15; f += 0x20; M[0xa25a] = d - 1 }
      }
    }
  }
  M[0xffc6] = f
  t += 19; d = (M[0xffc2] - M[0xffca] + 0x60) & 255; M[0xffc5] = M[0xa23c] = d
  if (d > 0x5f) { t += 11; M[0xa232] = 255 } else { t += 13; M[0xa233] = 255 }
  B = M[0xffc8]; M[0xffc4] = M[0xa23b] = M[0xffc0] - B + 0x62
  M[0xffc7] = 0; M[0xffbb] = 1
  A = Z = CY = 0; HN = 16
  put(0x54, 0xfe); PC = 0x5297; cyc += t + 17 + 9 + 3 + 8 + 6
  stat.work += 260;
  if (cyc < limit) mlPoe()
  if (segue(0x54fe)) mlVestiu()
}
/** Prepara e desenha uma figura do jogador. */
function mlPoe() {
  if (near(70)) return norm()
  var i = 0x4000 + (M[0xffc6] << 1)
  M[0xa24e] = 1; wrMbc(0x2100, 1)
  E = M[i]; D = M[i + 1]; H = 0xa1; L = M[0xff8d]; B = M[0xffc4]; A = C = M[0xffc5]
  Z = 1; HN = CY = 0; PC = 0x52bb; cyc += 45
  stat.work += 80;
  mlPeca()
}
/** Sem estrela nem enfeite para desenhar junto: termina a figura do jogador. */
function mlVestiu() {
  if (near(40) || M[0xa287] & 4 || M[0xa27a] !== 0) return norm()
  M[0xffc7] = M[0xffbb] = A = Z = CY = 0; HN = 16; cyc += 26; back()
  stat.work += 40;
}
/** Apaga os quadradinhos que sobraram do quadro anterior. */
function mlApaga() {
  var b = M[0xff8d], c = M[0xa26e], t = 10 + 11, n = c - b
  if (n < 0) t += 3
  else { if (n < 1) n = 1; t += 8 + n * 8 - 1 }
  if (near(t + 8)) return norm()
  if (n > 0) { M.fill(0, 0xa100 | b, (0xa100 | b) + n); H = 0xa1; L = (b + n) & 255 }
  M[0xa26e] = A = B = b; C = c
  cyc += t; back()
  stat.work += 70;
}

// ── inimigos ──
/** O personagem ainda está dentro dos limites? p: limites; o: posição dele. Resposta em LC. Devolve os ciclos. */
function mlDentro(p, o) {
  var b = M[o], c = M[o + 1], u = 0, t = 0
  M[0xaf02] = M[p]; M[0xaf03] = M[p + 1]; M[0xaf04] = M[p + 2]; M[0xaf05] = M[p + 3]
  t = 10; LC = 0; B = b; C = c
  u = M[0xaf02]
  if (u < b) t += 5
  else if (u === b && M[0xaf03] < c) t += 14
  else {
    t += u !== b ? 5 : 11
    t += 5; u = M[0xaf04]
    if (u < b) { t += 3; LC = 1 }
    else if (u !== b) t += 7
    else { t += 9; u = M[0xaf05]; if (u === c) { t += 3; LC = 1 } else if (u > c) t += 7; else { t += 4; LC = 1 } }
  }
  if (LC === 1) t += 10
  M[0xaf2a] = LC
  stat.work += 70;
  return t
}
/** Um quadro confere em uma direção, o seguinte na outra: 426d nos ímpares, 428f nos pares. */
function mlLimita() {
  var odd = M[0xfff0] & 1, first = PC === 0x426d, o = 0, t = 0
  if (near(170)) return norm()
  if (first ? odd === 0 : odd !== 0) { A = Z = odd; HN = 16; CY = 0; cyc += 10; back(); return }
  o = M[0xaf28] << 8 | (M[0xaf29] & 0xf0)
  t = mlDentro(first ? 0xaf1a : 0xaf16, first ? o : o + 3)
  t += 7 + 53 + 6 + (first ? 17 : 22) + 5
  A = Z = LC; HN = 16; CY = 0
  if (LC === 1) { cyc += t + 5; back() } else { cyc += t + 2; PC = first ? 0x4285 : 0x42a7 }
  stat.work += 60;
}
/** Traz a ficha do personagem para a memória rápida. */
function mlTraz() {
  if (near(330)) return norm()
  var o = M[0xaf28] << 8 | (M[0xaf29] & 0xf0)
  M.copyWithin(0xffd0, o, o + 32)
  o += 32; H = o >> 8; L = o & 255; D = 0xff; E = 0xf0; B = Z = CY = 0; HN = 512; A = M[0xffef]
  cyc += 318; back()
  stat.work += 70;
}
/** Medidas da figura atual e a ficha de volta ao lugar. Devolve os ciclos. */
function mlDevolve() {
  var T = bankOf(2), o = M[0xaf28] << 8 | (M[0xaf29] & 0xf0), z = M[0xaf06], p = (z !== 0 ? 0x935 : 0x737) + M[0xffdb] * 2
  p = T[p] | (T[p + 1] << 8)
  if (p < 0x4000 || p > 0x7ffc) T = M; else p -= 0x4000
  M[0xffe3] = T[p]; M[0xffe4] = T[p + 1]; M[0xffe5] = T[p + 2]; M[0xffe6] = T[p + 3]; if (T !== M) p += 0x4000
  M.copyWithin(o, 0xffd0, 0xfff0)
  H = 0xff; L = 0xf0; D = o >> 8; E = (o + 32) & 255; C = p & 255; B = Z = CY = 0; HN = 512; A = M[0xffef]
  stat.work += 90;
  return 6 + 8 + (z !== 0 ? 3 : 5) + 43 + 22 + 287 + 8
}
function mlGuarda() { if (near(390)) return norm(); cyc += mlDevolve(); back() }
/** Percorre a lista de personagens: pula os vazios e prepara o próximo, até a rotina que decide o que ele faz. */
function mlEntra() {
  var h = (H << 8) | L, n = 0, v = 0, t = 0, o = 0, z = 0, odd = M[0xfff0] & 1, room = IME === 0 ? NEVER : limit - 55, from = cyc
  if (PC === 0x412e) { if (cyc > room) return norm(); H = 0xad; L = 8; h = 0xad08; PC = 0x4131; cyc += 3 }
  while (cyc <= room) {
    v = M[h]
    if (v === 0) { cyc += 48; z = h } // vazio: só o último fica anotado
    else {
      if (near(680)) break
      M[0xaf28] = h >> 8; M[0xaf29] = h & 255; M[0xaf3e] = M[0xaf2e] = 0
      o = h & 0xfff0; t = 25 + (v === 1 ? 3 : 2) + 6; PC = v === 1 ? 0x426d : 0x4147
      if (odd === 0) t += 10
      else {
        t += mlDentro(0xaf1a, o) + 7 + 53 + 6 + 17 + 5
        if (LC === 0) { put(0x41, v === 1 ? 0x61 : 0x4a); H = o >> 8; L = (o & 255) + 1; A = Z = CY = 0; HN = 16; PC = 0x4285; cyc += t + 2; return }
        t += 5
      }
      if (v === 1) {
        t += 7
        if (odd === 0) { // de volta à tela? primeiro um lado, depois o outro
          t += 6 + 7 + 53 + 6 + 17 + mlDentro(0xaf0a, o) + 5
          if (LC === 1) {
            t += 2 + 53 + 6 + 22 + mlDentro(0xaf0e, o + 3) + 5
            if (LC === 1) { put(0x41, 0x6a); D = 0xaf; E = 6; H = o >> 8; L = (o & 255) + 4; A = Z = 1; HN = 16; CY = 0; PC = 0x4222; cyc += t + 2; return }
          }
          t += 5 + 23
        } else t += 6 + 10 + 23
      } else {
        t += 13
        if (odd !== 0) t += 10
        else {
          t += mlDentro(0xaf16, o + 3) + 7 + 53 + 6 + 22 + 5
          if (LC === 0) { put(0x41, 0x53); H = o >> 8; L = (o & 255) + 4; A = Z = CY = 0; HN = 16; PC = 0x42a7; cyc += t + 2; return }
          t += 5
        }
        t += 7 + 6 + 6 + 318 + 6 + 16
        M.copyWithin(0xffd0, o, o + 32)
        o += 32; H = o >> 8; L = o & 255; D = 0xff; E = 0xf0; B = Z = CY = 0; HN = 512
        A = M[0xa24e] = 0x16; wrMbc(0x2100, 0x16)
        put(0x41, 0x5c); put(0x41, 0x93); put(0x3a, 0x5b); PC = 0x4000; cyc += t
        stat.work += 170;
        return
      }
      cyc += t
    }
    n++; h += 32; PC = 0x4131
    if (h > 0xaeff) { cyc -= 2; PC = 0x417d; break }
  }
  stat.work += 60 + n * 26;
  if (z !== 0 && z === h - 32) { M[0xaf28] = z >> 8; M[0xaf29] = z & 255; M[0xaf3e] = M[0xaf2e] = 0 }
  if (cyc === from) return norm()
  if (n === 0) return
  H = h >> 8; L = h & 255; D = 0; E = 32; A = H; Z = (H - 0xaf) & 255; HN = H ^ 0xaf ^ Z | 512; CY = PC === 0x417d ? 0 : 1
}
/** Começo da rotina que decide o que o personagem faz. */
function mlCerebro() {
  var z = M[0xffdf], t = 13, x = 0
  if (near(130) || M[0xa224] === 255 || M[0xffe7] !== 0 || M[0xaf3e] !== 0) return norm()
  if (M[0xa24f] !== 0) { M[0xffe2] = 0; t += 6 } else t += 3
  t += 6 + 16 + 9 + 14 + 7 + 4; M[0xa24e] = 0x16
  if (z === 0) t += 3
  else {
    B = M[0xaf08]; x = ((M[0xaf29] >> 5) & 1) ^ B; t += 18
    if (x !== 0) { A = Z = x; HN = CY = 0; cyc += t + 5; back(); return }
    t += 2
  }
  M[0xaf09] = 1; t += 10
  A = M[0xffeb]
  if (A !== 0) { Z = A; HN = 16; CY = 0; cyc += t + 4; PC = 0x4101; return }
  t += 8; A = M[0xaf06]
  if (A !== 0) { Z = A; HN = 16; CY = 0; cyc += t + 4; PC = 0x5c04; return }
  A = M[0xffd5]; put(0x40, 0x40); cyc += t + 3 + 3 + 4; PC = 0x28
  stat.work += 120;
  mlSalta()
}
/** Salto por tabela: rst 28. */
function mlSalta() {
  if (near(24)) return norm()
  var a = (A << 1) & 255, p = (M[SP] | (M[SP + 1] << 8)) + a
  CY = 0; A = Z = a; HN = 0; SP = (SP + 2) & 65535
  E = L = M[p]; D = H = M[p + 1]; PC = (H << 8) | L; cyc += 23
  M[SP - 1] = H; M[SP - 2] = L
  stat.work += 60;
}
/** Desenha o personagem na lista de quadradinhos. Com o banco 3 na memória. Devolve os ciclos, ou 0 se for grande demais. */
function mlPinta() {
  var T = bankOf(3), t = 7, b = 0, c = 0, f = 0, d = 0, h = 0, v = 0, n = 0, z = M[0xaf06]
  A = M[0xffd8]
  if (A === 2) t += 52
  else { Z = (A - 2) & 255; return 10 }
  b = (M[0xffd4] + 16 - M[0xa2b0]) & 255; c = (M[0xffd1] + 8 - M[0xa2b1]) & 255; f = M[0xffdc] ^ M[0xffdd] ^ M[0xffde]
  d = (z !== 0 ? 0xf11 : 0xb1) + M[0xffdb] * 2; d = (T[d] | (T[d + 1] << 8)) - 0x4000
  if (d < 0 || d > 0x3f00) return 0
  t += 8 + (z !== 0 ? 3 : 5) + 5
  if (M[0xaf3e] === 0 && M[0xffe2] !== 0x80 && b < 0xb8 && c < 0xb8) { for (h = d; T[h] !== 0x80; h += 4) if (++n > 11) return 0 }
  M[0xffd9] = b; M[0xffda] = c; M[0xaf2b] = f
  if (M[0xaf3e] !== 0) return t + 5
  t += 7
  if (M[0xffe2] === 0x80) return t + 5
  t += 7
  if (b > 0xb7) return t + 5
  t += 7
  if (c > 0xb7) return t + 5
  t += 2 + 33; h = 0xa100 | M[0xff8d]; n = 0
  for (;;) {
    v = T[d]
    if (v === 0x80) { t += 9; break }
    n++; t += 12
    if (f & 64) { v = 248 - v; t += 10 } else t += 5
    v = (v + b) & 255; t += 3
    if (v > 0x9f) { d += 4; t += 14; continue }
    M[h++] = v; v = T[d + 1]; t += 12
    if (f & 32) { v = 248 - v; t += 10 } else t += 5
    v = (v + c) & 255; t += 3; d += 2
    if (v > 0xa7) { h--; M[h] = 0; d += 2; t += 16; continue }
    M[h] = v; M[h + 1] = T[d]; M[h + 2] = T[d + 1] ^ f; h += 3; d += 2; M[0xff8d] = h & 255; t += 38
  }
  d += 0x4000; B = b; C = c; D = d >> 8; E = d & 255; H = h >> 8; L = h & 255; A = 0x80; Z = CY = 0; HN = 512
  stat.work += 140 + n * 60;
  return t
}
function mlDesenho() {
  if (near(1100)) return norm()
  var t = mlPinta()
  if (t === 0) return norm()
  cyc += t; back()
}
/** O personagem já decidiu: desenha, guarda a ficha e passa ao próximo. */
function mlVolta() {
  if (near(1600) || (M[SP] | (M[SP + 1] << 8)) !== 0x4193 || (M[SP + 2] | (M[SP + 3] << 8)) !== 0x415c) return mlBanco()
  var t = mlPinta()
  M[0xa24e] = A = 2
  if (t === 0) { wrMbc(0x2100, 2); cyc += 14; back(); return }
  t += 14 + 6 + 16 + 14 + 5
  if (M[0xaf09] !== 0) { M[0xffe7] = 0; t += 6 } else t += 3
  M[0xaf09] = 0; t += 5
  cyc += t + 6 + mlDevolve() + 4 + 3
  SP = (SP + 4) & 65535; SOFT = 1
  mlSegue()
  mlCauda()
  stat.work += 110;
}
/** Passa ao próximo da lista. */
function mlSegue() {
  var h = (M[0xaf28] << 8 | M[0xaf29]) + 32
  H = h >> 8; L = h & 255; D = 0; E = 32; A = H; Z = (H - 0xaf) & 255; HN = H ^ 0xaf ^ Z | 512
  if (Z === 0) { CY = 0; cyc += 21; PC = 0x417d; return }
  CY = 1; cyc += 23; PC = 0x4131
  stat.work += 30;
  if (cyc < limit) mlEntra()
}
function mlVai() {
  if (limit - cyc < 40 || M[0xa24e] !== bank) return norm()
  SOFT = 1; mlSegue(); mlCauda()
}
/** Fim da lista: procura quem está entrando na tela e volta para a corrente do quadro. */
function mlAcaba() {
  if (limit - cyc < 12) return norm()
  put(0x41, 0x80); PC = 0x4c31; cyc += 6
  mlNasce()
  if (PC !== 0x4180 || limit - cyc < 24) return
  M[0xaf24] = M[0xffcb]; A = M[0xaf25] = M[0xffca]; cyc += 20; back()
  stat.work += 40;
}
/** Procura, na lista da fase, personagem que esteja entrando na tela: para a frente, ou de volta se a câmera recua. */
function mlNasce() {
  var v = M[0xaf22], c = M[0xaf00], b = M[0xaf01], t = 0, h = 0, u = 0, n = 0, room = IME === 0 ? NEVER : limit - 120
  if (cyc > room) return norm()
  if (v === 0) { A = Z = CY = 0; HN = 16; cyc += 10; back(); return }
  t = v === 1 ? 11 : 14
  if (c === 255) { A = 255; Z = CY = 0; HN = 512; cyc += t + 11; back(); return }
  h = M[0xaf1e] << 8 | M[0xaf1f]
  if (h < 0xa040 || h > 0xdf00) return norm() // a lista fica na memória do cartucho
  u = M[h]; t += 8 + 1 + 10 + 4
  if (u === 255) { A = 255; Z = CY = 0; HN = 512; C = c; H = h >> 8; L = h & 255; cyc += t + 5; back(); return }
  t += 5
  for (;;) {
    n++; t++
    if (v === 1 ? u > c : u < c) { t += 7; break }
    if (u === c) {
      t += 13; u = M[h + 1]
      if (v === 1 ? u > b : u < b) { t += v === 1 ? 7 : 5; break }
      if (u === b) return norm()
      t += v === 1 ? 3 : 5
    } else t += 4
    if (n > 8) return norm()
    u = M[v === 1 ? h + 6 : h - 6]
    if (u === 255) { t += 16 + 5; break }
    h += v === 1 ? 6 : -6; t += 33
  }
  if (cyc + t > room) return norm()
  M[0xaf1e] = h >> 8; M[0xaf1f] = h & 255
  A = u; cyc += t; back()
  stat.work += 70 + n * 30;
}

// ── fim de quadro ──
/** Aviso de fim de quadro: rolagem, cores, relógio, mapa ou placar, lista de quadradinhos e som (que não toca). */
function mlQuadro() {
  if (IME === 1 || M[0xa2c9] !== 0 || M[0xff9b] === 12 || M[0xa248] !== 0 || M[0xff9b] === 0x13 || M[0xa28e] !== 0 || M[0xffa0] !== 0x3e || M[0xffa1] !== 0xa1) return norm()
  var v = 0, d = 0, b = bank, T = null, s = 0, a = 0, k = 0
  put(A, flags()); put(B, C); put(D, E); put(H, L); cyc += 23
  wr(0xff42, M[0xa2b0]); cyc += 7; wr(0xff43, M[0xa2b1]); cyc += 7; wr(0xff47, M[0xa27e]); cyc += 7; wr(0xff48, M[0xa27f]); cyc += 7; wr(0xff49, M[0xa280]); cyc++
  v = g16(0xa266) - 1; cyc += 20
  if (v < 0) { v = 0; cyc += 11 } else cyc += 3
  s16(0xa266, v); cyc += 8 + 8 + 8 + 8 + 8 + 5
  if (M[0xaa01] !== 0) {
    b = M[0xa258]; cyc += 10 + 6 + 3; put(1, 0xbd); D = 0xa9; E = 255
    mlEnvia(); SP += 2
    M[0xaa01] = 0; cyc += 12
  } else {
    cyc += 3 + 6 + 5; v = M[0xa299]
    if (v === 0) cyc += 5
    else {
      d = (v >> 4) << 1; b = 0x1d; cyc += 28
      if (M[0xa298] < d) cyc += 5
      else { // mais um desenho da animação do cenário: 4 blocos
        k = (M[0xa2cd] + 1) & 3; M[0xa298] = 0; M[0xa2cd] = k
        s = 0x2680 + (((v - 1) & 15) << 8) + (k << 6); T = bankOf(0x1d); cyc += 684
        for (a = 0x9200; a < 0x9240;) {
          k = 0
          do { v = T[s++]; if (M[a] !== v) { M[a] = v; k = 1 } a++ } while (a & 15)
          if (k === 1) { v = (a - 0x8001) >> 4; if (tileD[v] === 0) { tileD[v] = 1; tileQ[V.tileN++] = v } }
        }
        stat.work += 500;
      }
    }
    cyc += 6 + 5
    if (M[0xff9b] !== 4) cyc += 5
    else {
      cyc += 2
      v = M[0xa22c]; wr(0x9c02, (v >> 4) + 128); wr(0x9c03, (v & 15) + 128)
      v = M[0xa263]; wr(0x9c07, (v & 15) + 128)
      v = M[0xa262]; wr(0x9c08, (v >> 4) + 128); wr(0x9c09, (v & 15) + 128)
      v = M[0xa28d]; wr(0x9c0d, (v >> 4) + 128); wr(0x9c0e, (v & 15) + 128)
      wr(0x9c11, (M[0xa255] + 128) & 255)
      v = M[0xa254]; wr(0x9c12, (v >> 4) + 128); wr(0x9c13, (v & 15) + 128)
      cyc += 130
    }
  }
  cyc += 6 + 4; wr(0xff46, 0xa1); cyc += 166; A = Z = CY = 0; HN = 512
  stat.work += 300;
  if (M[0xff9b] === 4 && M[0xa2ce] === 0) { cyc += 30; put(1, 0xcf); put(0x20, 0x99); mlSom(); cyc += 4; SP += 2; mlFim() }
  else { PC = 0x1c8; wrMbc(0x2100, b) }
}
/** Saída do aviso. */
function mlFim() {
  if (IME === 1 || M[0xff9b] === 0x18) return norm()
  var f = 0
  wrMbc(0x2100, M[0xa24e]); M[0xff82] = 1
  L = M[SP]; H = M[SP + 1]; E = M[SP + 2]; D = M[SP + 3]; C = M[SP + 4]; B = M[SP + 5]; f = M[SP + 6]; A = M[SP + 7]
  Z = f & 128 ? 0 : 1; HN = ((f & 32) >> 1) | ((f & 64) << 3); CY = (f >> 4) & 1
  PC = M[SP + 8] | (M[SP + 9] << 8); SP = (SP + 10) & 65535; IME = 1; limit = 0; cyc += 37
  stat.work += 80;
}
/** Lê os botões. */
function mlControle() {
  if (near(90)) return norm()
  var a = M[0xff80], b = (keys & 15) << 4, c = b | (keys >> 4) & 15
  M[0xa2d0] = a; M[0xff00] = 255
  M[0xff81] = (a ^ c) & c; M[0xff80] = c
  B = b; C = c; A = 0x30; Z = M[0xff81]; HN = 16; CY = 0
  cyc += 79; back()
  stat.work += 100;
}
/** Relógio da fase. */
function mlRelogio() {
  var v = (M[0xa24b] - 1) & 255, s = M[0xa224] | M[0xa2e3] | M[0xa24f], t = 42 + 16
  if (near(90) || (M[0xff40] & 32) === 0 || M[0xff4a] !== 0x88 || M[0xa29b] !== 0 || M[0xa271] !== 0 || M[0xa2dc] === 3 || (s === 0 && v === 0)) return norm()
  M[0xa238] = M[0xa237] = M[0xa28a] = 0
  B = M[0xa224]; C = M[0xa2e3]
  if (s !== 0) t += 4; else { t += 16; M[0xa24b] = v }
  A = M[0xa2dc]; Z = (A - 3) & 255; HN = A ^ 3 ^ Z | 512; CY = A < 3 ? 1 : 0
  cyc += t + 11; back()
  stat.work += 100;
}

// ── a corrente do quadro ──
/** Acordou do aviso de fim de quadro: conta o quadro e volta ao começo do laço. */
function mlAcorda() {
  if (near(60) || M[0xff82] === 0) return norm()
  M[0xff97] = M[0xff97] + 1; M[0xa298] = M[0xa298] + 1; M[0xff82] = M[0xff8d] = 0; M[0xff8c] = 0xc0
  A = Z = HN = CY = 0; cyc += 39; back()
  stat.work += 50;
  if (PC === 0x29c) { PC = 0x264; cyc += 4 }
}
/** Começo do laço: botões e a rotina da tela atual. */
function mlGira() {
  if (near(240) || M[0xa20e] !== 0 || M[0xa2dc] === 3 || M[0xa2ce] !== 0) return norm()
  M[0xaa01] = 0; cyc += 24; put(2, 0x76); mlControle()
  cyc += 26 + 6 + 3 + 4; A = M[0xff9b]; put(2, 0x7c); put(2, 0xb0); PC = 0x28
  stat.work += 50;
  mlSalta()
}
/** Em fase, nada pendente: espera o próximo quadro. */
function mlDescansa() {
  var k = M[0xff80] & 15
  if (near(80) || M[0xff9b] !== 4 || (M[0xa28e] | M[0xa28f]) !== 0 || k === 15) return norm()
  M[0xa249] = M[0xa24a]; M[0xa24a] = M[0xa2a8] = B = CY = 0
  A = k; Z = (k - 15) & 255; HN = k ^ 15 ^ Z | 512; CY = 1; put(2, 0x9c); PC = 0x2ff; cyc += 73
  stat.work += 60;
}
/** Em fase: botões travados?, relógio. */
function mlFase() {
  if (near(140) || M[0xa24e] !== bank) return norm()
  B = M[0xa266]; A = B | M[0xa267]; HN = CY = 0
  if (A === 0) cyc += 13; else { M[0xff81] = M[0xff80] = A = 0; cyc += 19 }
  Z = A; put(5, 0xea); troca(1); A = 1; cyc += 6 + 14; PC = 0x5d25
  stat.work += 50;
  mlRelogio()
}
/** Chão e lados. */
function mlDesce() {
  if (!chama(0xf87, 0xf8a, 0x12a2)) return norm()
  mlTeto()
  if (chama(0xf8a, 0xf8d, 0x1416)) mlLados()
  stat.work += 30;
}
/** O que há na altura da cabeça do jogador. */
function mlTopo() {
  if (near(160)) return norm()
  var x = (g16(0xffc2) + 16) & 65535, y = (g16(0xffc0) + (M[0xa216] === 0 ? 0x1c : 0x12)) & 65535, v = mlCasa(y, x)
  if (v === 0x7e) return norm()
  s16(0xffb9, x); s16(0xffb7, y); M[0xa20d] = A = v; Z = (v - 0x38) & 255; HN = v ^ 0x38 ^ Z | 512; CY = v < 0x38 ? 1 : 0
  cyc += M[0xa216] === 0 ? 142 : 140; back()
  stat.work += 100;
}
/** De uma posição para a casa do mapa, sem o desconto da borda. */
function mlLugar() {
  if (near(50)) return norm()
  var b = M[0xffb7], c = M[0xffb9]
  H = ((((M[0xffb8] & 15) << 4) | (b >> 4)) + 0xb0) & 255; L = ((M[0xffba] & 15) << 4) | (c >> 4)
  A = rd((H << 8) | L); Z = L; HN = CY = 0; cyc += 42; back()
  stat.work += 80;
}
/** Antes de conferir quem encostou no jogador. */
function mlTodos() {
  if (near(30)) return norm()
  M[0xa26b] = M[0xa2d4] = 0; A = Z = M[0xa224]; HN = 16; CY = 0; cyc += 19
  if (A !== 0) back(); else { H = 0xad; L = 0; PC = 0x2d8f }
  stat.work += 40;
}
function mlTiro() {
  if (near(50)) return norm()
  H = 0xaa; L = 0x80; PC = 0x599a; cyc += 3
  mlTiros()
}
function mlNada() {
  if (near(16) || M[0xa2b6] !== 0) return norm()
  A = Z = CY = 0; HN = 16; cyc += 10; back()
  stat.work += 20;
}
/** Da câmera ao fim do quadro: 612, 621 ou 63c. */
function mlPasso() {
  if (limit - cyc < 60 || M[0xa24e] !== bank) return norm()
  SOFT = 1
  if (PC === 0x612) mlComeco()
  if (segue(0x621)) mlMeia()
  mlCauda()
}
function mlComeco() {
  chama(0x612, 0x615, 0x87c); mlBorda()
  if (!chama(0x615, 0x618, 0xb2d)) return
  mlCamera()
  if (!chama(0x618, 0x61b, 0x2065)) return
  mlMira()
  if (!chama(0x61b, 0x61e, 0x2d0d)) return
  mlBanco()
  if (segue(0x530d)) mlVeste()
  if (!chama(0x61e, 0x621, 0x2c85)) return
  mlBanco()
  if (segue(0x5997)) mlTiro()
  stat.work += 120;
}
function mlMeia() {
  var v = M[0xa221]
  if (limit - cyc < 60) return
  A = v; Z = (v - 16) & 255; HN = v ^ 16 ^ Z | 512; CY = v < 16 ? 1 : 0
  if (CY === 1) { cyc += 12; put(6, 0x29); PC = 0x2d80; mlTodos(); if (segue(0x2d8f)) mlVivos() } else { cyc += 9; PC = 0x629 }
  if (PC !== 0x629 || limit - cyc < 40 || M[0xa287] & 2) return
  A = M[0xa287]; Z = 0; HN = 16; cyc += 9; PC = 0x631
  chama(0x631, 0x634, 0x2a5b); mlBanco()
  if (segue(0x6485)) mlNada()
  if (PC !== 0x634 || limit - cyc < 60 || M[0xa28b] & 0xf0) return
  M[0xa264] = M[0xff8d]; put(6, 0x3c); A = Z = CY = 0; HN = 16; cyc += 7 + 6 + 8; PC = 0x65c
  mlBanco()
  if (segue(0x4000)) mlConta()
  if (segue(0x412e)) mlEntra()
  stat.work += 120;
}
/** O fim das correntes: última busca, restos do quadro anterior, menu. E o banco certo de volta. */
function mlCauda() {
  if (M[0xa24e] === 2) { if (segue(0x417d)) mlAcaba(); if (segue(0x667)) { cyc += 4; back() } }
  if (chama(0x63c, 0x63f, 0x2d02)) {
    mlBanco()
    if (segue(0x52e7)) mlApaga()
    if (M[0xff81] !== 8 && limit - cyc > 24 && PC === 0x63f) { A = M[0xff81]; Z = (A - 8) & 255; HN = A ^ 8 ^ Z | 512; CY = A < 8 ? 1 : 0; cyc += 6 + 10 + 4; back() }
  }
  stat.work += 60;
  solta()
}

// ───── Battle Arena Toshinden ─────
const folga = (n) => (IME === 1 ? limit - cyc : NEVER) - n
/**
 * Som pulado, sem nem ir ao banco dele: a luta usa 9 bancos, e o relógio guarda 8. Sem o do som, nenhum precisa ser lido de novo.
 * Um só ponto do jogo consulta a música (toOuve), e ali o som volta a rodar.
 */
function toSom() { if (EAR > 0) { EAR--; return norm() }
  A = M[0xc801]; wrMbc(0x2000, A); jgSom()
}
function toOuve() { EAR = 4; norm() }
/** Divisão: HL / DE. Resultado em BC, resto em HL. */
function toDiv() {
  var h = (H << 8) | L, d = (D << 8) | E, b = (B << 8) | C, a = A, t = 0, n = 0, c = 0, at = PC, room = folga(90), done = false
  if (room < 0) return norm()
  if (at === 0x2d11) { a = 1; b = h; t = 4; at = 0x2d15 }
  if (at === 0x2d15) {
    // dobra o divisor até passar do valor
    for (;;) {
      if (t > room) { A = Z = a; HN = (a & 15) === 0 ? 16 : 0; CY = 0; break }
      n++
      if (d > 32767) { t += 7; at = 0; break }
      d += d; t += 12
      if (h < d) { t += ((h ^ d) > 255 ? 40 : 38) + 4; d >>= 1; at = 0; break }
      if (h === d) {
        b = 1 << a; t += 50 + a * 8
        H = L = 0; D = d >> 8; E = d & 255; B = (b >> 8) & 255; C = b & 255; A = Z = 0; HN = 512; CY = (b >> 16) & 1
        cyc += t; back(); done = true; break
      }
      t += ((h ^ d) > 255 ? 35 : 38) + 10; a++
    }
    if (done === true) return
    if (at === 0) { M[0xca41] = a; t += 13; h = b; b = 0; at = 0x2d34; Z = d & 255; HN = CY = 0; A = a }
  }
  if (at === 0x2d34) {
    a = M[0xca41]
    for (;;) {
      if (t > room) { if (n > 0 && c >= 0) { A = M[0xca41] } break }
      n++
      if (h < d) t += ((h ^ d) > 255 ? 40 : 38) + 14
      else { t += ((h ^ d) > 255 ? 35 : 38) + 10; h -= d; b |= 1 }
      b = (b + b) & 65535; c = d & 1; d >>= 1; t += 17
      a--; M[0xca41] = a
      if (a !== 0) { t += 3; A = Z = a; HN = 512 | ((a & 15) === 15 ? 16 : 0); CY = c; continue }
      t += 13; b >>= 1; A = 0; Z = b & 255; HN = CY = 0; done = true
      break
    }
  }
  H = h >> 8; L = h & 255; D = d >> 8; E = d & 255; B = b >> 8; C = b & 255; cyc += t
  if (done === true) back(); else PC = at
  stat.work += 50 + n * 9;
}
/** HL = A x E. */
function toVezes() {
  var a = A, v = a * E, t = 123
  if (near(135)) return norm()
  while (a !== 0) { t += a & 1; a >>= 1 }
  H = v >> 8; L = v & 255; D = E; E = 0; A = Z = 0; HN = 512; CY = 0; cyc += t; back()
  stat.work += 40;
}
/** Os últimos botões formam este golpe? Compara a lista do golpe com os 16 (ou 32) passos guardados. */
function toGolpe() {
  var p = (H << 8) | L, b = B << 8, c = C, d = D, e = E, t = 0, n = 0, v = 0, w = 0, r = -1, room = folga(80)
  if (room < 0) return norm()
  if (PC === 0x5672) {
    put(D, E); M[0xca3d] = L; M[0xca3e] = H; e = 0
    if (M[0xc87e] === 0) { c = 0x77; d = 16; t = 28 } else { c = 0x67; d = 32; t = 31 }
  }
  for (;;) {
    if (t > room) break
    n++; v = M[p]; t += 4
    if ((v & 15) !== 0) {
      t += 6
      if (d > 3) t += 3
      else {
        e = v; w = M[b | c]; t += 11
        if ((w & 3 & v) === v) { t += 3; r = 1; break }
        t += 15
        if (((w >> 2) & 3 & v) === v) { t += 3; r = 2; break }
        t += 5
      }
    } else {
      w = M[b | c] & 0xf0; t += 6
      if (w === 0) {
        e = (e + 1) & 255; t += 7
        if (e !== 3) t += 3
        else { t += 15; p = M[0xca3d] | (M[0xca3e] << 8) }
      } else { e = 0; t += 6; if (w !== v) t += 3; else { t += 4; p++ } }
    }
    c = (c + 1) & 255; d--; t += 2
    if (d === 0) { t += 2; r = 0; break }
    t += 3
  }
  H = p >> 8; L = p & 255
  if (r < 0) { C = c; D = d; E = e; PC = 0x568b; cyc += t; A = 0; Z = d; HN = 512; return }
  if (r === 0) { t += 8; A = Z = HN = CY = 0; C = c }
  else {
    v = c - 0x67; M[b | c] = 0; t += 21 + v * 10
    while (v > 0) { c--; v--; M[b | c] = 0 }
    A = r; C = 0x67; Z = 0; HN = 512; CY = 0
  }
  D = M[SP + 1]; E = M[SP]; SP += 2; cyc += t; back()
  stat.work += 50 + n * 14;
}
/** Põe os blocos de um lutador na lista de peças. */
function toPecas() {
  var p = (H << 8) | L, q = (D << 8) | E, b = B, c = C, t = 0, n = 0, v = 0, w = 0, flip = M[0xc9ca], y = M[0xc9c8], x = M[0xc9c7], kind = M[0xc9cc], up = M[0xc9cd], room = folga(140)
  if (room < 0 || q < 0xc000 || q > 0xdf9f || c > 40) return norm()
  if (PC === 0x2375) { p += 2; c = (c - 1) & 255; t = c === 0 ? 8 : 9; Z = c; HN = 512 | ((c & 15) === 15 ? 16 : 0) }
  else if (c === 0) return norm()
  while (c !== 0 && t <= room) {
    n++
    M[q] = y + M[p + 1]
    if ((flip & 32) !== 0) { M[q + 1] = 248 - M[p] + x; t += 45 } else { M[q + 1] = x + M[p]; t += 37 }
    w = M[p + 2]; v = M[p + 3]; t += 9
    if ((v & 128) !== 0 || kind === 1) {
      t += v & 128 ? 3 : 15
      if (w < 0x40) { t += 18; if (M[0xc9cb] === 0) { t += 3; M[0xca41] = 0x60 } else { t += 8; M[0xca41] = 0xa0 } } else { t += 15; M[0xca41] = 0xa0 }
      M[q + 2] = M[0xca41] + w; t += 13
    } else if (kind === 2) { M[q + 2] = w; t += 20 } else { M[q + 2] = b; b = (b + 2) & 255; t += 24 }
    M[q + 3] = flip ^ (v & 0x60); q += 4; t += 30; A = up
    if (up !== 0) {
      p += 2; t += 6
      H = p >> 8; L = p & 255; D = q >> 8; E = q & 255; B = b; C = c; Z = up; HN = 16; CY = 0
      put(0x23, 0x75); PC = 0x23d4; cyc += t
      return
    }
    p += 4; c--; t += c === 0 ? 11 : 12; Z = c; HN = 512 | ((c & 15) === 15 ? 16 : 0); CY = 0
  }
  H = p >> 8; L = p & 255; D = q >> 8; E = q & 255; B = b; C = c; PC = c === 0 ? 0x237b : 0x22f8; cyc += t
  stat.work += 40 + n * 26;
}
/** Manda 16 bytes de desenho para a tela, 3 por linha, esperando o intervalo de cada uma. */
function toEnvio() {
  var p = (H << 8) | L, q = (D << 8) | E, at = PC, t = 0, n = 0, x = 0, s = 0, k = 0, room = limit - cyc - 185
  if (IME === 0 || lcdOn === 0) return norm()
  while (t <= room) {
    x = cyc + t - fs; if (x >= FR) x -= FR
    s = (x / 114) | 0
    if (s > 142) break
    n++; x += 9 - s * 114; t += 7 // a leitura cai 2 ciclos depois do começo da instrução
    if (x >= 114) x -= 114
    if (x > 62) { k = ((122 - x) / 9) | 0; t += k * 9; x += k * 9 - 114 } // ainda no intervalo da linha anterior
    x += 8; t += 8
    if (x < 63) { k = ((70 - x) / 8) | 0; t += k * 8 }
    t += 11
    wr(q, A = M[p]); p++; q++
    if (at === 0x2457) { at = 0; t += 11; break }
    wr(q, M[p]); p++; q++; wr(q, A = M[p]); p++; q++
    t += 19; at += 13
  }
  if (n === 0) return norm()
  H = p >> 8; L = p & 255; D = q >> 8; E = q & 255; Z = 0; HN = 16; CY = 0; cyc += t
  if (at === 0) back(); else PC = at
  stat.work += 40 + n * 24;
}
/** Zera o resto da lista de peças. */
function toZera() {
  var l = L, k = 0xa0 - l, room = folga(8), t = 0
  if (k > 0) { t = (room / 11) | 0; if (t < k) k = t; if (k < 1) return norm() } else k = 0
  if (k > 0) M.fill(0, (H << 8) | l, (H << 8) | (l + k))
  L = l += k; t = k * 11
  if (l < 0xa0) { A = Z = HN = CY = 0 } else { A = l; Z = l - 0xa0; HN = 512; CY = 0; t += 6; PC += 9 }
  cyc += t
  stat.work += 36;
}
/** Zera um pedaço da ficha do lutador. */
function toLimpa() {
  var n = (D << 8) | E, k = (folga(0) / 11) | 0, a = (B << 8) | C
  if (k > n) k = n
  if (k < 1 || B < 0xc0 || C + k > 255) return norm()
  M.fill(0, a, a + k); C += k; n -= k; D = n >> 8; E = n & 255; A = Z = D | E; HN = CY = 0
  if (n === 0) { cyc += k * 11 - 1; PC += 8 } else cyc += k * 11
  stat.work += 36;
}
/** Desenha uma barra de vida: cheios, um pedaço, vazios. A do segundo lutador é espelhada. */
function toBarra() {
  var two = PC === 0x421f, o = two ? 0xc9e5 : 0xc9e1, d = M[o], b = M[o + 1], c = M[o + 2], h = two ? 0x988b : 0x9880, i = two ? d : c, j = two ? c : d, t = 41 + (i + j) * 14
  if (d > 20 || c > 20 || near(330)) return norm()
  for (; i > 0; i--) wr(h++, two ? 0x4c : 0x41)
  if ((b & 7) === 0) t += 4; else { t += 7; wr(h++, (b & 7) + (two ? 0x53 : 0x4c)) }
  for (; j > 0; j--) wr(h++, two ? 0x41 : 0x4c)
  A = Z = CY = 0; HN = 16; B = b; C = c; D = d; H = h >> 8; L = h & 255; PC = two ? 0x4261 : 0x4204; cyc += t - 5
  stat.work += 90;
}
// Contas miúdas com ponteiros, chamadas dezenas de vezes por quadro. Cada uma tem duas entradas: a direta e a de um byte (rst).
/** HL += A. */
function toSoma() {
  var l = L + A, h = H + (l >> 8), t = PC === 0x30 ? 20 : 10
  if (near(25)) return norm()
  HN = (H & 15) + (l >> 8) > 15 ? 16 : 0; CY = h >> 8; L = l & 255; A = Z = H = h & 255; cyc += t; back()
  stat.work += 16;
}
/** HL += 2 x A. */
function toDobro() {
  var h = (H << 8) | L, r = h + A * 2, t = PC === 0x38 ? 30 : 20
  if (near(35)) return norm()
  HN = ((h ^ (A * 2) ^ r) >> 8) & 16; CY = r >> 16; Z = A >> 7; H = (r >> 8) & 255; L = r & 255; cyc += t; back()
  stat.work += 16;
}
/** HL = o endereço guardado em HL. */
function toPonteiro() {
  var h = (H << 8) | L, t = PC === 8 ? 27 : 17
  if (near(32) || h > 0xfefe) return norm()
  A = L = M[h]; H = M[h + 1]; cyc += t; back()
  stat.work += 16;
}
/** Chama a rotina A do banco 1. */
function toLonge() {
  var p = 0x34da + A * 2
  if (near(115)) return norm()
  HN = ((0x34da ^ (A * 2) ^ p) >> 8) & 16; CY = 0; Z = A >> 7
  M[0xca3d] = L; M[0xca3e] = H; M[0xc801] = M[0xc802] = 1
  put(3, 0x9c); A = 1; PC = M[p] | (M[p + 1] << 8); cyc += 108; wrMbc(0x2000, 1)
  stat.work += 40;
}
/** E volta ao banco de quem chamou. */
function toVolta() {
  if (near(30)) return norm()
  M[0xc801] = M[0xc9f7]; wrMbc(0x2000, M[0xc9f7]); cyc += 23; back()
  stat.work += 24;
}
/** Envia a lista de peças para a tela, pela rotina que o jogo copia para a memória rápida. */
function toLista() {
  var c = M[0xdefe] === 0 ? 0xde : 0xdf, t = 193 + (c === 0xde ? 5 : 7), flip = M[0xdeff] !== 0
  if (near(230) || M[0xff80] !== 0xfa || M[0xff8c] !== 0xfa || M[0xff9d] !== 0xe0 || M[0xffa1] !== 0x3d || M[0xffa4] !== 0xc9) return norm()
  CY = 0
  if (!flip) t -= 5
  else if (c === 0xdf) { c = 0xde; t += 3 } else { c = 0xdf; CY = 1; t += 4 }
  C = c; wrIo(0xff46, c); A = Z = 0; HN = 512; PC += 3; cyc += t
  stat.work += 40;
}
/** Espera a tela entrar no intervalo da linha (2513) ou sair dele (2524). */
function toEspera() {
  var x = cyc + 2 - fs, s = 0, k = 0, t = 0
  if (lcdOn === 0) return norm()
  if (x >= FR) x -= FR
  s = (x / 114) | 0; x -= s * 114
  if (PC === 0x2513) {
    if (s > 143) return norm()
    if (x < 63) k = ((70 - x) / 8) | 0
    t = k * 8 + 11; if (near(t)) return norm()
    A = 0
  } else {
    if (s < 144 && x > 62) { k = ((123 - x) / 10) | 0; x += k * 10 - 114; s++ }
    t = k * 10 + 10; if (near(t)) return norm()
    A = s > 143 ? 1 : x < 20 ? 2 : 3
  }
  Z = A; HN = 16; CY = 0; cyc += t; back()
  stat.work += 24;
}
/** Prepara a montagem de um lutador: lê a ficha dele (lugar, lado, banco dos desenhos) e o começo da lista de blocos. */
function toFicha() {
  var h = H << 8, x = 0, y = M[h | 3], t = 252, p = 0, n = 0
  if (near(345)) return norm()
  if (y === 0x78) y += M[0xca2a]
  M[0xc9c9] = M[h | 0x24]; M[0xc9d2] = M[h | 0x25]; M[0xc9cd] = M[h | 0x36]; M[0xc9ca] = M[h | 0x23]; M[0xc9cb] = M[h | 0x5c]
  M[0xc9cc] = M[h | 1]; M[0xc9ce] = M[h | 0x2d]; M[0xc9cf] = M[h | 0x2e]; M[h | 0x29] = M[0xc9c6]
  x = M[h | 5] - M[0xca29] + 8
  M[0xc801] = M[0xc9ce]; p = M[h | 0x33] | (M[h | 0x34] << 8); wrMbc(0x2000, M[0xc9ce])
  C = M[p]
  if ((M[0xc9ca] & 32) !== 0) { t += 17; x -= M[p + 1] } else { t += 18; x += M[p + 1] }
  M[0xc9c7] = x; M[0xc9c8] = y + M[p + 2]; p += 11; H = p >> 8; L = p & 255
  n = 0x8000
  if (M[0xc9cb] !== 0) { n = 0x8180; t += 5 } else t += 3
  if (M[0xc9d2] !== 0) { n += 0x300; t += 5 } else t += 3
  M[0xc9d0] = n & 255; M[0xc9d1] = n >> 8
  if (M[0xdefe] !== 0) { D = 0xdf; t += 5 } else { D = 0xde; t += 3 }
  if (M[0xc9c6] < 0xa0) { E = M[0xc9c6]; t += 3 } else { E = 0x9e; t += 4 }
  A = B = M[0xc9c9]; Z = D; HN = CY = 0; PC = 0x22f8; cyc += t
  stat.work += 90;
}
/** Prepara o envio de um bloco: acha o desenho e o lugar dele. */
function toDesenho() {
  var h = (H << 8) | L, v = M[h + 1], p = 0
  if (near(105)) return norm()
  if (v > 127) { A = v; Z = 128; HN = 16; cyc += 11; back(); return }
  put(H, L); put(D, E); put(0x23, 0xfc)
  p = (((M[h] | (v << 8)) & 0xfff) << 4) + 0x4000; Z = v & 15; HN = CY = 0
  M[0xc801] = M[0xc9cf]; wrMbc(0x2000, M[0xc9cf])
  H = p >> 8; L = p & 255; E = M[0xc9d0]; A = D = M[0xc9d1]
  PC = 0x2416; cyc += 92
  stat.work += 40;
}
/** Mais um quadro da mesma pose: só o contador anda, e o banco dos desenhos nem precisa vir. */
function toPasso() {
  var h = H << 8, v = (M[h | 0x3c] + 1) & 255, w = (v + 1) & 255, m = M[h | 0x3b], t = 53
  if (v >= m || near(80)) return norm()
  M[h | 0x3c] = v; D = E = v; Z = w - m; CY = w < m ? 1 : 0; HN = 512 | ((w & 15) < (m & 15) ? 16 : 0)
  if (w < m) t = 53
  else {
    v = (M[h | 0x3e] + 1) & 255; w = M[h | 0x3d]; t = 62; Z = v - w; CY = v < w ? 1 : 0; HN = 512 | ((v & 15) < (w & 15) ? 16 : 0)
    if (Z === 0) { M[h | 0x42] = 1; t = 66 }
  }
  A = M[0xc801] = 1; wrMbc(0x2000, 1)
  L = M[SP]; H = M[SP + 1]; C = M[SP + 2]; B = M[SP + 3]; SP += 4; cyc += t; back()
  stat.work += 40;
}
/** Acha a rotina da ação do lutador, sem trazer o banco 2 à vista. */
function toAcao() {
  var b = B << 8, u = M, h = 0x4d8c + M[b | 0x5e] * 2, v = M[b | 0x9e]
  if (near(205) || h > 0x7ffe) return norm()
  u = bankOf(2); h = (u[h - 0x4000] | (u[h - 0x3fff] << 8)) + v
  if (h < 0x4000 || h > 0x7c00) return norm()
  HN = ((h ^ (v * 2) ^ (h + v * 2)) >> 8) & 16; CY = 0; Z = v >> 7
  h += v * 2 - 0x4000
  A = M[0xc9f7] = M[0xc801] = u[h]; L = u[h + 1]; H = u[h + 2]; C = 0x9e
  wrMbc(0x2000, A); PC = 0x2f17; cyc += 194
  stat.work += 40;
}
/** Tamanho de cada parte da barra de vida. */
function toTamanho() {
  var two = PC === 0x4451, g = two ? 0xc100 : 0xc000, o = two ? 0xc9e5 : 0xc9e1, v = M[g + 0x98], k = 1, x = 0
  if (near(70)) return norm()
  M[g + 0x9a] = A
  if (v === 255) v = 0
  B = v & 7; D = v >> 3; if (B === 0) k = 0
  x = (9 - D) & 255; HN = 512 | ((x & 15) < k ? 16 : 0); CY = x < k ? 1 : 0; A = C = Z = (x - k) & 255
  M[o] = D; M[o + 1] = B; M[o + 2] = C; PC = two ? 0x4468 : 0x4448; cyc += 65 - k
  stat.work += 30;
}
/** Passa ao próximo golpe da lista. */
function toProximo() {
  var h = (H << 8) | L, t = 0, f = 0
  if (near(75) || (PC === 0x565b && A !== 0)) return norm()
  if (PC === 0x565b) {
    h = (M[SP] | (M[SP + 1] << 8)) + 3; f = M[SP + 2]; A = M[SP + 3]; SP += 4
    CY = (f >> 4) & 1; HN = 512 | ((A & 15) === 0 ? 16 : 0); A = Z = (A - 1) & 255; t = 19
    if (A === 0) { H = h >> 8; L = h & 255; PC = 0x5666; cyc += 18; return }
  }
  put(A, flags()); put(h >> 8, h & 255); put(0x56, 0x5b); h++
  A = L = M[h]; H = M[h + 1]; PC = 0x5672; cyc += t + 47
  stat.work += 40;
}

// ───── carregamento ─────
/** Grava n bytes na tela, copiados de s ou, se s é negativo, iguais a v. Só anota o que mudou. */
function toPoe(d, s, v, n) {
  var e = d + n, a = 0, q = 0, x = 0
  if (d < 0x8000 || e > 0x9800) { for (; d < e; d++) wr(d, s < 0 ? v : M[s++]); return }
  x = s - d
  while (d < e) {
    a = d; q = (d | 15) + 1; if (q > e) q = e
    if (s < 0) { while (a < q && M[a] === v) a++; if (a < q) M.fill(v, a, q) }
    else { while (a < q && M[a] === M[a + x]) a++; if (a < q) M.copyWithin(a, a + x, q + x) }
    if (a < q) { a = (d - 0x8000) >> 4; if (tileD[a] === 0) { tileD[a] = 1; tileQ[V.tileN++] = a } }
    d = q
  }
}
/** Enche a tela com D: BC bytes a partir de HL. */
function toEnche() {
  var n = (B << 8) | C, h = (H << 8) | L, k = ((limit - cyc) / 3) | 0
  if (n === 0 || h < 0x8000 || (h + n > 0xa000 && (h < 0xfe00 || h + n > 0xfea0))) return norm()
  if (k < 1) { cyc = limit; return }
  if (k > n) k = n
  toPoe(h, -1, D, k); h += k; n -= k; cyc += k * 3
  H = h >> 8; L = h & 255; B = n >> 8; C = n & 255
  if (n === 0) { A = Z = HN = CY = 0; cyc += 8; back() } else PC = 0x1e46
  stat.work += 40 + k / 4;
}
/** O mesmo num retângulo do mapa: B de largura, C linhas. */
function toFaixa() {
  var h = (H << 8) | L, w = B, c = C, t = w * 3 + 12
  if (w === 0 || w > 32 || c === 0 || h < 0x8000 || h + c * 32 > 0xa000) return norm()
  while (c > 0 && limit - cyc >= t) { toPoe(h, -1, D, w); h += 32; c--; cyc += t }
  H = h >> 8; L = h & 255; C = c
  if (c === 0) { A = D; Z = CY = 0; HN = 512; back() } else { cyc = limit; PC = 0x1e5c }
  stat.work += 300;
}
/** Copia BC blocos de desenho de HL para DE. */
function toCopia() {
  var n = (B << 8) | C, h = (H << 8) | L, d = (D << 8) | E, k = ((limit - cyc) / 60) | 0
  if (n === 0 || d < 0x8000 || d + n * 16 > 0xa000 || h + n * 16 > 0xe000 || (h < 0xa000 && h + n * 16 > 0x8000)) return norm()
  if (k < 1) { cyc = limit; return }
  if (k > n) k = n
  toPoe(d, h, 0, k * 16); n -= k; h += k * 16; d += k * 16; cyc += k * 60
  H = h >> 8; L = h & 255; D = d >> 8; E = d & 255; B = n >> 8; C = n & 255
  if (n === 0) { A = Z = HN = CY = 0; back() } else PC = 0x1d32
  stat.work += 40 + k * 10;
}
/** Copia um retângulo do mapa de DE para HL: B de largura, C linhas. A segunda entrada soma um valor a cada bloco. */
function toQuadro() {
  var h = (H << 8) | L, d = (D << 8) | E, w = B, c = C, t = w * 4 + 12, v = PC === 0x1daa ? M[0xc80f] : 0, i = 0
  if (w === 0 || w > 32 || c === 0 || h < 0x8000 || h + c * 32 > 0xa000 || d + w * c > 0xe000) return norm()
  while (c > 0 && limit - cyc >= t) {
    if (v === 0) toPoe(h, d, 0, w); else for (i = 0; i < w; i++) wr(h + i, (M[d + i] + v) & 255)
    d += w; h += 32; c--; cyc += t
  }
  H = h >> 8; L = h & 255; D = d >> 8; E = d & 255; C = c
  if (c === 0) { A = (M[d - 1] + v) & 255; Z = CY = 0; HN = 512; back() } else cyc = limit
  stat.work += 300;
}
/** Enche a memória comum com D. */
function toMemoria() {
  var n = (B << 8) | C, h = (H << 8) | L
  if (n === 0 || h < 0xc000 || h + n > 0xe000) return norm()
  if (limit - cyc < 40) { cyc = limit; return }
  M.fill(D, h, h + n); h += n; H = h >> 8; L = h & 255
  A = B = C = Z = HN = CY = 0; PC = 0x2bb2; cyc += 40
  stat.work += 30;
}
/** Ao ligar: apaga a memória, 256 bytes de cada vez. */
function toComeco() {
  if (H < 0xc0 || H > 0xdf) return norm()
  M.fill(0, (H << 8) | L, (H + 1) << 8); H++
  L = Z = CY = 0; HN = 512; PC = 0x293; cyc += 40
  stat.work += 30;
}
// Desenhos guardados com compressão. Uma fila de 16 bits diz se vem um byte novo ou um trecho repetido, e de que tamanho.
let tW = 0, tN = 0, tP = 0
/** Anda um bit na fila e devolve o próximo. */
function toBit() {
  tW = (tW << 1) & 65535
  if (--tN === 0) { tW = M[tP] | (M[tP + 1] << 8); tP += 2; tN = 16 }
  return tW >> 15
}
function toConta() {
  var n = 0
  if (tW > 32767) return 3
  if (toBit() === 1) return 4
  if (toBit() === 1) return 5
  if (toBit() === 1) return 6
  if (toBit() === 1) return toBit() === 1 ? 8 : 7
  if (toBit() === 1) return M[tP++] + 17
  n = toBit() * 4; n += toBit() * 2
  return n + toBit() + 9
}
/** Abre um desenho comprimido de HL para cb90. */
function toSolta() {
  var h = (H << 8) | L, n = M[h] | (M[h + 1] << 8), d = 0xcb90, e = d + n, c = 0, b = 0, k = 0, last = M[0xcb8b], len = -1, s = 0
  if (e > 0xde00 || h > 0xdf00) return norm()
  if (limit - cyc < 1500) { cyc = limit; return }
  tP = h + 4; tW = M[h + 2] | (M[h + 3] << 8); tN = 16
  while (d < e) {
    if (tW > 32767) { M[d++] = M[tP++]; b = 0; c = 1; toBit(); continue }
    if (toBit() === 0) {
      last = c = M[tP++]
      if (toBit() === 1) { b = toBit() * 4; b += toBit() * 2; b += toBit() + 1 }
      else if (c === 0) { toBit(); len = k = toConta(); while (k-- > 0) M[d++] = 0; b = c = 0; toBit(); continue }
      else b = 0
      s = d - ((b << 8) | c); M[d++] = M[s]; M[d++] = M[s + 1]; b = 0; c = 2; toBit(); continue
    }
    last = c = M[tP++]
    if (toBit() === 0) {
      if (c === 0) {
        if (toBit() === 1) { last = M[tP++]; toBit(); k = last + 20; while (k-- > 0) M[d++] = M[tP++] }
        else { last = M[tP++]; toBit(); len = k = toConta(); while (k-- > 0) M[d++] = last; toBit() }
        b = c = 0
        continue
      }
      b = 0
    } else {
      b = toBit()
      if (toBit() === 0) b++
      else {
        b = b * 2 + toBit()
        if (toBit() === 0) b += 3
        else {
          b = b * 2 + toBit()
          if (toBit() === 0) b += 7
          else {
            b = b * 2 + toBit()
            if (toBit() === 0) b += 15
            else {
              b = b * 2 + toBit()
              if (toBit() === 0) b += 31
              else { b = b * 2 + toBit(); b = b * 2 + toBit() + 63 }
            }
          }
        }
      }
    }
    toBit(); len = k = toConta(); s = d - ((b << 8) | c)
    while (k-- > 0) M[d++] = M[s++]
    b = c = 0; toBit()
  }
  M[0xcb86] = M[0xcb87] = 0; M[0xcb88] = tW & 255; M[0xcb89] = tW >> 8; M[0xcb8a] = tN; M[0xcb8b] = last
  if (len >= 0) { M[0xcb8c] = len & 255; M[0xcb8d] = len >> 8 }
  M[0xcb8e] = d & 255; M[0xcb8f] = d >> 8
  B = b; C = c; A = D = d >> 8; E = d & 255; H = tP >> 8; L = tP & 255; Z = CY = 0; HN = 16; cyc += 1200; back()
  stat.work += 400 + n * 5;
}
/** Espera por um quadro: nada muda até a próxima interrupção. */
function toPausa() {
  if (IME === 0 || (PC === 0x1eb0 ? M[0xc809] === 0 : M[0xc80a] >= B)) return norm()
  cyc = limit
  stat.work += 10;
}
/** Abertura: a cada linha a imagem desce um pouco, por uma interrupção de tela. */
function toOnda() {
  var k = M[0xc87b], y = M[0xff45], x = cyc - fs, v = 0, up = y < M[0xc87c]
  if (x >= FR) x -= FR
  if (k === 0 || k === 2 || lcdOn === 0 || x > 16000) return norm()
  cyc += 37; wrIo(0xff45, up ? y + 1 : 2); cyc += 6
  x = (cyc + 2 - fs) % 114
  if (x < 63) cyc += (((70 - x) / 8) | 0) * 8
  cyc += 11
  if (up) { v = M[0xc87d]; cyc += 7; wrIo(0xff42, v); M[0xc87d] = v - 1; cyc += 15 } else { cyc += 4; wrIo(0xff42, 0); cyc += 10 }
  back(); IME = 1; limit = 0
  stat.work += 70;
}

// ───── Tetris Blast, Tetris 2, Tetris Plus, Tetris Attack e Super Mario Land 2 ─────
let SOM = 0, EAR = 0 // tempo médio da rotina de som pulada; quadros em que ela ainda precisa rodar
/** De cada jogo: soma do título, trechos que precisam ser idênticos, somas deles (só o banco 0, tudo), tempo do som e onde entra cada função. */
const GAMES = [
  [944360783, [0, 0x134, 0x1c, 0, 0x20, 2, 0, 0x6b, 9, 0, 0x10ef, 0x10, 0, 0x1573, 0xb1, 1, 0x488b, 0x55, 1, 0x4900, 0x4c], [1820414112, 1546563030], 3000, [0, 0x1573, 795, 1, 0x488b, 801, 1, 0x4900, 800], 'bl'],
  [3037701177, [0, 0x134, 0x1c, 0, 0x1bd, 0xc, 0, 0x20, 7, 0, 0x5b3, 0x26, 0, 0x610, 0x4c, 0, 0x694, 0xc5, 0, 0x7a3, 0x1b, 0, 0xa77, 0x43, 0, 0x1a68, 0x60, 0, 0x2efc, 0x17, 0, 0x2e79, 0x30, 0, 0x2fa4, 0x16, 0, 0x3011, 0x46, 1, 0x5d8e, 5, 1, 0x6d09, 5, 2, 0x4c06, 0x5b, 2, 0x7160, 0x30, 2, 0x72a5, 0x22], [2372815281, 837928606], 3000, [0, 0x7a3, 828, 0, 0x2e79, 830, 2, 0x7160, 827, 2, 0x72a5, 829, 0, 0x20, 803, 0, 0x1bd, 802, 0, 0x5b3, 805, 0, 0x5bb, 805, 0, 0x610, 806, 0, 0x636, 806, 0, 0x694, 808, 0, 0x6b1, 808, 0, 0x6ce, 808, 0, 0x6eb, 808, 0, 0x708, 807, 0, 0x1a68, 796, 0, 0x3011, 804, 1, 0x5d8e, 797, 1, 0x6d09, 797, 2, 0x4c06, 797, 2, 0x4c29, 797, 2, 0x4c40, 797, 2, 0x4c52, 797], 't2'],
  [143982273, [0, 0x134, 0x1c, 0, 0x1b78, 0x12, 0, 0x1e22, 0x19, 1, 0x5211, 9, 1, 0x544a, 9, 1, 0x769b, 0x20, 3, 0x4000, 0x40], [833192674, 4107534164], 900, [0, 0x1b78, 812, 0, 0x1e22, 809, 1, 0x5211, 811, 1, 0x769b, 810, 3, 0x4000, 798], 'tp'],
  [2533508719, [0, 0x134, 0x1c, 0, 0x4a4, 0x46, 0, 0x1500, 0x7b, 1, 0x40cb, 0xb, 1, 0x4105, 0xf, 1, 0x412e, 0xe, 1, 0x43df, 0x96, 1, 0x470d, 0x28, 1, 0x478e, 0x2c, 1, 0x4e7c, 0x5d, 1, 0x5b34, 0x5f], [1770215403, 2587121963], 900, [0, 0x4a4, 814, 0, 0x4b5, 814, 0, 0x4dd, 813, 0, 0x1500, 832, 1, 0x40cd, 815, 1, 0x43e1, 816, 1, 0x478f, 817, 1, 0x470e, 818, 1, 0x4e7e, 819, 1, 0x5b34, 820], 'ta'],
  [516295325, [0, 0x134, 0x1c, 0, 0x28, 0xc, 0, 0x154, 0x91, 0, 0x264, 0x3b, 0, 0x2ad, 3, 0, 0x2ff, 0x1d, 0, 0x5d8, 0x90, 0, 0x76e, 0x70, 0, 0x87c, 0x52b, 0, 0xf74, 0x8b, 0, 0x1093, 0x5c, 0, 0x118c, 5, 0, 0x12a2, 0xdf, 0, 0x1401, 0x3f, 0, 0x14a9, 0x110, 0, 0x160d, 0x2f, 0, 0x16b1, 1, 0, 0x16cf, 0xf9, 0, 0x181f, 0x93, 0, 0x1c02, 0x176, 0, 0x1d78, 9, 0, 0x1da7, 1, 0, 0x1e01, 0x33, 0, 0x1e3e, 0xba, 0, 0x1efd, 0x57, 0, 0x1fd5, 0x3a, 0, 0x2065, 0x1b, 0, 0x208c, 0xe, 0, 0x20a7, 0xb, 0, 0x21f1, 0x14, 0, 0x2741, 5, 0, 0x2a5b, 0xb, 0, 0x2c64, 0xb, 0, 0x2c85, 0xb, 0, 0x2d02, 0x16, 0, 0x2d80, 0x34, 0, 0x2ee0, 0x95, 0, 0x3080, 0x1b, 0, 0x31a2, 5, 0, 0x3252, 0x12, 0, 0x32c4, 5, 0, 0x331f, 0x12, 0, 0x3454, 5, 0, 0x387e, 0x55, 0, 0x3a50, 0x14, 0, 0x3a8c, 0x14, 0, 0x3c80, 0x14, 0, 0x3caa, 7, 1, 0x5297, 0x6b, 1, 0x530d, 0x216, 1, 0x5997, 0xb, 1, 0x59df, 0xc, 1, 0x5d25, 0x25, 1, 0x5d6a, 0x1a, 1, 0x5e12, 6, 1, 0x6485, 5, 2, 0x4000, 0x18d, 2, 0x418d, 0xb3, 2, 0x426d, 0x18, 2, 0x428f, 0x18, 2, 0x42d5, 0x43, 2, 0x45aa, 4, 2, 0x4c31, 0x47, 3, 0x4000, 0xb1, 4, 0x4030, 0x4d, 22, 0x4000, 0x40], [192856780, 2887741665], 900, [0, 0x28, 741, 0, 0x264, 750, 0, 0x27c, 751, 0, 0x300, 752, 0, 0x5d8, 753, 0, 0x612, 749, 0, 0x621, 749, 0, 0x63c, 749, 0, 0xf87, 754, 0, 0x1e01, 755, 0, 0x1f32, 756, 0, 0x2d80, 757, 0, 0x154, 745, 0, 0x1cf, 746, 0, 0x5ea, 726, 0, 0x87c, 730, 0, 0x9c1, 824, 0, 0xa8d, 824, 0, 0xb01, 825, 0, 0xb2d, 731, 0, 0xf74, 727, 0, 0xf8d, 728, 0, 0xf9c, 729, 0, 0x12a2, 725, 0, 0x1416, 723, 0, 0x1c02, 724, 0, 0x1e7f, 722, 0, 0x1e90, 722, 0, 0x1efd, 822, 0, 0x1fd5, 747, 0, 0x2065, 732, 0, 0x2d8f, 821, 0, 0x3a5b, 743, 1, 0x54fe, 758, 1, 0x5997, 759, 1, 0x6485, 760, 2, 0x416a, 761, 2, 0x417d, 762, 1, 0x5297, 734, 1, 0x52bb, 826, 1, 0x52e7, 735, 1, 0x530d, 733, 1, 0x599a, 831, 1, 0x5d25, 748, 2, 0x4000, 823, 2, 0x412e, 739, 2, 0x4131, 739, 2, 0x41a7, 737, 2, 0x41ba, 738, 2, 0x426d, 736, 2, 0x428f, 736, 2, 0x4c31, 744, 3, 0x4000, 742, 4, 0x4030, 799, 22, 0x4000, 740], 'ml'],
  [4105060791, [0, 8, 4, 0, 0x10, 4, 0, 0x30, 4, 0, 0x38, 4, 0, 0x134, 0x1c, 0, 0x28b, 0xd, 0, 0x2dc, 0xb, 0, 0x2f6, 7, 0, 0x31e, 7, 0, 0x338, 7, 0, 0x370, 0x38, 0, 0x3ab, 0xf, 0, 0x1774, 3, 0, 0x17cb, 3, 0, 0x1d22, 0x2f, 0, 0x1d89, 0x1e, 0, 0x1da7, 0x26, 0, 0x1e45, 0x34, 0, 0x1eb0, 0xe, 0, 0x1f81, 0x4a, 0, 0x20f8, 9, 0, 0x21f8, 9, 0, 0x2231, 0xc7, 0, 0x22f8, 0x83, 0, 0x23d4, 0x28, 0, 0x2416, 0x49, 0, 0x2504, 0xf, 0, 0x2513, 7, 0, 0x2524, 7, 0, 0x2595, 0x69, 0, 0x2894, 0x2f6, 0, 0x2ba8, 0xc, 0, 0x2be8, 0x18, 0, 0x2c00, 0x2e, 0, 0x2d11, 0x51, 0, 0x2ef8, 0x1f, 0, 0x3684, 5, 1, 0x41c2, 0x32, 1, 0x421f, 0x32, 1, 0x4262, 0x1f, 1, 0x4431, 0x37, 5, 0x5b4b, 8, 15, 0x5654, 0x12, 15, 0x5672, 0x76], [2807049075, 3259706406], 120, [0, 0x20f8, 770, 0, 0x21f8, 770, 0, 0x22f8, 768, 0, 0x2375, 768, 0, 0x2416, 769, 0, 0x2423, 769, 0, 0x2430, 769, 0, 0x243d, 769, 0, 0x244a, 769, 0, 0x2457, 769, 0, 0x2be8, 766, 0, 0x2d11, 765, 0, 0x2d15, 765, 0, 0x2d34, 765, 0, 0x3684, 764, 1, 0x41c2, 772, 1, 0x421f, 772, 5, 0x5b4b, 771, 15, 0x5672, 767, 15, 0x568b, 767, 0, 8, 775, 0, 0x338, 775, 0, 0x30, 773, 0, 0x31e, 773, 0, 0x38, 774, 0, 0x2dc, 774, 0, 0x370, 776, 0, 0x39c, 777, 1, 0x4431, 778, 1, 0x4451, 778, 15, 0x5654, 779, 15, 0x565b, 779, 0, 0x3ab, 763, 0, 0x1774, 780, 0, 0x17cb, 780, 0, 0x2595, 781, 0, 0x2ef8, 782, 0, 0x2231, 784, 0, 0x23d4, 785, 0, 0x2513, 783, 0, 0x2524, 783, 0, 0x1e46, 786, 0, 0x1e5c, 787, 0, 0x1d32, 788, 0, 0x1d89, 789, 0, 0x1daa, 789, 0, 0x2bab, 790, 0, 0x28e, 791, 0, 0x2894, 792, 0, 0x1f81, 793, 0, 0x1eb0, 794, 0, 0x1eb7, 794], 'to'],
]
function gmCheck() {
  SOM = EAR = 0
  stat.cutsOf = ''
  if (nbanks < 3) return
  const title = sum(0x134, 15, [])
  let tmp = null
  for (let q = 0; q < GAMES.length; q++) {
    const g = GAMES[q], parts = g[1]
    if (g[0] !== title) continue
    let h = 0, has = 0
    for (let i = 0; i < parts.length; i += 3) {
      const b = parts[i]
      if (b > 0 && has === 0 && h !== g[2][0]) break // outra revisão do jogo
      if (b !== has) { if (tmp === null) tmp = new Uint8Array(0x4000); fetchBank(b, tmp); has = b }
      const u = b === 0 ? M : tmp, at = b === 0 ? parts[i + 1] : parts[i + 1] & 0x3fff
      for (let k = 0; k < parts[i + 2]; k++) h = (h * 31 + u[at + k]) >>> 0
    }
    if (h !== g[2][1]) continue
    SOM = g[3]; PKAT = g[4]; stat.cutsOf = g[5]
    pkMark(0, CODE); pkMark(1, code)
    stat.cuts += PKAT.length / 3
    // Mario Land 2: todos os pontos do banco 0 que trocam de banco do mesmo jeito
    if (g[5] === 'ml') for (let a = M.indexOf(0x3e); a >= 0 && a < 0x3ff0; a = M.indexOf(0x3e, a + 1)) {
      const o = M[a + 8]
      if (CODE[a] === 0 && M[a + 2] === 0xea && M[a + 3] === 0x4e && M[a + 4] === 0xa2 && M[a + 5] === 0xea && M[a + 6] === 0 && M[a + 7] === 0x21 && (o === 0xcd || o === 0xc3 || o === 0xc9)) CODE[a] = 721
    }
    return
  }
}
const norm = () => { if (SOFT === 1) wrMbc(0x2100, M[0xa24e]); F[choose(PC)]() }

/** Som pulado: só o tempo passa. */
function jgSom() {
  var t = SOM, r = limit - cyc
  if (IME === 1 && r < t) t = r > 0 ? r : 0
  cyc += t; back()
  stat.work += 30;
}
function tpSom() { M[0xffa0] = M[0xffa1] = 0; jgSom() }
function taSom() {
  var r = M[0xd368]
  if (r !== 0x1c && r !== 0x22) M[0xd360] = M[0xd368] = M[0xd370] = M[0xd378] = M[0xd3fb] = 0
  M[0xd3f0] = 0
  jgSom()
}
function mlSom() {
  if (M[0xa468] !== 0) M[0xa469] = M[0xa468]
  M[0xa460] = M[0xa468] = M[0xa470] = M[0xa478] = M[0xa45e] = 0
  jgSom()
}
function t2Som() { if (EAR > 0) { EAR--; return norm() } jgSom() }
/** O jogo quer saber se a música acabou: o som volta a rodar. */
function t2Ouve() { EAR = 4; norm() }

// ───── Tetris Blast ─────
/** A peça cabe nesta posição do tabuleiro? */
function blCabe() {
  var a = (M[0xc6bb] << 2) & 255, h = (a << 1) & 255, t = 95, x = M[0xc6b9], i = ((M[0xc6bd] << 2) + M[0xc724]) & 255
  h = (h << 1) + a
  var d = 0xca82 + h + (x > 127 ? x - 256 : x), p = 0x1ff9 + i * 2, b = 4, c = 4, v = 0, bad = false
  if (x > 127) t++
  p = M[p] | (M[p + 1] << 8)
  for (; b > 0 && !bad; b--) {
    t += 2
    for (c = 4; c > 0; c--) {
      v = M[p++]
      if (v !== 0) {
        if (M[d] !== 0) { t += 15; bad = true; break }
        t += 11
      }
      t += 14; d++
    }
    if (bad) break
    d += 16; t += 11
  }
  t += bad ? 8 : 5
  if (IME === 1 && cyc + t > limit) return norm()
  H = p >> 8; L = p & 255; D = d >> 8; E = d & 255; B = b; C = c; HN = 0
  if (bad) { A = Z = v; CY = 1 } else { A = D; Z = 0; CY = 0 }
  cyc += t; back()
  stat.work += 90 + (16 - b * 4) * 14;
}
/** Desenha a peça na lista de quadradinhos da tela. */
function blPeca() {
  var p = (H << 8) | L, b = B, e = E, c = 0, k = 0, n = 0, t = 0, v = 0, y = 0
  if (b > 24 || (b & 7) !== 0) return norm()
  k = 16 - (b >> 1)
  for (c = 0; c < k; c++) if (M[p + c] !== 0) n++
  if (near(380 + n * 70)) return norm()
  var by = M[0xffa4], bx = M[0xffa3], top = M[0xff98], me = M[0xffa5], all = M[0xc748], at = M[0xc723]
  for (;;) {
    t += 2
    for (c = 0; c < 32; c += 8) {
      v = M[p++]; t += 23
      if (v === 0) { t++; continue }
      y = (by + b - 16) & 255; D = 0xc0
      if (top < y) { t += 16; continue }
      M[0xc000 | e] = y; M[0xc000 | (e + 1 & 255)] = (bx + c + 8) & 255
      t += 70
      y = me === v ? 0x8f : 0x8e
      if (me === v) t++
      if (all !== 0) { y = 0x8f; t++ }
      M[0xc000 | (e + 2 & 255)] = y; M[0xc000 | (e + 3 & 255)] = at
      e = (e + 4) & 255
    }
    t--; b += 8; t += 9
    if (b === 32) break
  }
  H = p >> 8; L = p & 255; E = A = M[0xff99] = e; B = 32; C = 32; Z = 0; HN = 512; CY = 0
  cyc += t - 1 + 8; back()
  stat.work += 110 + k * 12 + n * 40;
}

// ───── Tetris 2 ─────
/** Espera do próximo quadro: o jogo sorteia números sem parar. */
function t2Gira() {
  var n = ((limit - cyc) / 79) | 0
  if (n < 1 || M[0xc153] !== 0 || (M[0xc81d] & 0xc1) !== 0) return norm()
  var a = M[0xc811], h = M[0xc810], v = 0, i = n
  do { a += 17; v = (a & 256) | h; a &= 255; h = (((v << 3) | (v >> 6)) & 255) ^ a } while (--i > 0)
  M[0xc811] = a; M[0xc810] = h
  A = Z = HN = CY = 0; cyc += n * 79
  stat.work += 60 + n * 26;
}
/** hl += a */
function t2Soma() {
  if (near(10)) return norm()
  var r = A + L, h = H, v = 0
  L = r & 255; v = h + (r >> 8); A = H = Z = v & 255; HN = h ^ v; CY = v >> 8
  cyc += 10; back()
  stat.work += 44;
}
/** hl = a * c, bit a bit. */
function t2Vezes() {
  if (near(100)) return norm()
  var a = A, c = C, C0 = C, t = 5 + 7 * 8, h = a * c, k = 0
  for (k = a & 127; k !== 0; k >>= 1) if (k & 1) t++
  c <<= 7; B = (c >> 8) & 255; C = c & 255; Z = 1; HN = CY = 0
  if (a > 127) { t += 13; B = Z = C0; C = 0 } else t += 6
  H = (h >> 8) & 255; L = h & 255
  cyc += t; back()
  stat.work += 110;
}
/** Põe um desenho na lista de quadradinhos: do começo (5b3) ou do meio (5bb). */
function t2Peca() {
  var room = IME === 0 ? NEVER : limit - 60, p = (H << 8) | L, d = 0, v = 0, n = 0, at = M[0xffb2]
  if (cyc > room || (PC !== 0x5b3 && D !== 0xc0)) return norm()
  if (PC === 0x5b3) {
    d = M[0xffa8]
    if (d === 0xa0) { A = d; Z = 0; HN = 512; CY = 0; cyc += 10; back(); return }
    D = 0xc0; cyc += 10
  } else d = E
  for (;;) {
    if (cyc > room) { PC = 0x5bb; v = 1; break }
    v = M[p++]
    if (v === 0x80) { cyc += 7; v = 0; break }
    M[0xc000 | d] = v + B; M[0xc000 | (d + 1 & 255)] = M[p] + C; M[0xc000 | (d + 2 & 255)] = M[p + 1]; M[0xc000 | (d + 3 & 255)] = at ^ M[p + 2]
    p += 3; d = (d + 4) & 255; n++; cyc += 37; v = 1
    if (d === 0xa0) { cyc--; v = 0; break }
  }
  E = A = d; H = p >> 8; L = p & 255; HN = 512; CY = v
  if (v !== 0) { Z = 1; return } // sem tempo: continua do meio
  Z = 0
  M[0xffa8] = d; cyc += 8; back()
  stat.work += 70 + n * 44;
}
/** Ficha de um dos quatro blocos da peça: traz (610) ou guarda (636) os 5 valores. */
function t2Cinco() {
  if (near(76)) return norm()
  var a = M[0xc6ab], i = 0xc5e0 + (((a << 2) + a) & 255), k = 0
  if (PC === 0x610) { for (k = 0; k < 5; k++) M[0xc6ac + k] = M[i + k]; A = M[i + 4] }
  else { for (k = 0; k < 5; k++) M[i + k] = M[0xc6ac + k]; A = M[0xc6b0] }
  Z = i >> 8; HN = CY = 0; cyc += 75; back()
  stat.work += 100;
}
/** Há algo na casa do tabuleiro apontada por c698 e c699? */
function t2Livre() {
  if (near(230)) return norm()
  var y = ((M[0xc699] + 16) & 255) >> 3, x = ((M[0xc698] >> 3) - 1) & 255, h = 0xc180 + y * 16, t = 192, k = 0, v = 0
  v = (h & 255) + x; h = ((h >> 8) + (v >> 8)) << 8 | (v & 255)
  for (k = y; k !== 0; k >>= 1) if (k & 1) t++
  M[0xffc1] = h & 255; M[0xffc2] = h >> 8
  v = M[0xffc3] = M[h]
  if (v & 15) { A = Z = 255; t += 3 } else A = Z = 0
  HN = CY = 0; cyc += t; back()
  stat.work += 120;
}
/** Um dos cantos do bloco atual, em pontos da tela. */
function t2Canto() {
  if (near(44)) return norm()
  var y = M[0xc6ad] + M[0xc0a0] + (PC === 0x694 || PC === 0x6ce ? 7 : 1), x = M[0xc0a1] + (PC < 0x6ce ? 8 : 255) & 255, c = M[0xc6ae], r = x + c
  M[0xc699] = y; A = M[0xc698] = Z = r & 255; HN = x ^ c ^ r; CY = r >> 8
  cyc += 43; back()
  stat.work += 80;
}

/** Este bloco da peça ainda tem vizinhos? */
function t2Bloco() {
  if (near(140)) return norm()
  var m = M[0xc15c], n = 0, k = 0, t = 47 + 64
  for (; k < 4; k++, m >>= 2) if ((m & 3) === 0) { t += 5; if (M[0xc656 + k] === 0) n++ }
  if (n === M[0xc15d]) A = Z = HN = 0; else { A = Z = 1; HN = 16 }
  CY = 0; cyc += t; back()
  stat.work += 110;
}
/** Posição do bloco atual. */
function t2Onde() {
  if (near(68)) return norm()
  var i = M[0xc6ab]
  M[0xc0a0] = M[0xc64a + (i << 1 & 255)]; A = M[0xc0a1] = M[0xc652 + i]
  Z = 0xc6 + (0x52 + i >> 8); HN = CY = 0; cyc += 67; back()
  stat.work += 60;
}
/** Monta a ficha do bloco para desenhar. */
function t2Ficha() {
  if (near(130)) return norm()
  var v = M[0xc6af] & 63, q = 0, t = 53 + 75
  if (v === 0) t = 53 + 11
  else if (v > 60) { q = 0x84 + (v & 3); t = 53 + 22 }
  else if ((v & 15) === 0) t = 53 + 25
  else q = (0x80 + (v << 4 & 0x30) + M[0xa77 + (v >> 2)]) & 255
  M[0xffc1] = v
  M[0xc5f6] = M[0xc6ad]; M[0xc5f7] = M[0xc6ae]; M[0xc5f8] = q; Z = M[0xc5f9] = M[0xc6b0] | 128; A = M[0xc5fa] = 128
  D = 0xc5; E = 0xfa; HN = CY = 0; cyc += t; back()
  stat.work += 120;
}
/** Um algarismo do placar: quantas vezes bc cabe em hl. */
function t2Digito() {
  var h = (H << 8) | L, b = (B << 8) | C, n = 0, p = M[0xffc2] << 8 | M[0xffc1], c = M[0xffc3], t = 0
  if (b === 0) return norm()
  n = (h / b) | 0; t = 2 + n * 12 + 9 + 18
  if (near(t + 40) || p < 0xc000 || p > 0xdf00) return norm()
  h -= n * b; D = n & 255
  Z = c
  if (c === 0 && D === 0) { t += 2 + 2 + 2 + 2 + 3; M[p] = 255 }
  else { t += c === 0 ? 7 + 6 : 3 + 6; Z = c || D; M[0xffc3] = 255; M[p] = D }
  p++; M[0xffc1] = p; A = M[0xffc2] = p >> 8
  H = h >> 8; L = h & 255; HN = CY = 0; cyc += t + 17; back()
  stat.work += 130;
}

// ───── Tetris Plus ─────
/** Passa pelas fichas vazias (1e22) da lista de objetos. */
function tpVaga() {
  var d = (D << 8) | E, k = M[0xc5a0], n = 0, room = IME === 0 ? NEVER : limit - 34, v = 0
  if (cyc > room) return norm()
  for (;;) {
    v = M[d + 6]
    if (v !== 0) { H = d + 6 >> 8; L = d + 6 & 255; A = Z = v; HN = CY = 0; PC = 0x1e28; cyc += 8; break }
    d += 32; k = (k - 1) & 255; n++; cyc += 31
    A = Z = k; HN = (k + 1) ^ k | 512; CY = 0; H = d >> 8; L = d & 255
    if (k === 0) { PC = 0x1e3b; cyc--; break }
    if (cyc > room) break
  }
  D = d >> 8; E = d & 255; M[0xc5a0] = k
  stat.work += 60 + n * 14;
}
/** Mesma coisa em outra lista (769b), à procura de um tipo de objeto. */
function tpLetra() {
  var d = (D << 8) | E, b = (B << 8) | C, k = M[0xc5a0], n = 0, room = IME === 0 ? NEVER : limit - 42
  if (cyc > room) return norm()
  for (;;) {
    if (M[d + 5] === 0x52) { H = d + 5 >> 8; L = d + 5 & 255; A = 0x52; Z = CY = 0; HN = 512; PC = 0x76a2; cyc += 9; break }
    d += 32; b += 4; k = (k - 1) & 255; n++; cyc += 39
    A = Z = k; HN = (k + 1) ^ k | 512; CY = 0; H = b >> 8; L = b & 255
    if (k === 0) { PC = 0x76bb; cyc--; break }
    if (cyc > room) break
  }
  D = d >> 8; E = d & 255; B = b >> 8; C = b & 255; M[0xc5a0] = k
  stat.work += 70 + n * 15;
}
/** Copia desenhos para a tela, cada um na folga de uma linha. */
function tpTela() {
  var s = (D << 8) | E, h = (H << 8) | L, b = B, t = 0, r = 0, k = 0, n = 0
  for (;;) {
    k = 0
    if (lcdOn) {
      r = cyc + 14 - fs; t = (r / 114) | 0; r -= t * 114
      if (t > 143) break // tela em repouso: a espera é longa, o jogo faz
      if (r < 63) k = ((70 - r) >> 3) << 3
    }
    if (cyc + k + 34 > limit) break
    A = M[s]; wr(h, A); cyc += k + 34
    s++; h++; b = (b - 1) & 255; n++
    if (b === 0) { cyc--; PC = 0x521a; break }
  }
  if (n === 0) return norm()
  D = s >> 8; E = s & 255; H = h >> 8; L = h & 255; B = Z = b; HN = (b + 1) ^ b | 512
  stat.work += 60 + n * 60;
}
/** Lista de desenhos, até o próximo código de controle. */
function tpLista() {
  var d = (D << 8) | E, h = (H << 8) | L, n = 0, v = 0, room = IME === 0 ? NEVER : limit - 24
  if (h < 0xc000 || h > 0xdf00) return norm()
  while (cyc <= room) { v = M[d + 1]; if (v > 0xfc) break; M[h++] = v; d++; n++; cyc += 22; A = v }
  if (n === 0) return norm()
  D = d >> 8; E = d & 255; H = h >> 8; L = h & 255
  Z = (A - 0xfd) & 255; HN = A ^ 0xfd ^ Z | 512; CY = 1
  stat.work += 50 + n * 18;
}

// ───── Tetris Attack ─────
/** Esconde os quadradinhos que sobraram na lista. */
function taLimpa() {
  var a = M[0xffa5], k = 40 - a, h = (H << 8) | L, n = 0
  if (D !== 0xff || E !== 0xa5 || k < 0 || h < 0xc000) return norm()
  n = IME === 0 ? k : ((limit - cyc - 10) / 21) | 0
  if (n < k) { if (n < 1) return norm() } else n = k
  if (n > 0) { M.fill(0, h, h + n * 4); M[0xffa5] = a + n; h += n * 4; H = h >> 8; L = h & 255; cyc += n * 21 }
  if (n < k) { A = Z = HN = CY = 0; return }
  A = 40; Z = CY = 0; HN = 512; cyc += 9; back()
  stat.work += 70;
}
/** Põe um desenho na lista: do começo (4a4) ou do meio (4b5). */
function taPeca() {
  var room = IME === 0 ? NEVER : limit - 75, i = M[0xffa5], h = (H << 8) | L, d = (D << 8) | E, v = 0, n = 0, done = false
  if (cyc > room || i > 40) return norm()
  if (PC === 0x4a4) { B = M[0xffa4]; C = M[0xffa3]; h = 0xc000 + (i << 2 & 255); cyc += 21 }
  for (;;) {
    if (cyc > room) { PC = 0x4b5; break }
    if (i === 40) { A = i; Z = CY = 0; HN = 512; cyc += 10; done = true; break }
    M[h] = M[d] + B; M[h + 1] = M[d + 1] + C; M[h + 2] = M[d + 2]; v = M[h + 3] = M[d + 3]
    h += 4; d += 4; i++; n++; cyc += 42
    A = Z = v & 15; HN = 16; CY = 0
    if (A !== 0) { cyc += 3; done = true; break }
  }
  M[0xffa5] = i; H = h >> 8; L = h & 255; D = d >> 8; E = d & 255
  if (done) back()
  stat.work += 80 + n * 46;
}
/** Varre as casas do tabuleiro e pula as que não têm nada em andamento. */
function taCasas() {
  var h = H << 8, l = L, b = B, c = C, v = 0, t = 0, n = 0, mark = M[0xc171], room = IME === 0 ? NEVER : limit - 50
  while (cyc <= room) {
    v = M[h | l]
    if (v & 64) {
      if (v & 0x3b) break
      t = 23
      if (mark === 0) { mark = M[0xc171] = b; t += 4 }
      A = CY = 0
    } else if (v & 128) break
    else { t = 13; A = v }
    n++; l = (l + 1) & 255; E = (E + 1) & 255; c--; t += 6
    if (c === 0) {
      l = (l + 2) & 255; E = l; b--; t += 6
      if (b === 0) { cyc += t - 1; PC = 0x4139; Z = 0; break }
      c = 6; t += 2
    }
    cyc += t
  }
  if (n === 0) return norm()
  L = l; B = b; C = c; HN = 512
  if (b !== 0) Z = 1
  stat.work += 60 + n * 28;
}
/** Casas que podem cair: apaga a marca das que já pousaram. */
function taQueda() {
  var h = H << 8, l = L, e = E, dd = D << 8, b = B, c = C, v = 0, w = 0, t = 0, n = 0, room = IME === 0 ? NEVER : limit - 75
  while (cyc <= room) {
    v = M[h | l]
    if ((v & 64) === 0) { t = 7; A = v }
    else if (v & 0x16) { t = 11; A = v & 0x16; CY = 0 }
    else {
      w = M[dd | e]
      if ((w & 64) === 0 || w & 0x37 || M[h - 256 | l] & 128) break
      CY = 0
      if (v & 8) { t = 39; A = v }
      else { if (w & 8) break; M[h | l] = 0x40; A = w; t = 51 }
    }
    n++; l = (l - 1) & 255; e = (e - 1) & 255; c--; t += 6
    if (c === 0) {
      l = (l - 2) & 255; e = (e - 2) & 255; b--; t += 7
      if (b === 0) { cyc += t - 1; PC = 0x4423; Z = 0; break }
      c = 6; t += 2
    }
    cyc += t
  }
  if (n === 0) return norm()
  L = l; E = e; B = b; C = c; HN = 512
  if (b !== 0) Z = 1
  stat.work += 60 + n * 34;
}
/** Procura três iguais em uma fileira. */
function taLinha() {
  var h = H << 8, l = L, v = 0, b = B, c = C, a = 0, t = 0, n = 0, room = IME === 0 ? NEVER : limit - 170
  if (cyc > room) return norm()
  for (;;) {
    a = l & 7; n++
    if (a > 3) { A = a; Z = a - 4; HN = a ^ 4 ^ Z | 512; CY = 0; cyc += 10; L = l; back(); break }
    v = M[h | l]
    if (v === 0) { cyc += 14; l++ }
    else if (v & 128) { cyc += 18; l++ }
    else {
      b = v & 15; c = 0; t = 21
      for (;;) {
        c++; l++; a = l & 7; n++
        if (a === 6) { t += 10; break }
        v = M[h | l]
        if (v & 128) { t += 16; break }
        if ((v & 15) !== b) { t += 20; break }
        t += 21
      }
      A = c; Z = (c - 3) & 255; HN = c ^ 3 ^ Z | 512
      if (c > 2) { CY = 0; cyc += t + 5; L = l; PC = 0x47ba; break }
      CY = 1; cyc += t + 6
    }
    if (cyc > room) { L = l; PC = 0x478f; break }
  }
  B = b; C = c
  stat.work += 50 + n * 24;
}
/** Procura três iguais em uma coluna. */
function taColuna() {
  var h = H << 8, l = L, v = 0, b = B, c = C, t = 0, n = 0, room = IME === 0 ? NEVER : limit - 250
  if (cyc > room || D !== 0 || E !== 8) return norm()
  for (;;) {
    n++
    if (l > 0x37) { A = l; Z = l - 0x38; HN = l ^ 0x38 ^ Z | 512; CY = 0; cyc += 8; L = l; back(); break }
    v = M[h | l]
    if (v === 0) { cyc += 13; l += 8 }
    else if (v & 128) { cyc += 17; l += 8 }
    else {
      b = v & 15; c = 0; t = 19
      for (;;) {
        c++; l += 8; n++
        if (l > 0x47) { t += 9; break }
        v = M[h | l]
        if (v & 128) { t += 15; break }
        if ((v & 15) !== b) { t += 19; break }
        t += 20
      }
      A = c; Z = (c - 3) & 255; HN = c ^ 3 ^ Z | 512
      if (c > 2) { CY = 0; cyc += t + 5; L = l; PC = 0x4735; break }
      CY = 1; cyc += t + 6
    }
    if (cyc > room) { L = l; PC = 0x470e; break }
  }
  B = b; C = c
  stat.work += 50 + n * 24;
}
/** Escolhe o desenho de cada casa de uma fileira. */
function taDesenha() {
  var h = H << 8, l = L, d = (D << 8) | E, c = C, v = 0, s = 0, t = 0, n = 0, q = 0, room = IME === 0 ? NEVER : limit - 110
  while (cyc <= room) {
    v = M[h | l] & 15; q = 0; t = 16
    if (v === 0) t = 38
    else {
      s = M[h + 256 | l]
      if (s & 128) break
      if (s & 2) { q = 0x4f61; t = 37 }
      else if (s & 4) t = 54
      else if (l > 0x47) { q = 0x4f68; t = 43 }
      else { if (M[0xc0d5] & 127) break; q = 0x4f5a; t = 56 }
    }
    if (q === 0) { M[d] = M[d + 1] = M[d + 12] = M[d + 13] = A = 255 }
    else { q = M[q + v]; M[d] = q; M[d + 1] = q + 1; M[d + 12] = q + 2; M[d + 13] = A = q + 3; t += 26 }
    d = d & 0xff00 | (d + 2 & 255); l = (l + 1) & 255; c--; n++; cyc += t + 16
    if (c === 0) { cyc--; PC = 0x4eac; break }
  }
  if (n === 0) return norm()
  L = l; D = d >> 8; E = d & 255; C = Z = c; HN = 512; CY = 0
  stat.work += 60 + n * 46;
}
/** Passa duas fileiras prontas para a tela. */
function taCopia() {
  if (near(170)) return norm()
  var h = (H << 8) | L, s = (D << 8) | E, k = 0, t = 0
  if (H < B) t = 5; else { h -= 0x400; t = 7 }
  for (k = 0; k < 12; k++) wr(h++, M[s++])
  h = h & 0xff00 | (h + 0x14 & 255)
  for (k = 0; k < 12; k++) wr(h++, M[s++])
  E = (s + 0x60) & 255; k = h; h += 0x114
  A = E; H = h >> 8; L = h & 255; CY = 0; C = Z = (C - 1) & 255; HN = 512
  cyc += t + 142
  if (C === 0) PC = 0x5b93; else cyc++
  stat.work += 80 + 24 * 24;
}

// ───── Super Mario Land 2 ─────
/** Passa pelos personagens (2d8f): longe do jogador, só a conta. Encostou, o jogo resolve. */
function mlVivos() {
  var h = (H << 8) | L, v = 0, n = 0, m = 0, t = 0, b = 0, c = 0, d = 0, e = 0, q = 0, z = 0, room = IME === 0 ? NEVER : limit - 250, end = false
  while (cyc <= room) {
    if (M[h + 0x17] & 0xf7) t = 15
    else {
      v = M[h + 0x12]
      if ((v & 128 ? v & 0x7f : v & 0x63) === 0) t = 53
      else {
        b = M[h + 9]; c = M[h + 10]; d = (M[h + 0x13] + b - 20) & 255
        t = 33 + (v & 128 ? 10 : 7) + 67 + 18
        if (M[0xa216] === 0) { t += 9; if (M[0xa291] === 0) { t += 3; e = 0 } else { t += 7; e = 0xf8 } }
        else { t += 10; if (M[0xa291] === 0) { t += 3; e = 8 } else { t += 4; e = 0 } }
        e = (M[h + 0x14] + b + e - d) & 255; q = (M[0xa23b] - d) & 255; z = -1
        if (q < e) { t += 33; d = (M[h + 0x15] + c - 5) & 255; e = (M[h + 0x16] + c + 4 - d) & 255; z = (M[0xa23c] - d) & 255; if (z < e) break; M[0xa245] = z }
        t += 7 + 8; m++
        M[0xa2a9] = v; M[0xa2aa] = M[h + 0x13]; M[0xa2ab] = M[h + 0x14]; M[0xa2ac] = M[h + 0x15]; M[0xa2ad] = M[h + 0x16]; M[0xa2ae] = b; M[0xa2af] = c; M[0xa244] = q
        B = b; C = c
      }
      M[0xa246] = 0
    }
    h += 32; n++; t += 14
    if (h > 0xaeff) { cyc += t - 1; PC = 0x2daf; end = true; break }
    cyc += t
  }
  stat.work += 60 + n * 26 + m * 110;
  if (n === 0) return norm()
  H = h >> 8; L = h & 255; D = 0; E = 32; A = H; Z = H - 0xaf & 255; HN = H ^ 0xaf ^ Z | 512; CY = end ? 0 : 1
  if (end && M[0xa2d4] === 0) { A = Z = 0; HN = 16; cyc += 10; back() }
}
/** Passa pelos lugares vazios da lista de tiros (599a). */
function mlTiros() {
  var h = H << 8, l = L, n = 0, room = IME === 0 ? NEVER : limit - 34
  while (cyc <= room) {
    if (M[h | l] !== 0) break
    n++; l = ((l & 0xf0) + 16) & 255; cyc += 28
    if (l === 0) { cyc += 3; back(); break }
  }
  if (n === 0) return norm()
  M[0xa23e] = 0; L = A = Z = l; HN = 16; CY = 0
  stat.work += 50 + n * 12;
}
/** De uma posição da fase para a casa do mapa. */
function mlMapa() {
  if (near(70)) return norm()
  var y = ((M[0xffb8] << 8 | M[0xffb7]) - 16) & 0xffff, x = ((M[0xffba] << 8 | M[0xffb9]) - 8) & 0xffff, a = (y >> 4) & 255, r = a + 0xb0
  H = r & 255; L = (x >> 4) & 255; B = x >> 8; C = x & 255
  A = M[0xa20d] = rd((H << 8) | L)
  Z = L; HN = CY = 0
  cyc += 62; back()
  stat.work += 90;
}
/** Uma medida: v - k vai para lo (0 se passar da borda) e v + k para hi. Devolve os ciclos. */
function mlLimite(v, k, lo, hi) {
  var r = v - k, t = 35
  if (r < 0) { r = 0; t = 43 }
  M[lo] = r >> 8; M[lo + 1] = r
  r = (v + k) & 65535; M[hi] = r >> 8; M[hi + 1] = r
  return t
}
/** Limites da tela em volta do jogador, para saber o que entra e o que sai. */
function mlConta() {
  if (near(420)) return norm()
  var y = M[0xffcb] << 8 | M[0xffca], x = M[0xffc9] << 8 | M[0xffc8], w = M[0xaf24] << 8 | M[0xaf25], t = 0
  t = 7 + mlLimite(y, 0x60, 0xaf0c, 0xaf0a) + mlLimite(y, 0x70, 0xaf14, 0xaf12) + mlLimite(y, 0xa0, 0xaf1c, 0xaf1a) + 10
  if (y >> 8 !== w >> 8) t += y < w ? 3 : 5; else t += y < w ? 17 : y > w ? 18 : 19
  B = y >> 8 !== w >> 8 ? w >> 8 : w & 255
  if (y < w) { M[0xaf22] = 255; M[0xaf00] = M[0xaf14]; M[0xaf01] = M[0xaf15] & 0xf8; t += 24 }
  else if (y > w) { M[0xaf22] = 1; M[0xaf00] = M[0xaf12]; M[0xaf01] = M[0xaf13] & 0xf8; t += 27 }
  else { M[0xaf22] = y; M[0xaf00] = 255; t += 13 }
  t += 5 + mlLimite(x, 0x60, 0xaf10, 0xaf0e) + mlLimite(x, 0xa0, 0xaf18, 0xaf16) + 50
  y = (M[0xffc3] << 8 | M[0xffc2]) + 8; M[0xaf30] = y; M[0xaf31] = y >> 8
  y = (M[0xffc1] << 8 | M[0xffc0]) + 32; M[0xaf32] = y; M[0xaf33] = y >> 8
  D = 0; E = 0xa0; x = (x + 0xa0) & 65535; HN = CY = 0
  A = Z = M[0xaf08] = M[0xaf08] ^ 1
  if (A !== 0) { x = 0xfff0; y = M[x]; Z = M[x] = (y + 1) & 255; HN = y ^ Z; t += 8 } else t += 3
  H = x >> 8; L = x & 255; PC = 0x412e; cyc += t
  stat.work += 300;
}
/** Fila de blocos do mapa que vão para a tela: uma fileira (9c1) ou uma coluna (a8d). */
function mlFila() {
  var row = PC < 0xa80, k = M[0xffae], room = IME === 0 ? NEVER : limit - 190, n = 0
  if (cyc > room) return norm()
  var l = M[0xa203], h = M[0xa204], q = M[0xffb0] << 8 | M[0xffaf], a = M[0xffaa], b = M[0xffab], p = 0, v = 0, r = 0
  if (q < 0xa000 || q > 0xdf00) return norm()
  do {
    p = 0xa600 + rd(h << 8 | l) * 4
    M[q] = a; M[q + 1] = b
    M[q + 2] = M[p]; M[q + 3] = M[p + 1]; M[q + 4] = M[p + 2]; M[q + 5] = M[p + 3]
    q += 6
    if (row) { l = (l + 1) & 255; r = a + 2; a = r & 0xdf } else { h = (h + 1) & 255; r = a + 64; a = r & 255 }
    b = (b + (r >> 8)) & 0x9b
    k = (k - 1) & 255; n++; cyc += row ? 147 : 139
  } while (k !== 0 && cyc <= room)
  M[0xa208] = M[p]; M[0xa209] = M[p + 1]; M[0xa20a] = M[p + 2]; M[0xa20b] = M[p + 3]
  M[0xa203] = l; M[0xa204] = h; M[0xffaf] = q & 255; M[0xffb0] = q >> 8; M[0xffaa] = a; M[0xffab] = b; M[0xffae] = k
  D = (p - 0xa600) >> 8; E = (p - 0xa600) & 255; H = q >> 8; L = q & 255; A = Z = k; HN = (k + 1) ^ k | 512; CY = 0
  if (k === 0) { cyc += 17; M[q] = M[q + 1] = A = 0; q++; H = q >> 8; L = q & 255; back() } else PC = row ? 0x9c1 : 0xa8d
  stat.work += 120 + n * 100;
}
/** Essa fila, durante o retorno do quadro, passa para a tela. */
function mlEnvia() {
  if (IME === 1) return norm()
  var d = (D << 8) | E, l = 0, h = 0, n = 0, r = 0
  for (;;) {
    l = M[++d]; h = M[++d]
    if (h === 0) { cyc += 14; PC = 0xb28; A = Z = CY = 0; HN = 16; break }
    cyc += 57; n++; r = h << 8 | l; l = M[++d]; if (M[r] !== l) wr(r, l)
    r = (r + 1) & 0x9bff; l = M[++d]; if (M[r] !== l) wr(r, l)
    r = (r + 31) & 0x9bff; l = M[++d]; if (M[r] !== l) wr(r, l)
    r = (r + 1) & 0x9bff; l = M[++d]; if (M[r] !== l) wr(r, l)
    h = r >> 8; l = r & 255; B = 0; C = 31
  }
  H = h; L = l; D = d >> 8; E = d & 255
  stat.work += 60 + n * 120;
}
/** Põe o desenho do jogador na lista de quadradinhos. */
function mlPeca() {
  var d = (D << 8) | E, h = (H << 8) | L, y = B, x = C, f1 = M[0xffc7], f2 = M[0xffbb], v = 0, n = 0, room = IME === 0 ? NEVER : limit - 60
  while (cyc <= room) {
    v = M[d]
    if (v === 0x80) { D = d >> 8; E = d & 255; H = h >> 8; L = h & 255; A = 0x80; Z = CY = 0; HN = 512; cyc += 11; back(); return } // fim da figura
    M[h] = v + y; M[h + 1] = M[d + 1] + x; M[h + 2] = M[d + 2]; v = M[d + 3]
    cyc += 53
    if (f1 !== 0) { v |= 16; cyc += 4 }
    if (f2 === 0) { v |= 128; cyc += 5 }
    M[h + 3] = v; h += 4; d += 4; n++; M[0xff8d] = h & 255
  }
  if (n === 0) return norm()
  D = d >> 8; E = d & 255; H = h >> 8; L = A = h & 255; Z = f2; HN = 16; CY = 0
  stat.work += 60 + n * 60;
}

let P0 = 0, P1 = 0 // onde a rotina de peças começa e onde trata cada quadradinho

/** Soma de um trecho, sem contar os bytes das posições puladas (endereços, que mudam de jogo para jogo). */
function sum(at, n, skip) {
  let h = 0
  for (let i = 0; i < n; i++) h = (h * 31 + (skip.indexOf(i) < 0 ? M[at + i] : 0)) >>> 0
  return h
}
/** Liga os atalhos que servem para o jogo aberto. */
function cuts() {
  stat.cuts = 0
  PKAT = []
  pkCheck()
  if (stat.cuts === 0) gmCheck()
  // Peças: rotina comum a vários jogos da mesma época. Procura em todo o trecho fixo do arquivo
  const end = (nbanks > 2 ? 0x4000 : 0x8000) - 219
  P0 = P1 = 0
  for (let a = M.indexOf(0x7c); a >= 0 && a < end; a = M.indexOf(0x7c, a + 1)) {
    if (M[a + 1] !== 0xe0 || M[a + 2] !== 0x96 || sum(a, 219, [53, 54, 217, 218]) !== 4124573053) continue
    if ((M[a + 53] | (M[a + 54] << 8)) !== a + 219 || (M[a + 217] | (M[a + 218] << 8)) !== a + 79) continue
    P0 = a; P1 = a + 79
    CODE[P0] = CODE[P1] = 833
    stat.cuts++
    break
  }
  // Som: só nos jogos em que foi conferido que nada fora da rotina depende dela (soma do título)
  if (nbanks > 2 || SILENT.indexOf(sum(0x134, 15, [])) < 0 || M[0x7ff0] !== 0xc3) return
  let t = M[0x7ff1] | (M[0x7ff2] << 8)
  if (M[t] === 0xf5) t += 4 // guarda os registradores antes de começar
  if (M[t] !== 0xfa || M[t + 1] !== 0x7f || M[t + 2] !== 0xdf || M[t + 3] !== 0xfe) return
  CODE[0x7ff0] = 834
  stat.cuts++
}
const SILENT = [3216111111, 3336885756]
/** Rotina de som chamada uma vez por quadro: atende os pedidos sem tocar nada e volta. */
function semSom() {
  var t = limit - cyc
  M[0xdf7f] = M[0xdfe0] = M[0xdfe8] = M[0xdff0] = M[0xdff8] = 0
  M[0xdf88] = 11 // duração da batida: há jogo que anima personagens no ritmo da música
  cyc += t > 826 ? 826 : t > 0 ? t : 0 // o tempo médio que ela levaria
  PC = M[SP] | (M[SP + 1] << 8); SP = (SP + 2) & 65535
  stat.work += 30;
}

/**
 * Monta na lista de peças da tela objetos feitos de vários quadradinhos.
 * P0: próximo objeto. P1: próximo quadradinho do objeto atual. Só avança enquanto a etapa
 * inteira cabe antes do próximo evento; senão para em um desses dois pontos, com tudo no lugar.
 */
function pecas() {
  var h = (H << 8) | L, d = (D << 8) | E, inside = PC === P1, room = limit - 180
  if (cyc > room) return F[choose(PC)]()
  var tile = -1, i = 0, x = 0, y = 0, at = 0, mark = -1, w = (M[0xff8d] << 8) | M[0xff8e], n = 0, k = 0
  for (;;) {
    if (!inside) {
      if (cyc > room) { PC = P0; break }
      M[0xff96] = h >> 8; M[0xff97] = h & 255
      k = M[h]
      if (k === 0 || k === 0x80) {
        if (k !== 0) { M[0xff95] = k; cyc += 141 } else cyc += 134
        for (i = 0; i < 7; i++) M[0xff86 + i] = M[h + i]
        i = ((M[0xff89] << 1) & 255) | (M[0xff89] >> 7)
        k = P0 + 219 + i
        HN = (((P0 + 219) ^ i ^ k) >> 8) & 16
        k = M[k] | (M[k + 1] << 8)
        h = M[k] | (M[k + 1] << 8)
        M[0xff90] = M[k + 2]; A = M[0xff91] = M[k + 3]
        d = M[h] | (M[h + 1] << 8); h++
        B = 0; Z = 1; CY = 0
        inside = true
      } else { cyc += 17; k = -1 }
    }
    if (inside) {
      var flip = M[0xff8b], by = M[0xff87], bx = M[0xff88], oy = M[0xff90], ox = M[0xff91], attr = M[0xff8c], hide = M[0xff95]
      var ny = oy + by, nx = ox + bx
      ny = (ny & 255) + (ny >> 8); nx = (nx & 255) + (nx >> 8)
      for (;;) {
        if (cyc > room) { PC = P1; break }
        h++; n++
        mark = attr; k = M[h]
        if (k === 0xfe) { d += 2; cyc += 31; A = 0xfe; Z = 0; HN = 512; CY = 0; continue }
        if (k === 0xff) { cyc += 22; k = -1; break }
        cyc += 144
        if (k === 0xfd) { mark = attr ^ 32; k = M[++h]; cyc += 10 }
        tile = k; at = h
        C = M[d]
        if ((flip & 64) === 0) y = (ny + C) & 255
        else { cyc += 9; y = by - oy; k = y >>> 31; y = (y & 255) - C - k; k = y >>> 31; y = ((y & 255) - 8 - k) & 255 }
        C = M[d + 1]; d += 2
        if ((flip & 32) === 0) x = (nx + C) & 255
        else { cyc += 9; x = bx - ox; k = x >>> 31; x = (x & 255) - C - k; k = x >>> 31; x = ((x & 255) - 8 - k) & 255 }
        if (hide !== 0) cyc++
        B = flip | mark; Z = M[0xff8a] | B; HN = 0; CY = 0
        if (hide !== 0) k = 255; else k = y
        if (w > 0xbfff && w < 0xdffc) { M[w] = k; M[w + 1] = x; M[w + 2] = tile; M[w + 3] = Z }
        else { wr(w, k); wr(w + 1, x); wr(w + 2, tile); wr(w + 3, Z) }
        w += 4; A = w & 255; n += 3; k = 0
      }
      if (mark >= 0) M[0xff94] = mark
      if (k !== -1) break // parou no meio do objeto
      M[0xff95] = 0
    }
    // fim do objeto: passa ao próximo, 16 bytes adiante, ou volta se era o último
    inside = false
    h = ((M[0xff96] << 8) | M[0xff97]) + 16
    CY = h >> 16; h &= 65535; d = 16
    A = Z = M[0xff8f] = (M[0xff8f] - 1) & 255
    HN = ((A + 1) ^ A) | 512
    n += 3
    if (A === 0) { cyc += 25; PC = M[SP] | (M[SP + 1] << 8); break }
    cyc += 25
  }
  if (tile >= 0) { M[0xff89] = tile; M[0xff92] = x; M[0xff93] = y; M[0xff8d] = w >> 8; M[0xff8e] = w & 255; M[SP - 1] = at >> 8; M[SP - 2] = at & 255 }
  if (PC !== P0 && PC !== P1) SP = (SP + 2) & 65535
  H = h >> 8; L = h & 255; D = d >> 8; E = d & 255
  stat.work += 60 + n * 38;
}

// ───── Pokémon (Red, Blue e Yellow, edições americanas) ─────
// O jogo parece parado, mas a cada quadro remonta a lista de personagens, atualiza a música e confere o
// botão dezenas de vezes. Cada função abaixo faz uma dessas rotinas de uma vez, com o mesmo resultado na
// memória e o mesmo tempo. near(n): perto demais do próximo evento para fazer n ciclos de uma vez; aí o
// jogo segue instrução por instrução. Dentro de uma interrupção (IME 0) nada pode chegar no meio.
let PRE = null // tabela de rotinas do jogo, lida do arquivo da pessoa
const near = (n) => IME === 1 && limit - cyc < n
const back = () => { PC = M[SP] | (M[SP + 1] << 8); SP = (SP + 2) & 65535 }
// Duas famílias: 0 é a Yellow, 1 são a Red e a Blue, que têm as mesmas rotinas. Entre as duas, a memória do jogo
// anda uma posição (W1), os botões mudam de lugar (JIN) e algumas rotinas são outras (RB escolhe).
let AT = 0, RB = 0, W1 = 0, JIN = 0xfff5, JMASK = 0x4f, PKAT = []
/** De cada família: trechos que precisam ser idênticos no arquivo (banco, começo, tamanho), a soma deles (só o banco 0, tudo) e onde entra cada função. */
const PKED = [
  [
    [0, 0x1b9, 30, 0, 0x9bb, 55, 0, 0xc21, 48, 0, 0x1ada, 380, 0, 0x1c75, 24, 0, 0x1de5, 138, 0, 0x1ef5, 122, 0, 0x27c2, 17, 0, 0x2fb7, 6, 0, 0x381e, 112, 0, 0x38c8, 64, 0, 0x3ac6, 40, 0, 0x3bf1, 56, 0, 0x3e6d, 106, 1, 0x499b, 247, 1, 0x4bb7, 382, 1, 0x4e3e, 57, 1, 0x4fa9, 40, 1, 0x503f, 146, 1, 0x516a, 40, 1, 0x5b13, 22, 2, 0x509d, 216, 3, 0x4000, 107, 3, 0x7022, 127, 8, 0x531e, 10, 0x3d, 0x67dc, 65, 0x3f, 0x4d25, 136, 0x3f, 0x4de2, 27],
    [1775355852, 3839132798], [0x3d, 0x681d],
    [0, 0x1b9, 843, 0, 0xc21, 848, 0, 0x381e, 844, 0, 0x38eb, 846, 0, 0x3bf1, 845, 0, 0x3e6d, 842, 0, 0x3e84, 840, 0, 0x3e90, 841, 0, 0x3eb4, 838, 0, 0x3ed2, 839, 1, 0x499b, 835, 1, 0x4bbc, 836, 1, 0x4c29, 837, 2, 0x509f, 847, 0, 0x1b72, 849, 0, 0x385f, 850, 0, 0x3ac6, 850, 0, 0x1de5, 851, 0, 0x1e09, 852, 0, 0x1e2e, 853, 0, 0x1e51, 854, 0, 0x1ef5, 855, 0, 0x1c8, 856, 1, 0x503f, 857, 0x3f, 0x4de2, 858, 1, 0x4bc6, 859, 1, 0x4bf7, 860, 0x3f, 0x4d25, 861, 0, 0x9bb, 862, 0, 0x3e05, 863, 0x1c, 0x61bf, 864, 0x1e, 0x5f1f, 865, 0x1e, 0x5f57, 865, 0x3e, 0x59b1, 865, 0x3e, 0x5a26, 865],
  ],
  [
    [0, 0x15f, 79, 0, 0xba7, 42, 0, 0xf1d, 48, 0, 0x1d01, 4, 0, 0x1d9e, 71, 0, 0x1e02, 4, 0, 0x1e5e, 4, 0, 0x1ebe, 12, 0, 0x2024, 139, 0, 0x28cb, 17, 0, 0x35d6, 22, 0, 0x3831, 102, 0, 0x38d3, 64, 0, 0x3ad9, 40, 0, 0x3c04, 56, 0, 0x3e5c, 56, 1, 0x4b0f, 222, 1, 0x4c34, 349, 1, 0x4ed1, 58, 1, 0x5057, 40, 1, 0x50dc, 146, 1, 0x5207, 40, 1, 0x5a5f, 22, 2, 0x5103, 205, 3, 0x4000, 60, 3, 0x71a6, 127, 4, 0x7a8f, 17, 6, 0x4dee, 109, 8, 0x5879, 205, 0x13, 0x7e49, 48, 0x1f, 0x5177, 205],
    [4180065148, 491227551], [0x13, 0x7e79],
    [0, 0x19a, 843, 0, 0xf1d, 848, 0, 0x3831, 844, 0, 0x38f6, 846, 0, 0x3c04, 845, 0, 0x3e5c, 842, 0, 0x35d6, 867, 0, 0x35e4, 841, 0, 0x3e6d, 838, 0, 0x3e8d, 839, 1, 0x4b0f, 866, 1, 0x4c39, 836, 1, 0x4ca5, 837, 2, 0x5105, 847, 8, 0x587b, 847, 0x1f, 0x5179, 847, 0, 0x1d9e, 849, 0, 0x3872, 850, 0, 0x3ad9, 850, 0, 0x2024, 868, 0, 0x2042, 869, 0, 0x2061, 870, 0, 0x2094, 871, 1, 0x50dc, 857, 1, 0x4c43, 859, 1, 0x4c70, 860, 0, 0xba7, 862, 0, 0x3def, 863, 0x1c, 0x5feb, 864],
  ],
]
function pkMark(b, to) { for (let i = 0; i < PKAT.length; i += 3) if (PKAT[i] === b) to[PKAT[i + 1] & 0x3fff] = PKAT[i + 2] }
function pkCheck() {
  PRE = null; gT = gGap = 0; gKind = -1
  if (nbanks < 64) return
  let tmp = null
  for (let q = 0; q < PKED.length; q++) {
    const parts = PKED[q][0], sums = PKED[q][1], table = PKED[q][2]
    let h = 0, has = 0, pre = null
    for (let i = 0; i < parts.length; i += 3) {
      const b = parts[i]
      if (b > 0 && has === 0 && h !== sums[0]) break // não é desta família
      if (b !== has) { if (tmp === null) tmp = new Uint8Array(0x4000); fetchBank(b, tmp); has = b; if (b === table[0]) pre = tmp.slice(table[1] & 0x3fff, (table[1] & 0x3fff) + 330) }
      const u = b === 0 ? M : tmp, at = b === 0 ? parts[i + 1] : parts[i + 1] & 0x3fff
      for (let k = 0; k < parts[i + 2]; k++) h = (h * 31 + u[at + k]) >>> 0
    }
    if (h !== sums[1] || pre === null) continue
    RB = W1 = q; JIN = q ? 0xfff8 : 0xfff5; JMASK = q ? 0xff : 0x4f; PRE = pre; PKAT = PKED[q][3]
    pkMark(0, CODE); pkMark(1, code)
    // Cores: o que envia as paletas (AT) e a tabela delas ficam no banco 0x1c
    AT = q ? 0x6156 : 0x6328
    fetchBank(0x1c, tmp)
    if (M[q ? 0x3def : 0x3e05] === 0xfa && tmp[AT & 0x3fff] === (q ? 0xfa : 0xf0) && tmp[(AT & 0x3fff) + 3 - (q ? 0 : 1)] === 0xa7) tint.table = tmp.slice(q ? 0x2660 : 0x2af9, (q ? 0x2660 : 0x2af9) + 512)
    if (q === 0 && tint.table !== null) { fetchBank(0x2f, tmp); tint.maps = tmp.slice(0x1000, 0x3500); tint.fixed = 1 }
    pkKeep.fill(0); pkWas.fill(0)
    stat.cuts += PKAT.length / 3
    return
  }
}
const flags = () => (Z === 0 ? 128 : 0) | ((HN & 16) << 1) | ((HN & 512) >> 3) | (CY << 4)
const put = (h, l) => { SP -= 2; M[SP + 1] = h; M[SP] = l }

/** Lista de peças dos personagens na tela. */
function pkPecas() {
  if (M[0xcfca] !== 1 || IME === 1) return F[choose(PC)]()
  var n = 0, o = 0, t = 12, s = 0, im = 0, x = M[0xff91], y = M[0xff92], p = 0, k = 0, c = 0, e = 0, v = 0, q = M[0xd5cc], back7 = M[0xff94], parts = 0
  for (; o < 256; o += 16) {
    s = 0xc100 | o
    if (M[s] === 0) { t += 24; continue }
    im = M[s + 2]; y = M[s + 4]; x = M[s + 6]
    M[s + 10] = (y + 4) & 0xf0; M[s + 11] = x & 0xf0
    if (im === 255) { t += 83; q = 255; continue }
    t += im > 159 ? 120 : 118
    k = 0x4000 + (im > 159 ? 0 : (im & 15) << 1)
    p = M[k] | (M[k + 1] << 8)
    back7 = M[(0xc200 | o) + 7] & 128
    c = M[p]; v = (n + c) & 255
    q = im
    if (v > 160) { t += 5; break }
    t += v === 160 ? 3 : 4
    q = im >> 4
    if (q === 11) { q = 0x7c; t += 47 } else { q = (q * 12) & 255; t += 48 }
    e = 0xc300 | n; p++; parts += c
    do {
      M[e] = (y + 16 + M[p]) & 255; M[e + 1] = (x + 8 + M[p + 1]) & 255
      v = (q + M[p + 2]) & 255
      if (v > 127) { v = (v + M[0xfffc]) & 255; t += 4 }
      M[e + 2] = v
      v = M[p + 3]
      if (v & 2) { v |= back7; t += 4 }
      v &= 0xf0
      if (v & 16) { v |= 4; t++ }
      M[e + 3] = v
      t += 63; e += 4; p += 4
    } while (--c > 0)
    n = e & 255; t += 14
  }
  if (o === 256) { t--; o = 240 }
  M[0xff8f] = o; M[0xff90] = n; M[0xff94] = back7; M[0xff92] = y; M[0xff91] = x; M[0xd5cc] = q
  c = 160; t += 8
  if (M[0xd735] & 64) { c = 144; t += 4 } else t += 3
  t += 4
  if (n >= c) t += 5
  else { t += 15; do { M[0xc300 | n] = 160; t += 8; n += 4 } while (n < c); t-- }
  A = c; Z = 0
  cyc += t; back()
  stat.work += 90 + 11 * 16 + parts * 95;
}
/** Passa pelos personagens que não existem e para no próximo que precisa de atualização. */
function pkVez() {
  var h = H << 8, l = A, c = 0, v = 0, room = limit - 30, n = 0
  if (cyc > room) return F[choose(PC)]()
  for (;;) {
    c = (l - 14) & 255; v = M[h | l]; n++
    if (v !== 0) { A = Z = v; HN = 16; CY = 0; L = l; C = c; M[0xffda] = c; cyc += 12; PC += 10; break }
    l = (l + 16) & 255
    if (l === 14) { L = 254; C = 240; M[0xffda] = 240; A = 14; Z = 0; HN = 512; CY = 0; cyc += 24; back(); break }
    cyc += 21
    if (cyc > room) { L = (l - 16) & 255; C = c; M[0xffda] = c; A = l; Z = (l - 14) & 255; HN = l ^ 14 ^ Z | 512; CY = l < 14 ? 1 : 0; break }
  }
  stat.work += 40 + n * 24;
}
/** Longe na vertical: devolve os ciclos da conta. Perto: devolve 0 e o jogo faz a conta inteira. */
function pkVertical(s, h, e) {
  var v = M[h | (e + 1 & 255)], t = 123, b = 0, c = 0, a = 0, g = 7, k = 7
  if (v === 0) t += 12; else if (v === 255) { b = 255; c = 9; t += 19 } else { c = 7; t += 22 }
  a = ((((M[h | (e + 2 & 255)] + 4 + b) & 0xf0) | c)) - M[s + 10]
  if (a < 0) { a = -a; t++ }
  if (M[s + 10] & 15) { g = 9; t++ }
  if (v !== 0) { k = 9; t++ }
  if (a <= g + k) return 0
  M[0xff92] = a - g; M[0xff90] = g
  return t
}
/** Procura o próximo personagem que pode estar encostado no atual. */
function pkPerto() {
  var i = A, me = M[0xffda], h = H << 8, e = 0, v = 0, t = 0, room = limit - 50, n = 0
  if (cyc > room) return F[choose(PC)]()
  for (;;) {
    e = ((i << 4) | (i >> 4)) & 255; t = 24; n++
    if (e !== me) {
      D = H; t = 31
      if (M[h | e] !== 0) {
        e = (e + 2) & 255; v = M[h | e]
        if (v !== 255) {
          t = cyc > limit - 170 ? 0 : pkVertical(h | me, h, e)
          if (t === 0) { E = e; A = Z = v + 1; HN = v ^ A; CY = 0; M[0xff8f] = i; cyc += 28; PC += 24; break }
          e = (e + 2) & 255; L = me + 10
        } else t = 39
      }
    }
    cyc += t; i = (i + 1) & 255 // na Red e na Blue o fim de quadro pode estragar o contador, e o jogo dá a volta inteira
    if (i === 16) { cyc += 3; E = e; M[0xff8f] = 15; A = 16; Z = 0; HN = 512; CY = 0; back(); break }
    if (cyc > room) { E = e; M[0xff8f] = i - 1; A = i; Z = i - 16 & 255; HN = i ^ 16 ^ Z | 512; CY = i < 16 ? 1 : 0; break }
  }
  stat.work += 44 + n * 26;
}
/** Chama uma rotina pelo número, que pode morar em outro banco. */
function pkNumero() {
  if (near(130) || PRE === null) return F[choose(PC)]()
  var id = A, b = M[0xffb8], y = (((id << 1) & 255) + id), at = y, r = 0, top = RB ? 0x7e79 : 0x681d
  M[0xcc4e] = id; M[0xcf12] = b
  put(b, flags())
  M[0xcc4f] = H; M[0xcc50] = L; M[0xcc51] = D; M[0xcc52] = E; M[0xcc53] = B; M[0xcc54] = C
  Z = y & 255; r = top + at; HN = ((top ^ at ^ r) >> 8) & 16; CY = 0
  A = M[0xd0b6 + W1] = M[0xffb8] = PRE[at]
  L = PRE[at + 1]; H = PRE[at + 2]
  D = 0x3e; E = RB ? 0x8d : 0xd2; put(D, E)
  wrMbc(0x2000, A)
  PC = (H << 8) | L; cyc += RB ? 114 : 124
  stat.work += 130;
}
/** Volta dela, com o banco de antes. */
function pkVolta() {
  if (near(30)) return F[choose(PC)]()
  var f = M[SP]
  A = M[SP + 1]; Z = f & 128 ? 0 : 1; HN = ((f & 32) >> 1) | ((f & 64) << 3); CY = (f >> 4) & 1
  SP = (SP + 2) & 65535
  M[0xffb8] = A; wrMbc(0x2000, A); cyc += RB ? 14 : 24; back()
  stat.work += 60;
}
/** Chama uma rotina de outro banco e volta. */
function pkLonge() {
  if (near(30)) return F[choose(PC)]()
  put(M[0xffb8], flags())
  A = M[0xffb8] = B; wrMbc(0x2000, B)
  put(0x3e, 0x90)
  PC = (H << 8) | L; cyc += 22
  stat.work += 60;
}
function pkDeLonge() {
  if (near(30)) return F[choose(PC)]()
  C = M[SP]; A = B = M[SP + 1]; SP = (SP + 2) & 65535
  M[0xffb8] = A; wrMbc(0x2000, A); cyc += 15; back()
  stat.work += 44;
}
/** Sorteio: mistura o relógio interno do aparelho em dois números. */
function pkSorte() {
  if (near(110)) return F[choose(PC)]()
  var r = M[0xffd3] + (((cyc + RB + 47 - divBase) >> 6) & 255) + CY, a = M[0xffd4], v = ((cyc + RB + 58 - divBase) >> 6) & 255
  A = M[0xffd3] = r & 255; r = a - v - (r >> 8)
  M[0xffd4] = Z = r & 255; HN = a ^ v ^ r | 512; CY = r >>> 31
  wrMbc(0x2000, M[0xffb8]); cyc += RB + 102; back()
  stat.work += 70;
}
/** Lê os botões: o que está apertado, o que acabou de apertar e de soltar. Devolve os ciclos. */
function pkLer() {
  var b = M[JIN], a = M[0xffb1], d = b ^ a, m = M[0xcd6b], t = RB ? 88 : 104
  D = d; E = a
  M[0xffb2] = d & a; d &= b; M[0xffb1] = b
  if (m !== 0) { B = m ^ 255; M[0xffb4] = b & B; M[0xffb3] = d & B; t += 17 } else { B = b; M[0xffb4] = b; M[0xffb3] = d }
  return t
}
const pkPode = () => (M[JIN] & JMASK) !== 15 && (M[0xd72f + W1] & 32) === 0
function pkBotoes() {
  if (near(125) || !pkPode()) return F[choose(PC)]()
  cyc += pkLer(); A = M[0xffb8]; wrMbc(0x2000, A); back()
  stat.work += 110;
}
/** Botões nos menus, com repetição. */
function pkMenu() {
  if (near(170) || !pkPode()) return F[choose(PC)]()
  var t = pkLer() + 13, v = M[0xffb3], n = v, d = 0
  wrMbc(0x2000, M[0xffb8])
  if (M[0xffb7] !== 0) { v = M[0xffb4]; t += 5 } else t += 3
  M[0xffb5] = v; t += 7; HN = 16; CY = 0
  if (n !== 0) { A = M[0xffd5] = 30; Z = n; t += 11 }
  else {
    d = M[0xffd5]; t += 7
    if (d !== 0) { A = Z = HN = M[0xffb5] = 0; t += 10 }
    else {
      Z = M[0xffb4] & 3; t += 8
      if (Z === 0) t += 3
      else {
        Z = M[0xffb6]; t += 6
        if (Z !== 0) t += 3; else { M[0xffb5] = HN = 0; t += 6 }
      }
      A = M[0xffd5] = 5; t += 9
    }
  }
  cyc += t; back()
  stat.work += 190;
}
/** Seta que pisca à espera do botão. */
function pkSeta() {
  var a = (H << 8) | L, b = M[a], n = M[0xff8b]
  if (near(50) || a < 0xc000 || a > 0xdfff || n === 1) return F[choose(PC)]()
  CY = 0
  if (b === 0xee) { A = Z = M[0xff8b] = (n - 1) & 255; HN = n ^ A | 512; cyc += 20 }
  else if (n === 0) { A = Z = 0; HN = 16; cyc += 18 }
  else { A = Z = M[0xff8b] = n - 1; HN = n ^ A | 512; cyc += 24 }
  B = b; back()
  stat.work += 70;
}
/** Pausa entre uma letra e outra: gira conferindo os botões até o próximo quadro. */
function pkLetra() {
  if (limit - cyc < 150 || !pkPode()) return F[choose(PC)]()
  var x = pkLer() + 6, b = M[0xffb4], d = M[0xffd5], k = 0
  wrMbc(0x2000, M[0xffb8]); HN = 16
  if (b & 1) { A = b; Z = 1; cyc += x + 10; PC += 15 }
  else if (b & 2) { A = b; Z = 2; cyc += x + 12; PC += 15 }
  else {
    A = Z = d; CY = 0; x += 20
    if (d === 0) { cyc += x - 1; PC += 25 }
    else {
      cyc += x
      k = ((limit - cyc) / x) | 0
      if (k > 0) { M[0xffb2] = M[0xffb3] = D = 0; E = M[0xffb1]; cyc += k * x }
    }
  }
  stat.work += 170;
}
/** Música, a cada quadro: os canais que só estão no meio de uma nota são resolvidos aqui. */
function pkMusica() {
  if (IME === 1) return F[choose(PC)]()
  var c = C, t = 0, u = 0, v = 0, f = 0, q = 0, n = 0
  for (;;) {
    t += 10; n++
    if (M[0xc026 + c] === 0) t += 3
    else {
      if (c > 3) t += 8
      else if (M[0xc002] !== 0) { t -= 10; C = c; cyc += t; if (n === 1) return F[choose(PC)](); break }
      else t += 15
      v = M[0xc0b6 + c]; f = M[0xc02e + c]; u = 26
      for (;;) { // resolve o canal ou sai com u = 0
        if (v === 1) { u = 0; break }
        if (c > 3) u += 3; else if (M[0xc02a + c] !== 0) { u += 16; break } else u += 13
        if (f & 64) { u = 0; break }
        u += 21
        if (M[0xc036 + c] & 1) u += 3; else if (f & 4) { u += 17; break } else u += 12
        if (f & 16) { u = 0; break }
        u += 19; q = M[0xc04e + c]
        if (q !== 0) { M[0xc04e + c] = q - 1; u += 9; break }
        u += 11
        if (M[0xc056 + c] === 0) { u += 6; break }
        q = M[0xc05e + c]
        if ((q & 15) === 0) { u = 0; break }
        M[0xc05e + c] = q - 1; u += 23; break
      }
      if (u === 0) { // nota nova ou efeito: o jogo resolve este canal
        C = c; B = 0; A = c; q = 0xc026 + c; H = q >> 8; L = q & 255; q = PC + 44; put(q >> 8, q & 255); PC += 51; cyc += t + 6; break
      }
      M[0xc0b6 + c] = (v - 1) & 255; t += u
    }
    t += 7; c++
    if (c === 8) { cyc += t + 3; C = 8; B = 0; A = 7; Z = 0; HN = 512; CY = 0; back(); break }
  }
  stat.work += 50 + n * 60;
}
/** Desenha um bloco de 4 por 4 do mapa. */
function pkBloco() {
  var d = (H << 8) | L, s = ((M[0xd52b + W1] | (M[0xd52c + W1] << 8)) + (C << 4)) & 65535, i = 0
  if (near(200) || d < 0xc000 || d > 0xdf00) return F[choose(PC)]()
  for (; i < 4; i++) { M[d] = M[s]; M[d + 1] = M[s + 1]; M[d + 2] = M[s + 2]; M[d + 3] = M[s + 3]; d += 24; s += 4 }
  A = M[s - 1]; B = C >> 4; C = Z = CY = 0; HN = 513
  H = d >> 8; L = d & 255; D = (s >> 8) & 255; E = s & 255; cyc += 197; back()
  stat.work += 210;
}
const M2 = new Uint16Array(M.buffer, 0, 32768), M4 = new Int32Array(M.buffer, 0, 16384) // a mesma memória, de 2 em 2 e de 4 em 4
/** Copia linhas da tela para o vídeo. Quase sempre já está igual: só regrava o que mudou. */
function pkLinhas() {
  var s = SP, d = (H << 8) | L, n = B, i = 0, a = 0, b = 0, same = false, w = 0
  if (IME === 1 || d < 0x8000 || d > 0x9f00 || n === 0 || n > 18) return F[choose(PC)]()
  cyc += n * 100 + 13
  for (; n > 0; n--) {
    same = false
    if (((s | d) & 3) === 0) { a = s >> 2; b = d >> 2; same = M4[a] === M4[b] && M4[a + 1] === M4[b + 1] && M4[a + 2] === M4[b + 2] && M4[a + 3] === M4[b + 3] && M4[a + 4] === M4[b + 4]; w += 60 }
    else if (((s | d) & 1) === 0) { a = s >> 1; b = d >> 1; i = 0; while (i < 10 && M2[a + i] === M2[b + i]) i++; same = i === 10; w += 120 }
    if (!same) { for (i = 0; i < 20; i++) if (M[d + i] !== M[s + i]) wr(d + i, M[s + i]); w += 330 }
    s += 20; d += 32
  }
  D = M[s - 1]; E = M[s - 2]; B = 0; L = M[0xffbf]; H = M[0xffc0]; if (RB) { A = L; L = H; H = A; A = L } else A = H; SP = (H << 8) | L; Z = 0; HN = 513; CY = (d & 255) === 0 ? 1 : 0
  back()
  stat.work += 60 + w;
}
let gAt = 0, gCyc = 0, gGap = 0, gKind = -1, gT = 0, gBC = 0, gDE = 0, gHL = 0
/** Espera por um botão, em texto ou menu. O jogo gira contando voltas para piscar a seta: pula as voltas iguais. */
function pkEspera() {
  var b = M[PC < 0x3a00 ? 0xc4f2 : 0xc48e] === 0xee ? 1 : 0, v = M[0xff8b], n = 0, gap = cyc - gCyc
  var kind = M[0xcd6b] | (M[0xffb7] << 8) | (b << 16) | (M[0xd12a + W1] << 17), bc = (B << 8) | C, de = (D << 8) | E, hl = (H << 8) | L
  if (IME === 1 && M[0xd09a + W1] === 0 && M[JIN] === M[0xffb1] && (M[0xffb2] | M[0xffb3]) === 0 && M[0xffd5] !== 0 && pkPode() && gAt === PC && kind === gKind && bc === gBC && de === gDE && hl === gHL && gap > 0) {
    if (gT === 0) { if (gap === gGap && gap < 4000) gT = gap; gGap = gap } // duas voltas do mesmo tamanho: nada chegou no meio
    if (gT > 0) {
      n = ((limit - cyc) / gT) | 0
      if (b === 1 || v !== 0) { b = (v - 1) & 255; if (n > b) n = b; if (n > 0) M[0xff8b] = (v - n) & 255 }
      if (n > 0) cyc += n * gT
    }
  } else { gT = 0; gGap = 0 }
  gAt = PC; gCyc = cyc; gKind = kind; gBC = bc; gDE = de; gHL = hl
  stat.work += 150;
  F[choose(PC)]()
}
/** Fim de quadro, em quatro partes: entre uma e outra o jogo chama rotinas próprias. */
function pkFimA() {
  var p = cyc - fs, f = flags()
  if (IME === 1 || lcdOn === 0 || p < VB || p > FR - 100) return F[choose(PC)]()
  put(A, f); put(B, C); put(D, E); put(H, L); put(M[0xff4f], f)
  M[0xff4f] = 0; M[0xd121] = M[0xffb8]
  wrIo(0xff43, M[0xffae]); wrIo(0xff42, M[0xffaf])
  A = Z = M[0xd09f]; HN = 16; CY = 0
  if (A !== 0) cyc += 54
  else { A = M[0xffb0]; wrIo(0xff4a, A); cyc += 59 }
  PC = 0x1e06
  stat.work += 150;
}
function pkFimB() {
  var p = cyc - fs, w = M[0xffd7], t = 260
  if (IME === 1 || lcdOn === 0 || p < VB || p > FR - 100 || (M[0xffc1] | M[0xffd0] | M[0xffc6] | M[0xffcb]) !== 0 || M[0xff81] !== 0xc3 || M[0xff85] !== 40 || M[0xff89] !== 0xc9) return F[choose(PC)]()
  if (w !== 0) { p = M[0xffd8] + 1; if (p > 0x13) return F[choose(PC)](); M[0xffd8] = p; t += 18 }
  wrIo(0xff46, 0xc3)
  A = M[0xffb8] = 1; wrMbc(0x2000, 1); Z = 0; HN = 512; CY = w !== 0 ? 1 : 0; cyc += t; PC = 0x1e22
  stat.work += 110;
}
function pkFimC() {
  var a = M[0xffd5], t = 97
  if (IME === 1 || M[0xcfc6] !== 0 || M[0xd082] > 127) return F[choose(PC)]()
  if (M[0xffd6] !== 0) { M[0xffd6] = 0; t += 3 }
  if (a !== 0) { M[0xffd5] = a - 1; t += 3 }
  if ((M[0xd72b] & 2) === 0) { M[0xff24] = 0x77; t += 6 }
  A = M[0xffb8] = 2; wrMbc(0x2000, 2); cyc += t; PC = 0x1e4e
  stat.work += 90;
}
function pkFimD() {
  var s = SP, f = 0
  if (IME === 1 || M[0xd499] & 1) return F[choose(PC)]()
  M[0xffb8] = M[0xd121]; wrMbc(0x2000, M[0xd121]); M[0xff4f] = M[s + 1]
  L = M[s + 2]; H = M[s + 3]; E = M[s + 4]; D = M[s + 5]; C = M[s + 6]; B = M[s + 7]; f = M[s + 8]; A = M[s + 9]
  Z = f & 128 ? 0 : 1; HN = ((f & 32) >> 1) | ((f & 64) << 3); CY = (f >> 4) & 1
  PC = M[s + 10] | (M[s + 11] << 8); SP = (s + 12) & 65535; IME = 1; limit = 0; cyc += 50
  stat.work += 150;
}
/** Relógio da partida e do botão. */
function pkRelogio() {
  var a = M[0xd139], t = a === 0 ? 47 : 44, n = M[0xda44] + 1
  a = a === 0 ? 255 : a - 1
  if (IME === 1 || a === 0 || M[0xd479] & 1 || n === 60) return F[choose(PC)]()
  M[0xd139] = a; H = 0xd4; L = 0x79; CY = 0
  if ((M[0xd731] & 1) === 0) { A = M[0xd731]; Z = 0; HN = 16 }
  else {
    t += 7; A = Z = M[0xda41]; HN = 16
    if (A === 0) { M[0xda44] = A = n; t += 13; Z = n - 60; HN = 512; CY = n < 60 ? 1 : 0 }
  }
  cyc += t; back()
  stat.work += 80;
}
/** Lê os botões do aparelho. */
function pkTeclas() {
  if (near(120) || M[0xfff8] !== 0) return F[choose(PC)]()
  B = (keys & 15) << 4; M[0xfff5] = B | (keys >> 4); M[0xff00] = 0xff
  A = M[0xffb8]; wrMbc(0x2000, A); cyc += 112; back()
  stat.work += 70;
}
/** O personagem aparece na tela? Não, se está escondido, longe ou atrás de um texto. */
function pkVer() {
  var o = M[0xffda], b = ((o >> 4) | (o << 4)) & 255, p = 0xd5cd + W1, a = 0, c = 0, e = 0, t = RB ? 145 : 165, s = 0xc100 | o, q = 0xc200 | o, show = false, w = 0
  M[0xcc4e] = 0x12; M[0xcf12] = M[0xffb8]; M[0xcc4f] = H; M[0xcc50] = L; M[0xcc51] = D; M[0xcc52] = E; M[0xcc53] = B; M[0xcc54] = C; M[0xd0b6 + W1] = PRE[54]
  for (;;) {
    a = M[p++]; w++
    if (a === 255) { t += 8; break }
    c = M[p++]
    if (a !== b) { t += 12; continue }
    e = M[0xd5a5 + W1 + (c >> 3)] & (1 << (c & 7)); t += 92 + ((c & 7) << 3); break
  }
  M[0xffe5] = e; t += 11
  if (e !== 0) t += 4
  else {
    t += 15; c = M[q + 6] < 254 ? 3 : 0
    if (c === 0) { t += 15; c = pkDentro(q) }
    if (c < 0) t -= c
    else {
      p = 0xc3a0 + 5 * (((M[s + 4] + 4) & (RB ? 0xf0 : 0xf8)) >> 1) + (M[s + 6] >> 3) + 20
      t += c + 63; c = pkCoberto(p)
      if (c < 0) t -= c; else { show = true; t += c - 3; c = M[p - 19] }
    }
  }
  if (show) {
    t += 3; D = 96; E = (M[s + 6] >> 3) + 20; C = c; HN = 16; CY = 0; A = Z = M[0xcfc4 + W1]
    if (A !== 0) { t += 13; B = 255; p -= 19; H = p >> 8; L = p & 255 }
    else {
      B = M[s + 2] = (M[s + 8] + M[s + 9] + M[0xff93]) & 255
      t += 70; if (M[0xd534 + W1] === c) { A = Z = 128; t++ }
      M[q + 7] = A; H = 0xc2; L = o + 7
    }
  } else { M[s + 2] = 255; A = o + 2; CY = 1; HN = 0; t += 19 }
  stat.work += 300 + w * 16;
  return t
}
function pkVisivel() {
  if (near(640)) return F[choose(PC)]()
  cyc += pkVer(); back()
  stat.work += 30;
}
/** Compara o nome do treinador, letra por letra. */
function pkNome() {
  if (near(100)) return F[choose(PC)]()
  var d = D, bc = (B << 8) | C, hl = (H << 8) | L, a = A, t = 0, n = 0
  for (;;) {
    d = (d - 1) & 255; n++
    if (d === 0) { t += 4; PC += 25; Z = 0; HN = 513; break }
    a = M[bc]; bc++; n = a - M[hl]; hl++
    if (n !== 0 || t > 80) { t += n === 0 ? 14 : 13; Z = n & 255; CY = n < 0 ? 1 : 0; HN = 512; if (n !== 0) PC += 9; break }
    t += 14
  }
  A = a; D = d; B = bc >> 8; C = bc & 255; H = hl >> 8; L = hl & 255; cyc += t
  stat.work += 130;
}
/** Dentro da janela que o jogador vê? Devolve os ciclos; negativo se está fora. */
function pkDentro(q) {
  var y = M[0xd360 + W1], x = M[q + 4], t = 0
  if (y === x) t = 3
  else { if (y > x) return -5; if (((y + 8) & 255) < x) return -10; t = 9 }
  t += 8; y = M[0xd361 + W1]; x = M[q + 5]
  if (y === x) return t + 3
  if (y > x) return -t - 5
  return ((y + 9) & 255) < x ? -t - 10 : t + 9
}
/** Algum texto por cima? Olha 4 pedaços da tela a partir de p. a: ciclos extras. Negativo se cobre. */
function pkCoberto(p) {
  if (M[p] > 95) return -3
  if (M[p + 1] > 95) return -8
  if (M[p - 20] > 95) return -18
  return M[p - 19] > 95 ? -22 : 23
}
/** Um personagem da lista: o caso comum é estar fora da tela, ou parado esperando a vez. */
function pkGente() {
  var o = C, s = 0xc100 | o, a = 0, t = 0, x = 0, b = B, d = D, e = E, h = H, l = L
  if (near(860) || (RB ? A === 1 : o === 0 || o === 240) || M[0xcf17] === o || M[s + 1] === 0) return F[choose(PC)]()
  a = A - 1; M[0xff93] = ((a << 4) & 0xf0) | ((a & 0xf0) >> 4)
  x = 0xe3 + W1 + ((((o >> 4) - 1) << 1) & 255)
  M[0xcf14] = M[0xd400 | (x & 255)]
  B = M[0xcf17]; H = 0xc1; L = o + 1
  t = 91 - RB * 8 + pkVer()
  if (CY === 1) t += 14
  else {
    x = 0xc200 | o
    if (M[s + 1] === 2 && (M[0xcfc3 + W1] & 1) === 0 && M[x + 6] > 253 && M[x + 8] !== 1) {
      M[x + 8] = (M[x + 8] - 1) & 255; M[s + 8] = 0; A = M[s + 2] = (M[s + 9] + M[0xff93]) & 255; t += 112
    } else { // andando ou virando: o jogo continua daqui
      a = SP - 8; M[a + 7] = h; M[a + 6] = l; M[a + 5] = d; M[a + 4] = e; M[a + 3] = b; M[a + 2] = o; M[a + 1] = PC >> 8; M[a] = PC + 6
      SP = a; cyc += t; PC = RB ? 0x4eee : 0x4e5b
      return
    }
  }
  B = b; C = o; D = d; E = e; H = h; L = l; cyc += t; PC += 9
  stat.work += 180;
}
const pkSinal = (v) => (v === 0 ? 12 : v === 255 ? 19 : 22)
/** Posição do personagem em blocos, antes de procurar quem encosta nele. */
function pkCerca() {
  var o = M[0xffda], s = 0xc100 | o, v = M[s + 3], w = M[s + 5], y = 0, x = 0
  if (near(140) || M[s] === 0) return F[choose(PC)]()
  y = ((M[s + 4] + 4 + (v === 255 ? 255 : 0)) & 0xf0) | (v === 0 ? 0 : v === 255 ? 9 : 7)
  x = ((M[s + 6] + (w === 255 ? 255 : 0)) & 0xf0) | (w === 0 ? 0 : w === 255 ? 9 : 7)
  M[0xff90] = M[s + 10] = y; M[0xff91] = M[s + 11] = x; M[s + 12] = M[s + 13] = 0
  H = 0xc1; L = o + 10; A = Z = HN = CY = 0; PC = RB ? 0x4ca5 : 0x4c29
  cyc += 71 + RB * 3 + pkSinal(v) + pkSinal(w)
  stat.work += 120;
  pkPerto()
}
/** O Pikachu aparece na tela? */
function pkPika() {
  if (near(220)) return F[choose(PC)]()
  var o = M[0xffda], s = 0xc100 | o, t = 15, d = pkDentro(0xc200 | o), p = 0
  if (d > 0) {
    p = 0xc3a0 + 5 * (((M[s + 4] + 4) & 0xf0) >> 1) + (((M[s + 6] + 2) & 255) >> 3) + 20
    t += d + 66; d = pkCoberto(p)
  }
  if (d > 0) {
    H = 0xc2; L = o + 7; D = 96; E = M[p]; t += d + 25
    if (M[0xd534] === E) { t++; A = 128 } else A = 0
    M[0xc200 | o + 7] = A; Z = A; HN = 16; CY = 0
  } else { t += 19 - d; H = 0xc1; L = o + 2; M[s + 2] = 255; A = o + 2; CY = 1; HN = 0 }
  cyc += t; back()
  stat.work += 200;
}
/** Há alguém no lugar para onde o jogador quer ir? */
function pkEsbarra() {
  if (near(600)) return F[choose(PC)]()
  var h = H << 8, l = L, d = D, e = E, t = 0, n = 0, hit = false
  for (;;) {
    n++
    if (M[h | l] === 0) t += 10
    else if (M[h | l + 2] === 255) t += 16
    else if (M[h | l + 4] !== B) t += 22
    else if (M[h | l + 6] !== C) t += 27
    else { hit = true; t += 28; break }
    l = (l + 16) & 255; e = (e + 1) & 255; d = (d - 1) & 255
    if (d === 0) { t += 16 - RB; break }
    t += 12
  }
  D = d; E = e; cyc += t; HN = CY = 0
  if (hit) { put(H, l); A = C; Z = 0; HN = 512; L = l + 6; PC += 31 - RB } else { L = l; A = Z = 0; if (RB) { A = l; HN = 512; CY = l < 16 ? 1 : 0 } back() }
  stat.work += 60 + n * 26;
}
/** Yellow: o desenho k das áreas, um para cada mapa da tela. */
function pkAreas(k) {
  const u = tint.maps, area = tint.area, at = (u[0x24dc + k * 2] | (u[0x24dd + k * 2] << 8)) - 0x5000, n = ((u[at] & 127) + 1) * 16, b = (at + 3 + (u[at + 1] | (u[at + 2] << 8))) & ~15
  for (let i = 0; i < n && i < 1024; i++) { area[i] = u[at + 16 + i] & 3; area[1024 + i] = u[b + i] & 3 }
}
/** Yellow: pontos em que o jogo pergunta se o aparelho é colorido para marcar as áreas por conta própria. A resposta continua a mesma. */
function pkSabe() {
  if (M[PC] !== 0xf0 || M[PC + 1] !== 0xfe) return F[choose(PC)]()
  if (tint.use === 1) {
    if (bank === 0x3e) for (let y = 6; y < 12; y++) tint.area.fill(PC === 0x59b1 ? 1 : 0, y * 32 + 20, y * 32 + 26) // o Pikachu da abertura
    else pkAreas(PC === 0x5f1f ? 13 : 11)
    tint.n++
  }
  A = M[0xfffe]; PC += 2; cyc += 3
  stat.work += 10;
}
/** Lê um pacote de cores: as 4 paletas da cena (tipo 10) ou a área da tela de cada uma (tipo 4). */
function pkLePacote(p) {
  const kind = M[p] >> 3, area = tint.area, two = tint.fixed
  if (kind === 10) {
    for (let i = 0; i < 4; i++) tint.ids[i] = tint.ids[i + 4] = M[p + 1 + i * 2] & 63
    if (two === 1 && p === 0x6811) tint.ids[1] = M[0x67e2] & 63 // na abertura, o Pikachu tem a paleta dele
  }
  else if (kind === 4) {
    if (two === 1) {
      // a Yellow tem um desenho pronto das áreas de cada cena, um para cada mapa, escolhido pelo endereço do pacote
      let k = M[0x65e2], q = 0x65e3
      while (k > 0 && (M[q] | (M[q + 1] << 8)) !== p) { k--; q += 2 }
      if (k === 0) return
      pkAreas(k)
    }
    if (two === 0 || p >= 0xc000) for (let k = M[p + 1], q = p + 2; k > 0 && k < 19; k--, q += 6) {
      const how = M[q], c = M[q + 1], x0 = M[q + 2] & 31, y0 = M[q + 3] & 31, x1 = M[q + 4] & 31, y1 = M[q + 5] & 31
      const inside = how & 1 ? c & 3 : -1, out = how & 4 ? (c >> 4) & 3 : -1, line = how & 2 ? (c >> 2) & 3 : how === 1 ? inside : how === 4 ? out : -1
      for (let y = 0; y < 18; y++) for (let x = 0; x < 20; x++) {
        const v = x < x0 || x > x1 || y < y0 || y > y1 ? out : x === x0 || x === x1 || y === y0 || y === y1 ? line : inside
        if (v >= 0) { area[y * 32 + x] = v; if (two === 1) area[1024 + y * 32 + x] = v }
      }
    }
    // o que fica fora da tela copia a borda mais próxima, para quando a imagem treme
    if (two === 0) for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) if (y > 17 || x > 19) area[y * 32 + x] = area[(y < 18 ? y : y < 25 ? 17 : 0) * 32 + (x < 20 ? x : x < 26 ? 19 : 0)]
  } else return
  tint.n++
}
// O que a conta das cores guarda de uma vez para a outra: a cena padrão (1 byte) e as barras de vida da equipe (48). Fica fora
// da memória do jogo. pkWas: como a memória estava; se o jogo mexeu ali depois, vale o que ele pôs.
const pkKeep = new Uint8Array(49), pkWas = new Uint8Array(49)
const pkSpot = (i) => (i === 0 ? 0xcf1b : 0xcf2c + i) + W1
/**
 * O jogo sabe as cores de cada cena, mas só faz a conta em aparelho colorido. Aqui ele faz essa conta de verdade, em
 * separado, até a hora de enviar o resultado. Depois tudo volta ao que era: memória, registradores e tempo.
 */
let pkRoom = null // a memória do jogo durante a conta das cores; um lugar só, para não pedir 8 KB a cada cena
function pkCena() {
  if (pkRoom === null) pkRoom = new Uint8Array(0x2100)
  pkRoom.set(M.subarray(0xc000, 0xe000)); pkRoom.set(M.subarray(0xff00, 0x10000), 0x2000)
  const b = bank, r = [A, B, C, D, E, H, L, Z, HN, CY, SP, IME, eiDelay, cyc, limit, PC, V.oam], bars = B === 0xfc
  for (let i = 0; i < 49; i++) { const a = pkSpot(i); if (M[a] === pkWas[i]) M[a] = pkKeep[i]; else pkWas[i] = pkKeep[i] = M[a] }
  A = Z = 1; HN = CY = 0; IME = 0; limit = NEVER; PC += 3
  let n = 0
  while (n < 6000 && SP <= r[10] && !(PC === AT && bank === 0x1c)) { n++; F[PC < 16384 ? CODE[PC] : code[PC - 16384]]() }
  if (n < 6000) {
    if (SP <= r[10]) { const h = (H << 8) | L, d = (D << 8) | E; pkLePacote(h); pkLePacote(d) }
    for (let i = 0; i < (bars ? 49 : 1); i++) pkKeep[i] = M[pkSpot(i)]
  }
  setBank(b); M.set(pkRoom.subarray(0, 0x2000), 0xc000); M.set(pkRoom.subarray(0x2000), 0xff00)
  A = r[0]; B = r[1]; C = r[2]; D = r[3]; E = r[4]; H = r[5]; L = r[6]; Z = r[7]; HN = r[8]; CY = r[9]; SP = r[10]; IME = r[11]; eiDelay = r[12]; cyc = r[13]; limit = r[14]; PC = r[15]; V.oam = r[16]
}
/** O jogo vai trocar as cores da cena. */
function pkCor() {
  if (tint.use === 1) pkCena()
  A = M[0xcf1a + W1]; PC += 3; cyc += 4
  stat.work += 10;
}
/** Ou manda um pacote direto, em poucas telas. */
function pkPacote() {
  if (tint.use === 1) pkLePacote((H << 8) | L)
  A = M[(H << 8) | L]; PC++; cyc += 2
  stat.work += 10;
}
/** Red e Blue: lista de peças dos personagens. */
function rbPecas() {
  if (M[0xcfcb] !== 1 || IME === 1) return F[choose(PC)]()
  var n = 0, o = 0, t = 12, s = 0, im = M[0xd5cd], x = M[0xff91], y = M[0xff92], p = 0, w = 0, e = 0, v = 0, q = 0, back7 = M[0xff94], parts = 0
  for (; o < 256; o += 16) {
    s = 0xc100 | o
    if (M[s] === 0) { t += 27; continue }
    im = M[s + 2]; y = M[s + 4]; x = M[s + 6]
    M[s + 10] = (y + 4) & 0xf0; M[s + 11] = x & 0xf0
    if (im === 255) { t += 86; continue }
    if (im > 159) { t += 147; p = 0x4040 } else { t += 143; p = 0x4000 }
    p += (im & 15) << 2
    w = M[p] | (M[p + 1] << 8); p = M[p + 2] | (M[p + 3] << 8)
    back7 = M[(0xc200 | o) + 7] & 128
    q = im >> 4; if (q === 11) { q = 0x7c; v = 74 } else { q = (q * 12) & 255; v = 78 }
    e = n
    for (;;) {
      parts++; t += v
      M[0xc300 | e] = (y + 16 + M[p]) & 255; M[0xc300 | e + 1] = (x + 8 + M[p + 1]) & 255
      M[0xc300 | e + 2] = (q + M[w]) & 255
      s = M[p + 2]; if (s & 2) { s |= back7; t += 4 }
      M[0xc300 | e + 3] = s
      e = (e + 4) & 255; p += 3; w++
      if (s & 1) { t--; break }
    }
    n = e
  }
  M[0xff8f] = 240; M[0xff90] = n; M[0xff94] = back7; M[0xff92] = y; M[0xff91] = x; M[0xd5cd] = im
  t += 18; A = 160
  if (M[0xd736] & 64) { A = 144; t += 4 } else t += 3
  p = 0xc300 | n
  while ((p & 255) !== A) { M[p] = 160; p += 4; t += 10 }
  H = p >> 8; L = p & 255; D = 0; E = 4; B = 160; Z = 0; HN = 512; CY = 0
  cyc += t + 6; back()
  stat.work += 90 + 11 * 16 + parts * 85;
}
/** Red e Blue: chama uma rotina de outro banco. */
function rbLonge() {
  if (near(30)) return F[choose(PC)]()
  put(M[0xffb8], flags())
  A = M[0xffb8] = B; wrMbc(0x2000, B)
  B = 0x35; C = 0xe4; put(B, C)
  PC = (H << 8) | L; cyc += 23
  stat.work += 60;
}
/** Red e Blue: fim de quadro, nas mesmas quatro partes. */
function rbFimA() {
  var p = cyc - fs
  if (IME === 1 || lcdOn === 0 || p < VB || p > FR - 100) return F[choose(PC)]()
  put(A, flags()); put(B, C); put(D, E); put(H, L)
  M[0xd122] = M[0xffb8]
  wrIo(0xff43, M[0xffae]); wrIo(0xff42, M[0xffaf])
  A = Z = M[0xd0a0]; HN = 16; CY = 0
  if (A !== 0) cyc += 43
  else { A = M[0xffb0]; wrIo(0xff4a, A); cyc += 48 }
  PC = 0x203f
  stat.work += 130;
}
function rbFimB() {
  var p = 0, w = M[0xffd7], t = 260
  if (IME === 1 || (M[0xffc1] | M[0xffd0] | M[0xffc6] | M[0xffcb]) !== 0 || M[0xff81] !== 0xc3 || M[0xff85] !== 40 || M[0xff89] !== 0xc9) return F[choose(PC)]()
  if (w !== 0) { p = M[0xffd8] + 1; if (p > 0x13) return F[choose(PC)](); M[0xffd8] = p; t += 11 }
  wrIo(0xff46, 0xc3)
  A = M[0xffb8] = 1; wrMbc(0x2000, 1); Z = 0; HN = 512; CY = w !== 0 ? 1 : 0; cyc += t; PC = 0x205b
  stat.work += 110;
}
function rbFimC() {
  var a = M[0xffd5], t = 53, b = M[0xc0ef]
  if (IME === 1 || M[0xcfc7] !== 0) return F[choose(PC)]()
  if (M[0xffd6] !== 0) { M[0xffd6] = 0; t += 3 }
  if (a !== 0) { M[0xffd5] = a - 1; t += 3 }
  if ((M[0xd72c] & 2) === 0) { M[0xff24] = 0x77; t += 6 }
  A = M[0xffb8] = b; wrMbc(0x2000, b); PC = 0x2080
  if (b === 8) { t += 5; PC = 0x2089 } else if (b !== 2) { t += 6; PC = 0x2091 }
  Z = b === 2 || b === 8 ? 0 : 1; HN = 512; CY = b < 8 ? 1 : 0
  if (b === 2) CY = 0
  cyc += t
  stat.work += 100;
}
function rbFimD() {
  var s = SP, f = 0, a = M[0xd13a], n = M[0xda45] + 1, on = M[0xd732] & 1, t = 112
  if (a === 0) { a = 255; t = 115 } else a--
  if (IME === 1 || a === 0 || (on !== 0 && M[0xda42] === 0 && n === 60)) return F[choose(PC)]()
  M[0xd13a] = a
  if (on !== 0) { t += 7; if (M[0xda42] === 0) { M[0xda45] = n; t += 13 } }
  if (M[0xfff9] === 0) { M[0xfff8] = ((keys & 15) << 4) | (keys >> 4); M[0xff00] = 0xff; t += 92 } else t += 7
  M[0xffb8] = M[0xd122]; wrMbc(0x2000, M[0xd122])
  L = M[s]; H = M[s + 1]; E = M[s + 2]; D = M[s + 3]; C = M[s + 4]; B = M[s + 5]; f = M[s + 6]; A = M[s + 7]
  Z = f & 128 ? 0 : 1; HN = ((f & 32) >> 1) | ((f & 64) << 3); CY = (f >> 4) & 1
  PC = M[s + 8] | (M[s + 9] << 8); SP = (s + 10) & 65535; IME = 1; limit = 0; cyc += t
  stat.work += 200;
}

// ───── instruções raras ─────
function getR(i) { switch (i) { case 0: return B; case 1: return C; case 2: return D; case 3: return E; case 4: return H; case 5: return L; case 6: return rd((H << 8) | L) } return A }
function setR(i, v) { switch (i) { case 0: B = v; return; case 1: C = v; return; case 2: D = v; return; case 3: E = v; return; case 4: H = v; return; case 5: L = v; return; case 6: wr((H << 8) | L, v); return } A = v }
function slow() {
  var o = M[PC], v, r, s, y, x
  if (o === 0xcb) {
    o = M[PC + 1]; s = o & 7; y = (o >> 3) & 7; x = o >> 6; v = getR(s)
    PC += 2; cyc += s !== 6 ? 2 : x === 1 ? 3 : 4
    if (x === 1) { Z = v & (1 << y); HN = 16; return }
    if (x === 2) return setR(s, v & ~(1 << y))
    if (x === 3) return setR(s, v | (1 << y))
    switch (y) {
      case 0: CY = v >> 7; r = ((v << 1) & 255) | CY; break
      case 1: CY = v & 1; r = (v >> 1) | (CY << 7); break
      case 2: r = ((v << 1) & 255) | CY; CY = v >> 7; break
      case 3: r = (v >> 1) | (CY << 7); CY = v & 1; break
      case 4: CY = v >> 7; r = (v << 1) & 255; break
      case 5: CY = v & 1; r = (v >> 1) | (v & 128); break
      case 6: CY = 0; r = (v >> 4) | ((v & 15) << 4); break
      default: CY = v & 1; r = v >> 1
    }
    Z = r; HN = 0
    return setR(s, r)
  }
  s = o & 7; y = (o >> 3) & 7
  if (o < 0x40) { // inc, dec, ld com valor
    if (s === 6) { setR(y, M[PC + 1]); PC += 2; cyc += y === 6 ? 3 : 2; return }
    v = getR(y); r = (s === 4 ? v + 1 : v - 1) & 255
    HN = v ^ r | (s === 4 ? 0 : 512); Z = r; setR(y, r); PC++; cyc += y === 6 ? 3 : 1
    return
  }
  if (o < 0x80) { setR(y, getR(s)); PC++; cyc += s === 6 || y === 6 ? 2 : 1; return }
  if (o >= 0xc0) { // rst; o resto trava, como no aparelho
    if (s !== 7) { cyc++; return }
    v = PC + 1; if (SP > 49153) { SP -= 2; M[SP + 1] = v >> 8; M[SP] = v & 255 } else pushSlow(v >> 8, v & 255); PC = y * 8; cyc += 4
    return
  }
  v = getR(s); PC++; cyc += s === 6 ? 2 : 1
  switch (y) {
    case 0: r = A + v; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; return
    case 1: r = A + v + CY; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; return
    case 2: r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; A = Z = r & 255; return
    case 3: r = A - v - CY; HN = A ^ v ^ r | 512; CY = r >>> 31; A = Z = r & 255; return
    case 4: A = Z = A & v; HN = 16; CY = 0; return
    case 5: A = Z = A ^ v; HN = CY = 0; return
    case 6: A = Z = A | v; HN = CY = 0; return
    default: r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255
  }
}

function interrupts() {
  const p = M[0xff0f] & M[0xffff] & 31
  if (p === 0) return
  halted = 0
  if (IME === 0) return
  asleep = IME = 0
  let b = 0
  while (((p >> b) & 1) === 0) b++
  M[0xff0f] &= ~(1 << b)
  if (b === 1) replan()
  if (SP > 49153) { SP -= 2; M[SP + 1] = PC >> 8; M[SP] = PC & 255 } else pushSlow(PC >> 8, PC & 255)
  PC = 0x40 + b * 8
  cyc += 5
}

/** Pilha sobre os registradores, os ícones ou o eco da memória: uma instrução por vez, e PUSH grava pelo caminho completo. */
function oddStep() {
  while (odd === 1 && cyc < limit) {
    const o = M[PC]
    if ((o & 0xcf) === 0xc5) {
      PC++; cyc += 3
      if (o === 0xc5) pushSlow(B, C); else if (o === 0xd5) pushSlow(D, E); else if (o === 0xe5) pushSlow(H, L); else pushSlow(A, (Z === 0 ? 128 : 0) | ((HN & 16) << 1) | ((HN & 512) >> 3) | (CY << 4))
      cyc++
    } else F[IDX[o]]()
    if (SP < 65024 || SP > 65409) odd = 0
  }
}

// 0 decode, 1 instruções raras, depois as comuns, as variantes e as sequências
const W = [24,114,28,44,49,46,44,46,37,48,59,76,44,46,44,46,37,48,29,44,49,46,44,46,37,51,55,76,44,46,44,46,37,51,61,44,66,46,44,46,37,92,61,76,61,46,44,46,37,36,61,59,66,36,72,74,54,34,61,72,61,36,44,46,37,36,28,31,31,31,31,31,44,31,31,28,31,31,31,31,44,31,31,31,28,31,31,31,44,31,31,31,31,28,31,31,44,31,31,31,31,31,28,31,44,31,31,31,31,31,31,28,44,31,49,49,49,49,49,49,34,49,31,31,31,31,31,31,44,28,55,55,55,55,55,55,68,55,57,57,57,57,57,57,70,57,57,57,57,57,57,57,70,57,59,59,59,59,59,59,72,59,41,41,41,41,41,41,54,37,41,41,41,41,41,41,54,39,41,41,41,41,41,41,54,37,55,55,55,55,55,55,68,37,57,48,48,42,80,48,61,58,57,50,48,80,73,63,58,57,48,48,80,48,63,58,57,56,48,80,65,58,52,48,44,48,47,58,88,33,55,47,58,48,75,45,34,71,47,58,84,50,56,38,61,58,56,56,56,56,56,56,56,78,56,56,56,56,78,56,54,54,54,54,56,56,56,52,52,52,52,74,52,38,38,50,38,38,50,38,38,50,38,38,38,38,38,38,38,38,38,38,38,38,38,38,38,38,60,60,35,35,35,35,35,60,35,41,41,47,47,42,48,48,48,48,56,56,56,56,50,65,66,66,79,64,30,67,50,87,66,84,56,72,83,79,53,56,52,102,79,59,79,102,48,74,99,66,84,78,64,68,70,64,68,46,54,68,64,46,58,68,91,58,64,87,76,87,87,52,90,62,94,59,60,40,91,91,97,159,129,83,57,78,74,64,67,84,99,87,101,122,44,79,48,88,154,80,100,77,62,40,66,74,131,56,108,67,54,79,75,102,70,77,66,67,94,70,61,98,63,68,73,64,72,72,74,67,121,68,74,50,56,91,74,98,69,65,72,50,62,64,87,78,90,55,30,62,172,44,67,70,98,80,88,78,110,104,98,111,117,82,64,68,90,70,96,105,63,82,87,105,104,104,52,44,52,66,99,69,84,67,79,81,50,77,58,81,62,98,79,79,87,64,85,44,84,110,44,70,92,86,100,86,89,96,84,95,50,60,84,44,92,78,123,135,87,60,93,59,76,48,66,54,51,62,77,79,91,90,95,48,68,72,51,80,92,108,50,61,102,56,76,76,59,57,98,117,80,89,113,111,104,67,47,83,98,68,87,46,78,74,148,30,95,57,79,49,122,65,62,89,56,83,98,50,55,57,124,79,74,82,53,67,58,88,62,103,119,96,65,73,89,49,108,113,115,114,101,65,88,55,73,71,110,82,69,133,88,66,63,68,55,78,50,77,66,57,80,110,95,101,64,121,93,129,108,154,71,64,33,74,70,72,106,134,44,51,72,88,96,48,67,61,76,49,73,66,139,63,121,61,45,72,125,112,77,52,70,78,102,76,157,74,100,50,91,91,134,109,82,64,104,79,69,93,113,75,63,96,95,79,137,116,134,126,117,102,132,63,57,91,116,68,75,114,114,132,70,125,69,94,112,94,40,76,72,102,61,58,122,70,83,51,83,88,55,84,57,125,95,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24]
const F = [
  decode,
  slow,
  () => { PC++; cyc++ },
  () => { C = M[PC + 1]; B = M[PC + 2]; PC += 3; cyc += 3 },
  () => { var a = (B << 8) | C; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); PC++; cyc += 2 },
  () => { if (C === 255) { C = 0; B = (B + 1) & 255 } else C++; PC++; cyc += 2 },
  () => { HN = B ^ (B + 1); B = Z = (B + 1) & 255; PC++; cyc++ },
  () => { HN = B ^ (B - 1) | 512; B = Z = (B - 1) & 255; PC++; cyc++ },
  () => { B = M[PC + 1]; PC += 2; cyc += 2 },
  () => { CY = A >> 7; A = ((A << 1) & 255) | CY; Z = 1; HN = 0; PC++; cyc++ },
  () => { var a = (M[PC + 1] | (M[PC + 2] << 8)); wr(a, SP & 255); wr((a + 1) & 65535, SP >> 8); PC += 3; cyc += 5 },
  () => { var h = (H << 8) | L, v = (B << 8) | C, r = h + v; HN = ((h ^ v ^ r) >> 8) & 16; CY = r >> 16; H = (r >> 8) & 255; L = r & 255; PC++; cyc += 2 },
  () => { var a = (B << 8) | C; A = (a < 57344 ? M[a] : rd(a)); PC++; cyc += 2 },
  () => { if (C === 0) { C = 255; B = (B - 1) & 255 } else C--; PC++; cyc += 2 },
  () => { HN = C ^ (C + 1); C = Z = (C + 1) & 255; PC++; cyc++ },
  () => { HN = C ^ (C - 1) | 512; C = Z = (C - 1) & 255; PC++; cyc++ },
  () => { C = M[PC + 1]; PC += 2; cyc += 2 },
  () => { CY = A & 1; A = (A >> 1) | (CY << 7); Z = 1; HN = 0; PC++; cyc++ },
  () => { PC += 2; cyc++ },
  () => { E = M[PC + 1]; D = M[PC + 2]; PC += 3; cyc += 3 },
  () => { var a = (D << 8) | E; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); PC++; cyc += 2 },
  () => { if (E === 255) { E = 0; D = (D + 1) & 255 } else E++; PC++; cyc += 2 },
  () => { HN = D ^ (D + 1); D = Z = (D + 1) & 255; PC++; cyc++ },
  () => { HN = D ^ (D - 1) | 512; D = Z = (D - 1) & 255; PC++; cyc++ },
  () => { D = M[PC + 1]; PC += 2; cyc += 2 },
  () => { var c = A >> 7; A = ((A << 1) & 255) | CY; CY = c; Z = 1; HN = 0; PC++; cyc++ },
  () => { cyc += 3; var d = (M[PC + 1] << 24) >> 24, s = PC + 2; PC = s + d; if (d < 0) loop(PC, s) },
  () => { var h = (H << 8) | L, v = (D << 8) | E, r = h + v; HN = ((h ^ v ^ r) >> 8) & 16; CY = r >> 16; H = (r >> 8) & 255; L = r & 255; PC++; cyc += 2 },
  () => { var a = (D << 8) | E; A = (a < 57344 ? M[a] : rd(a)); PC++; cyc += 2 },
  () => { if (E === 0) { E = 255; D = (D - 1) & 255 } else E--; PC++; cyc += 2 },
  () => { HN = E ^ (E + 1); E = Z = (E + 1) & 255; PC++; cyc++ },
  () => { HN = E ^ (E - 1) | 512; E = Z = (E - 1) & 255; PC++; cyc++ },
  () => { E = M[PC + 1]; PC += 2; cyc += 2 },
  () => { var c = A & 1; A = (A >> 1) | (CY << 7); CY = c; Z = 1; HN = 0; PC++; cyc++ },
  () => { cyc += 2; if (Z !== 0) { var d = (M[PC + 1] << 24) >> 24, s = PC + 2; PC = s + d; cyc++; if (d < 0) loop(PC, s) } else PC = PC + 2 },
  () => { L = M[PC + 1]; H = M[PC + 2]; PC += 3; cyc += 3 },
  () => { var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; PC++; cyc += 2 },
  () => { if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; PC++; cyc += 2 },
  () => { HN = H ^ (H + 1); H = Z = (H + 1) & 255; PC++; cyc++ },
  () => { HN = H ^ (H - 1) | 512; H = Z = (H - 1) & 255; PC++; cyc++ },
  () => { H = M[PC + 1]; PC += 2; cyc += 2 },
  () => { var a = A
 if ((HN & 512) === 0) { if (CY === 1 || a > 0x99) { a += 0x60; CY = 1 } if (HN & 16 || (A & 15) > 9) a += 6; HN = 0 }
 else { if (CY === 1) a -= 0x60; if (HN & 16) a -= 6; HN = 512 }
 A = Z = a & 255; PC++; cyc++ },
  () => { cyc += 2; if (Z === 0) { var d = (M[PC + 1] << 24) >> 24, s = PC + 2; PC = s + d; cyc++; if (d < 0) loop(PC, s) } else PC = PC + 2 },
  () => { var h = (H << 8) | L, v = (H << 8) | L, r = h + v; HN = ((h ^ v ^ r) >> 8) & 16; CY = r >> 16; H = (r >> 8) & 255; L = r & 255; PC++; cyc += 2 },
  () => { var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; PC++; cyc += 2 },
  () => { if (L === 0) { L = 255; H = (H - 1) & 255 } else L--; PC++; cyc += 2 },
  () => { HN = L ^ (L + 1); L = Z = (L + 1) & 255; PC++; cyc++ },
  () => { HN = L ^ (L - 1) | 512; L = Z = (L - 1) & 255; PC++; cyc++ },
  () => { L = M[PC + 1]; PC += 2; cyc += 2 },
  () => { A = A ^ 255; HN = 528; PC++; cyc++ },
  () => { cyc += 2; if (CY === 0) { var d = (M[PC + 1] << 24) >> 24, s = PC + 2; PC = s + d; cyc++; if (d < 0) loop(PC, s) } else PC = PC + 2 },
  () => { SP = (M[PC + 1] | (M[PC + 2] << 8)); if (SP > 65023 && SP < 65410) { odd = 1; limit = 0 }; PC += 3; cyc += 3 },
  () => { var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (L === 0) { L = 255; H = (H - 1) & 255 } else L--; PC++; cyc += 2 },
  () => { SP = (SP + 1) & 65535; PC++; cyc += 2 },
  () => { var a = (H << 8) | L, o = (a < 57344 ? M[a] : rd(a)), r = (o + 1) & 255; HN = o ^ r; Z = r; if (a > 49151 && a < 57344) M[a] = r; else wr(a, r); PC++; cyc += 3 },
  () => { var a = (H << 8) | L, o = (a < 57344 ? M[a] : rd(a)), r = (o - 1) & 255; HN = o ^ r | 512; Z = r; if (a > 49151 && a < 57344) M[a] = r; else wr(a, r); PC++; cyc += 3 },
  () => { var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = M[PC + 1]; else wr(a, M[PC + 1]); PC += 2; cyc += 3 },
  () => { CY = 1; HN = 0; PC++; cyc++ },
  () => { cyc += 2; if (CY !== 0) { var d = (M[PC + 1] << 24) >> 24, s = PC + 2; PC = s + d; cyc++; if (d < 0) loop(PC, s) } else PC = PC + 2 },
  () => { var h = (H << 8) | L, v = SP, r = h + v; HN = ((h ^ v ^ r) >> 8) & 16; CY = r >> 16; H = (r >> 8) & 255; L = r & 255; PC++; cyc += 2 },
  () => { var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); if (L === 0) { L = 255; H = (H - 1) & 255 } else L--; PC++; cyc += 2 },
  () => { SP = (SP - 1) & 65535; PC++; cyc += 2 },
  () => { HN = A ^ (A + 1); A = Z = (A + 1) & 255; PC++; cyc++ },
  () => { HN = A ^ (A - 1) | 512; A = Z = (A - 1) & 255; PC++; cyc++ },
  () => { A = M[PC + 1]; PC += 2; cyc += 2 },
  () => { CY = CY ^ 1; HN = 0; PC++; cyc++ },
  () => { PC++; cyc++ },
  () => { B = C; PC++; cyc++ },
  () => { B = D; PC++; cyc++ },
  () => { B = E; PC++; cyc++ },
  () => { B = H; PC++; cyc++ },
  () => { B = L; PC++; cyc++ },
  () => { var a = (H << 8) | L; B = (a < 57344 ? M[a] : rd(a)); PC++; cyc += 2 },
  () => { B = A; PC++; cyc++ },
  () => { C = B; PC++; cyc++ },
  () => { PC++; cyc++ },
  () => { C = D; PC++; cyc++ },
  () => { C = E; PC++; cyc++ },
  () => { C = H; PC++; cyc++ },
  () => { C = L; PC++; cyc++ },
  () => { var a = (H << 8) | L; C = (a < 57344 ? M[a] : rd(a)); PC++; cyc += 2 },
  () => { C = A; PC++; cyc++ },
  () => { D = B; PC++; cyc++ },
  () => { D = C; PC++; cyc++ },
  () => { PC++; cyc++ },
  () => { D = E; PC++; cyc++ },
  () => { D = H; PC++; cyc++ },
  () => { D = L; PC++; cyc++ },
  () => { var a = (H << 8) | L; D = (a < 57344 ? M[a] : rd(a)); PC++; cyc += 2 },
  () => { D = A; PC++; cyc++ },
  () => { E = B; PC++; cyc++ },
  () => { E = C; PC++; cyc++ },
  () => { E = D; PC++; cyc++ },
  () => { PC++; cyc++ },
  () => { E = H; PC++; cyc++ },
  () => { E = L; PC++; cyc++ },
  () => { var a = (H << 8) | L; E = (a < 57344 ? M[a] : rd(a)); PC++; cyc += 2 },
  () => { E = A; PC++; cyc++ },
  () => { H = B; PC++; cyc++ },
  () => { H = C; PC++; cyc++ },
  () => { H = D; PC++; cyc++ },
  () => { H = E; PC++; cyc++ },
  () => { PC++; cyc++ },
  () => { H = L; PC++; cyc++ },
  () => { var a = (H << 8) | L; H = (a < 57344 ? M[a] : rd(a)); PC++; cyc += 2 },
  () => { H = A; PC++; cyc++ },
  () => { L = B; PC++; cyc++ },
  () => { L = C; PC++; cyc++ },
  () => { L = D; PC++; cyc++ },
  () => { L = E; PC++; cyc++ },
  () => { L = H; PC++; cyc++ },
  () => { PC++; cyc++ },
  () => { var a = (H << 8) | L; L = (a < 57344 ? M[a] : rd(a)); PC++; cyc += 2 },
  () => { L = A; PC++; cyc++ },
  () => { var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = B; else wr(a, B); PC++; cyc += 2 },
  () => { var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = C; else wr(a, C); PC++; cyc += 2 },
  () => { var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = D; else wr(a, D); PC++; cyc += 2 },
  () => { var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = E; else wr(a, E); PC++; cyc += 2 },
  () => { var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = H; else wr(a, H); PC++; cyc += 2 },
  () => { var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = L; else wr(a, L); PC++; cyc += 2 },
  () => { halted = 1; limit = 0; PC++; cyc++ },
  () => { var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); PC++; cyc += 2 },
  () => { A = B; PC++; cyc++ },
  () => { A = C; PC++; cyc++ },
  () => { A = D; PC++; cyc++ },
  () => { A = E; PC++; cyc++ },
  () => { A = H; PC++; cyc++ },
  () => { A = L; PC++; cyc++ },
  () => { var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); PC++; cyc += 2 },
  () => { PC++; cyc++ },
  () => { var v = B, r = A + v; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; PC++; cyc++ },
  () => { var v = C, r = A + v; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; PC++; cyc++ },
  () => { var v = D, r = A + v; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; PC++; cyc++ },
  () => { var v = E, r = A + v; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; PC++; cyc++ },
  () => { var v = H, r = A + v; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; PC++; cyc++ },
  () => { var v = L, r = A + v; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; PC++; cyc++ },
  () => { var a = (H << 8) | L; var v = (a < 57344 ? M[a] : rd(a)), r = A + v; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; PC++; cyc += 2 },
  () => { var v = A, r = A + v; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; PC++; cyc++ },
  () => { var v = B, r = A + v + CY; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; PC++; cyc++ },
  () => { var v = C, r = A + v + CY; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; PC++; cyc++ },
  () => { var v = D, r = A + v + CY; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; PC++; cyc++ },
  () => { var v = E, r = A + v + CY; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; PC++; cyc++ },
  () => { var v = H, r = A + v + CY; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; PC++; cyc++ },
  () => { var v = L, r = A + v + CY; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; PC++; cyc++ },
  () => { var a = (H << 8) | L; var v = (a < 57344 ? M[a] : rd(a)), r = A + v + CY; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; PC++; cyc += 2 },
  () => { var v = A, r = A + v + CY; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; PC++; cyc++ },
  () => { var v = B, r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; A = Z = r & 255; PC++; cyc++ },
  () => { var v = C, r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; A = Z = r & 255; PC++; cyc++ },
  () => { var v = D, r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; A = Z = r & 255; PC++; cyc++ },
  () => { var v = E, r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; A = Z = r & 255; PC++; cyc++ },
  () => { var v = H, r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; A = Z = r & 255; PC++; cyc++ },
  () => { var v = L, r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; A = Z = r & 255; PC++; cyc++ },
  () => { var a = (H << 8) | L; var v = (a < 57344 ? M[a] : rd(a)), r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; A = Z = r & 255; PC++; cyc += 2 },
  () => { var v = A, r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; A = Z = r & 255; PC++; cyc++ },
  () => { var v = B, r = A - v - CY; HN = A ^ v ^ r | 512; CY = r >>> 31; A = Z = r & 255; PC++; cyc++ },
  () => { var v = C, r = A - v - CY; HN = A ^ v ^ r | 512; CY = r >>> 31; A = Z = r & 255; PC++; cyc++ },
  () => { var v = D, r = A - v - CY; HN = A ^ v ^ r | 512; CY = r >>> 31; A = Z = r & 255; PC++; cyc++ },
  () => { var v = E, r = A - v - CY; HN = A ^ v ^ r | 512; CY = r >>> 31; A = Z = r & 255; PC++; cyc++ },
  () => { var v = H, r = A - v - CY; HN = A ^ v ^ r | 512; CY = r >>> 31; A = Z = r & 255; PC++; cyc++ },
  () => { var v = L, r = A - v - CY; HN = A ^ v ^ r | 512; CY = r >>> 31; A = Z = r & 255; PC++; cyc++ },
  () => { var a = (H << 8) | L; var v = (a < 57344 ? M[a] : rd(a)), r = A - v - CY; HN = A ^ v ^ r | 512; CY = r >>> 31; A = Z = r & 255; PC++; cyc += 2 },
  () => { var v = A, r = A - v - CY; HN = A ^ v ^ r | 512; CY = r >>> 31; A = Z = r & 255; PC++; cyc++ },
  () => { A = Z = A & B; HN = 16; CY = 0; PC++; cyc++ },
  () => { A = Z = A & C; HN = 16; CY = 0; PC++; cyc++ },
  () => { A = Z = A & D; HN = 16; CY = 0; PC++; cyc++ },
  () => { A = Z = A & E; HN = 16; CY = 0; PC++; cyc++ },
  () => { A = Z = A & H; HN = 16; CY = 0; PC++; cyc++ },
  () => { A = Z = A & L; HN = 16; CY = 0; PC++; cyc++ },
  () => { var a = (H << 8) | L; A = Z = A & (a < 57344 ? M[a] : rd(a)); HN = 16; CY = 0; PC++; cyc += 2 },
  () => { Z = A; HN = 16; CY = 0; PC++; cyc++ },
  () => { A = Z = A ^ B; HN = 0; CY = 0; PC++; cyc++ },
  () => { A = Z = A ^ C; HN = 0; CY = 0; PC++; cyc++ },
  () => { A = Z = A ^ D; HN = 0; CY = 0; PC++; cyc++ },
  () => { A = Z = A ^ E; HN = 0; CY = 0; PC++; cyc++ },
  () => { A = Z = A ^ H; HN = 0; CY = 0; PC++; cyc++ },
  () => { A = Z = A ^ L; HN = 0; CY = 0; PC++; cyc++ },
  () => { var a = (H << 8) | L; A = Z = A ^ (a < 57344 ? M[a] : rd(a)); HN = 0; CY = 0; PC++; cyc += 2 },
  () => { A = Z = 0; HN = 0; CY = 0; PC++; cyc++ },
  () => { A = Z = A | B; HN = 0; CY = 0; PC++; cyc++ },
  () => { A = Z = A | C; HN = 0; CY = 0; PC++; cyc++ },
  () => { A = Z = A | D; HN = 0; CY = 0; PC++; cyc++ },
  () => { A = Z = A | E; HN = 0; CY = 0; PC++; cyc++ },
  () => { A = Z = A | H; HN = 0; CY = 0; PC++; cyc++ },
  () => { A = Z = A | L; HN = 0; CY = 0; PC++; cyc++ },
  () => { var a = (H << 8) | L; A = Z = A | (a < 57344 ? M[a] : rd(a)); HN = 0; CY = 0; PC++; cyc += 2 },
  () => { Z = A; HN = 0; CY = 0; PC++; cyc++ },
  () => { var v = B, r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; PC++; cyc++ },
  () => { var v = C, r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; PC++; cyc++ },
  () => { var v = D, r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; PC++; cyc++ },
  () => { var v = E, r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; PC++; cyc++ },
  () => { var v = H, r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; PC++; cyc++ },
  () => { var v = L, r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; PC++; cyc++ },
  () => { var a = (H << 8) | L; var v = (a < 57344 ? M[a] : rd(a)), r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; PC++; cyc += 2 },
  () => { Z = 0; HN = 512; CY = 0; PC++; cyc++ },
  () => { cyc += 2; if (Z !== 0) { var p = M[SP] | (M[SP + 1] << 8); SP = (SP + 2) & 65535; PC = p; cyc += 3 } else PC = PC + 1 },
  () => { C = M[SP]; B = M[SP + 1]; SP = (SP + 2) & 65535; PC++; cyc += 3 },
  () => { cyc += 3; if (Z !== 0) { PC = (M[PC + 1] | (M[PC + 2] << 8)); cyc++ } else PC = PC + 3 },
  () => { cyc += 4; PC = (M[PC + 1] | (M[PC + 2] << 8)) },
  () => { cyc += 3; if (Z !== 0) { var a = (M[PC + 1] | (M[PC + 2] << 8)), s = PC + 3; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = a; cyc += 3 } else PC = PC + 3 },
  () => { if (SP > 49153) { SP -= 2; M[SP + 1] = B; M[SP] = C } else pushSlow(B, C); PC++; cyc += 4 },
  () => { var v = M[PC + 1], r = A + v; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; PC += 2; cyc += 2 },
  () => { cyc += 4; var s = PC + 1; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = 0 },
  () => { cyc += 2; if (Z === 0) { var p = M[SP] | (M[SP + 1] << 8); SP = (SP + 2) & 65535; PC = p; cyc += 3 } else PC = PC + 1 },
  () => { cyc += 4; var p = M[SP] | (M[SP + 1] << 8); SP = (SP + 2) & 65535; PC = p },
  () => { cyc += 3; if (Z === 0) { PC = (M[PC + 1] | (M[PC + 2] << 8)); cyc++ } else PC = PC + 3 },
  () => { cyc += 3; if (Z === 0) { var a = (M[PC + 1] | (M[PC + 2] << 8)), s = PC + 3; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = a; cyc += 3 } else PC = PC + 3 },
  () => { cyc += 6; var a = (M[PC + 1] | (M[PC + 2] << 8)), s = PC + 3; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = a },
  () => { var v = M[PC + 1], r = A + v + CY; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; PC += 2; cyc += 2 },
  () => { cyc += 4; var s = PC + 1; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = 8 },
  () => { cyc += 2; if (CY === 0) { var p = M[SP] | (M[SP + 1] << 8); SP = (SP + 2) & 65535; PC = p; cyc += 3 } else PC = PC + 1 },
  () => { E = M[SP]; D = M[SP + 1]; SP = (SP + 2) & 65535; PC++; cyc += 3 },
  () => { cyc += 3; if (CY === 0) { PC = (M[PC + 1] | (M[PC + 2] << 8)); cyc++ } else PC = PC + 3 },
  () => { cyc += 3; if (CY === 0) { var a = (M[PC + 1] | (M[PC + 2] << 8)), s = PC + 3; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = a; cyc += 3 } else PC = PC + 3 },
  () => { if (SP > 49153) { SP -= 2; M[SP + 1] = D; M[SP] = E } else pushSlow(D, E); PC++; cyc += 4 },
  () => { var v = M[PC + 1], r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; A = Z = r & 255; PC += 2; cyc += 2 },
  () => { cyc += 4; var s = PC + 1; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = 16 },
  () => { cyc += 2; if (CY !== 0) { var p = M[SP] | (M[SP + 1] << 8); SP = (SP + 2) & 65535; PC = p; cyc += 3 } else PC = PC + 1 },
  () => { cyc += 4; var p = M[SP] | (M[SP + 1] << 8); SP = (SP + 2) & 65535; PC = p; IME = 1; limit = 0 },
  () => { cyc += 3; if (CY !== 0) { PC = (M[PC + 1] | (M[PC + 2] << 8)); cyc++ } else PC = PC + 3 },
  () => { cyc += 3; if (CY !== 0) { var a = (M[PC + 1] | (M[PC + 2] << 8)), s = PC + 3; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = a; cyc += 3 } else PC = PC + 3 },
  () => { var v = M[PC + 1], r = A - v - CY; HN = A ^ v ^ r | 512; CY = r >>> 31; A = Z = r & 255; PC += 2; cyc += 2 },
  () => { cyc += 4; var s = PC + 1; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = 24 },
  () => { var a = 65280 | M[PC + 1]; if (a > 65407 && a !== 65535) M[a] = A; else { cyc += 0 + 2; wr(a, A); cyc -= 0 + 2 }; PC += 2; cyc += 3 },
  () => { L = M[SP]; H = M[SP + 1]; SP = (SP + 2) & 65535; PC++; cyc += 3 },
  () => { cyc += 0 + 1; wr(65280 | C, A); cyc -= 0 + 1; PC++; cyc += 2 },
  () => { if (SP > 49153) { SP -= 2; M[SP + 1] = H; M[SP] = L } else pushSlow(H, L); PC++; cyc += 4 },
  () => { A = Z = A & M[PC + 1]; HN = 16; CY = 0; PC += 2; cyc += 2 },
  () => { cyc += 4; var s = PC + 1; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = 32 },
  () => { var v = M[PC + 1], d = (v << 24) >> 24; HN = ((SP & 15) + (v & 15)) & 16; CY = ((SP & 255) + v) >> 8; SP = (SP + d) & 65535; if (SP > 65023 && SP < 65410) { odd = 1; limit = 0 }; Z = 1; PC += 2; cyc += 4 },
  () => { cyc++; PC = (H << 8) | L },
  () => { cyc += 0 + 3; wr((M[PC + 1] | (M[PC + 2] << 8)), A); cyc -= 0 + 3; PC += 3; cyc += 4 },
  () => { A = Z = A ^ M[PC + 1]; HN = 0; CY = 0; PC += 2; cyc += 2 },
  () => { cyc += 4; var s = PC + 1; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = 40 },
  () => { var a = 65280 | M[PC + 1]; if (a > 65407) A = M[a]; else { cyc += 0 + 2; A = rd(a); cyc -= 0 + 2 }; PC += 2; cyc += 3 },
  () => { var f = M[SP]; A = M[SP + 1]; SP = (SP + 2) & 65535; Z = (f & 128) ^ 128; HN = ((f & 32) >> 1) | ((f & 64) << 3); CY = (f >> 4) & 1; PC++; cyc += 3 },
  () => { cyc += 0 + 1; A = rd(65280 | C); cyc -= 0 + 1; PC++; cyc += 2 },
  () => { IME = 0; eiDelay = 0; PC++; cyc++ },
  () => { var f = (Z === 0 ? 128 : 0) | ((HN & 16) << 1) | ((HN & 512) >> 3) | (CY << 4); if (SP > 49153) { SP -= 2; M[SP + 1] = A; M[SP] = f } else pushSlow(A, f); PC++; cyc += 4 },
  () => { A = Z = A | M[PC + 1]; HN = 0; CY = 0; PC += 2; cyc += 2 },
  () => { cyc += 4; var s = PC + 1; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = 48 },
  () => { var v = M[PC + 1], d = (v << 24) >> 24; HN = ((SP & 15) + (v & 15)) & 16; CY = ((SP & 255) + v) >> 8; var r = (SP + d) & 65535; H = r >> 8; L = r & 255; Z = 1; PC += 2; cyc += 3 },
  () => { SP = (H << 8) | L; if (SP > 65023 && SP < 65410) { odd = 1; limit = 0 }; PC++; cyc += 2 },
  () => { cyc += 0 + 3; A = rd((M[PC + 1] | (M[PC + 2] << 8))); cyc -= 0 + 3; PC += 3; cyc += 4 },
  () => { if (IME === 0) { eiDelay = 1; limit = 0 }; PC++; cyc++ },
  () => { var v = M[PC + 1], r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; PC += 2; cyc += 2 },
  () => { cyc += 4; var s = PC + 1; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = 56 },
  () => { var v = B; CY = v & 1; var r = (v >> 1) | (CY << 7); Z = r; HN = 0; B = r; PC += 2; cyc += 2 },
  () => { var v = C; CY = v & 1; var r = (v >> 1) | (CY << 7); Z = r; HN = 0; C = r; PC += 2; cyc += 2 },
  () => { var v = B; var r = ((v << 1) & 255) | CY; CY = v >> 7; Z = r; HN = 0; B = r; PC += 2; cyc += 2 },
  () => { var v = C; var r = ((v << 1) & 255) | CY; CY = v >> 7; Z = r; HN = 0; C = r; PC += 2; cyc += 2 },
  () => { var v = D; var r = ((v << 1) & 255) | CY; CY = v >> 7; Z = r; HN = 0; D = r; PC += 2; cyc += 2 },
  () => { var v = E; var r = ((v << 1) & 255) | CY; CY = v >> 7; Z = r; HN = 0; E = r; PC += 2; cyc += 2 },
  () => { var v = H; var r = ((v << 1) & 255) | CY; CY = v >> 7; Z = r; HN = 0; H = r; PC += 2; cyc += 2 },
  () => { var a = (H << 8) | L; var v = (a < 57344 ? M[a] : rd(a)); var r = ((v << 1) & 255) | CY; CY = v >> 7; Z = r; HN = 0; if (a > 49151 && a < 57344) M[a] = r; else wr(a, r); PC += 2; cyc += 4 },
  () => { var v = A; var r = ((v << 1) & 255) | CY; CY = v >> 7; Z = r; HN = 0; A = r; PC += 2; cyc += 2 },
  () => { var v = E; var r = (v >> 1) | (CY << 7); CY = v & 1; Z = r; HN = 0; E = r; PC += 2; cyc += 2 },
  () => { var v = H; var r = (v >> 1) | (CY << 7); CY = v & 1; Z = r; HN = 0; H = r; PC += 2; cyc += 2 },
  () => { var v = L; var r = (v >> 1) | (CY << 7); CY = v & 1; Z = r; HN = 0; L = r; PC += 2; cyc += 2 },
  () => { var a = (H << 8) | L; var v = (a < 57344 ? M[a] : rd(a)); var r = (v >> 1) | (CY << 7); CY = v & 1; Z = r; HN = 0; if (a > 49151 && a < 57344) M[a] = r; else wr(a, r); PC += 2; cyc += 4 },
  () => { var v = A; var r = (v >> 1) | (CY << 7); CY = v & 1; Z = r; HN = 0; A = r; PC += 2; cyc += 2 },
  () => { var v = C; CY = v >> 7; var r = (v << 1) & 255; Z = r; HN = 0; C = r; PC += 2; cyc += 2 },
  () => { var v = D; CY = v >> 7; var r = (v << 1) & 255; Z = r; HN = 0; D = r; PC += 2; cyc += 2 },
  () => { var v = E; CY = v >> 7; var r = (v << 1) & 255; Z = r; HN = 0; E = r; PC += 2; cyc += 2 },
  () => { var v = A; CY = v >> 7; var r = (v << 1) & 255; Z = r; HN = 0; A = r; PC += 2; cyc += 2 },
  () => { var v = C; CY = v & 1; var r = (v >> 1) | (v & 128); Z = r; HN = 0; C = r; PC += 2; cyc += 2 },
  () => { var v = A; CY = v & 1; var r = (v >> 1) | (v & 128); Z = r; HN = 0; A = r; PC += 2; cyc += 2 },
  () => { var v = A; CY = 0; var r = (v >> 4) | ((v & 15) << 4); Z = r; HN = 0; A = r; PC += 2; cyc += 2 },
  () => { var v = C; CY = v & 1; var r = v >> 1; Z = r; HN = 0; C = r; PC += 2; cyc += 2 },
  () => { var v = D; CY = v & 1; var r = v >> 1; Z = r; HN = 0; D = r; PC += 2; cyc += 2 },
  () => { var v = E; CY = v & 1; var r = v >> 1; Z = r; HN = 0; E = r; PC += 2; cyc += 2 },
  () => { var v = H; CY = v & 1; var r = v >> 1; Z = r; HN = 0; H = r; PC += 2; cyc += 2 },
  () => { var a = (H << 8) | L; var v = (a < 57344 ? M[a] : rd(a)); CY = v & 1; var r = v >> 1; Z = r; HN = 0; if (a > 49151 && a < 57344) M[a] = r; else wr(a, r); PC += 2; cyc += 4 },
  () => { var v = A; CY = v & 1; var r = v >> 1; Z = r; HN = 0; A = r; PC += 2; cyc += 2 },
  () => { Z = B & 1; HN = 16; PC += 2; cyc += 2 },
  () => { Z = L & 1; HN = 16; PC += 2; cyc += 2 },
  () => { var a = (H << 8) | L; Z = (a < 57344 ? M[a] : rd(a)) & 1; HN = 16; PC += 2; cyc += 3 },
  () => { Z = A & 1; HN = 16; PC += 2; cyc += 2 },
  () => { Z = B & 2; HN = 16; PC += 2; cyc += 2 },
  () => { var a = (H << 8) | L; Z = (a < 57344 ? M[a] : rd(a)) & 2; HN = 16; PC += 2; cyc += 3 },
  () => { Z = A & 2; HN = 16; PC += 2; cyc += 2 },
  () => { Z = B & 4; HN = 16; PC += 2; cyc += 2 },
  () => { var a = (H << 8) | L; Z = (a < 57344 ? M[a] : rd(a)) & 4; HN = 16; PC += 2; cyc += 3 },
  () => { Z = A & 4; HN = 16; PC += 2; cyc += 2 },
  () => { Z = B & 8; HN = 16; PC += 2; cyc += 2 },
  () => { Z = A & 8; HN = 16; PC += 2; cyc += 2 },
  () => { Z = B & 16; HN = 16; PC += 2; cyc += 2 },
  () => { Z = C & 16; HN = 16; PC += 2; cyc += 2 },
  () => { Z = A & 16; HN = 16; PC += 2; cyc += 2 },
  () => { Z = B & 32; HN = 16; PC += 2; cyc += 2 },
  () => { Z = C & 32; HN = 16; PC += 2; cyc += 2 },
  () => { Z = A & 32; HN = 16; PC += 2; cyc += 2 },
  () => { Z = C & 64; HN = 16; PC += 2; cyc += 2 },
  () => { Z = A & 64; HN = 16; PC += 2; cyc += 2 },
  () => { Z = B & 128; HN = 16; PC += 2; cyc += 2 },
  () => { Z = C & 128; HN = 16; PC += 2; cyc += 2 },
  () => { Z = D & 128; HN = 16; PC += 2; cyc += 2 },
  () => { Z = H & 128; HN = 16; PC += 2; cyc += 2 },
  () => { Z = A & 128; HN = 16; PC += 2; cyc += 2 },
  () => { var a = (H << 8) | L; var r = (a < 57344 ? M[a] : rd(a)) & 254; if (a > 49151 && a < 57344) M[a] = r; else wr(a, r); PC += 2; cyc += 4 },
  () => { var a = (H << 8) | L; var r = (a < 57344 ? M[a] : rd(a)) & 253; if (a > 49151 && a < 57344) M[a] = r; else wr(a, r); PC += 2; cyc += 4 },
  () => { A = A & 239; PC += 2; cyc += 2 },
  () => { L = L | 2; PC += 2; cyc += 2 },
  () => { A = A | 2; PC += 2; cyc += 2 },
  () => { A = A | 16; PC += 2; cyc += 2 },
  () => { D = D | 32; PC += 2; cyc += 2 },
  () => { var a = (H << 8) | L; var r = (a < 57344 ? M[a] : rd(a)) | 128; if (a > 49151 && a < 57344) M[a] = r; else wr(a, r); PC += 2; cyc += 4 },
  () => { A = A | 128; PC += 2; cyc += 2 },
  () => { M[65280 | M[PC + 1]] = A; PC += 2; cyc += 3 },
  () => { A = M[65280 | M[PC + 1]]; PC += 2; cyc += 3 },
  () => { M[(M[PC + 1] | (M[PC + 2] << 8))] = A; PC += 3; cyc += 4 },
  () => { A = M[(M[PC + 1] | (M[PC + 2] << 8))]; PC += 3; cyc += 4 },
  () => { cyc += 3; PC = PC + 2 + ((M[PC + 1] << 24) >> 24) },
  () => { cyc += 2; if (Z !== 0) { PC = PC + 2 + ((M[PC + 1] << 24) >> 24); cyc++ } else PC = PC + 2 },
  () => { cyc += 2; if (Z === 0) { PC = PC + 2 + ((M[PC + 1] << 24) >> 24); cyc++ } else PC = PC + 2 },
  () => { cyc += 2; if (CY === 0) { PC = PC + 2 + ((M[PC + 1] << 24) >> 24); cyc++ } else PC = PC + 2 },
  () => { cyc += 2; if (CY !== 0) { PC = PC + 2 + ((M[PC + 1] << 24) >> 24); cyc++ } else PC = PC + 2 },
  () => { cyc += 3; if (Z !== 0) { var s = PC + 3; PC = (M[PC + 1] | (M[PC + 2] << 8)); cyc++; loop(PC, s) } else PC = PC + 3 },
  () => { cyc += 3; if (Z === 0) { var s = PC + 3; PC = (M[PC + 1] | (M[PC + 2] << 8)); cyc++; loop(PC, s) } else PC = PC + 3 },
  () => { cyc += 3; if (CY === 0) { var s = PC + 3; PC = (M[PC + 1] | (M[PC + 2] << 8)); cyc++; loop(PC, s) } else PC = PC + 3 },
  () => { cyc += 3; if (CY !== 0) { var s = PC + 3; PC = (M[PC + 1] | (M[PC + 2] << 8)); cyc++; loop(PC, s) } else PC = PC + 3 },
  () => { cyc += 4; var s = PC + 3; PC = (M[PC + 1] | (M[PC + 2] << 8)); loop(PC, s) },
  () => { var a = 65280 | M[PC + 1]; if (a > 65407) A = M[a]; else { cyc += 0 + 2; A = rd(a); cyc -= 0 + 2 }; A = Z = A & M[PC + 3]; HN = 16; CY = 0; PC += 4; cyc += 5 },
  () => { var a = 65280 | M[PC + 1]; if (a > 65407) A = M[a]; else { cyc += 0 + 2; A = rd(a); cyc -= 0 + 2 }; A = A & M[PC + 3]; Z = A; HN = 0; CY = 0; PC += 5; cyc += 6 },
  () => { var a = 65280 | M[PC + 1]; if (a > 65407) A = M[a]; else { cyc += 0 + 2; A = rd(a); cyc -= 0 + 2 }; var a = 65280 | M[PC + 3]; if (a > 65407) A = M[a]; else { cyc += 3 + 2; A = rd(a); cyc -= 3 + 2 }; PC += 4; cyc += 6 },
  () => { var v = M[PC + 1], r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; cyc += 4; if (Z === 0) { PC = PC + 4 + ((M[PC + 3] << 24) >> 24); cyc++ } else PC = PC + 4 },
  () => { if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; PC += 2; cyc += 4 },
  () => { PC += 2; cyc += 2 },
  () => { var a = (D << 8) | E; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (E === 255) { E = 0; D = (D + 1) & 255 } else E++; PC += 2; cyc += 4 },
  () => { A = M[65280 | M[PC + 1]]; Z = A; HN = 16; CY = 0; PC += 3; cyc += 4 },
  () => { var a = (H << 8) | L; var v = (a < 57344 ? M[a] : rd(a)), r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; cyc += 4; if (CY === 0) { PC = PC + 3 + ((M[PC + 2] << 24) >> 24); cyc++ } else PC = PC + 3 },
  () => { HN = B ^ (B - 1) | 512; B = Z = (B - 1) & 255; cyc += 3; if (Z !== 0) { PC = PC + 3 + ((M[PC + 2] << 24) >> 24); cyc++ } else PC = PC + 3 },
  () => { var a = 65280 | M[PC + 1]; if (a > 65407) A = M[a]; else { cyc += 0 + 2; A = rd(a); cyc -= 0 + 2 }; A = A & M[PC + 3]; Z = A; HN = 0; CY = 0; cyc += 8; if (Z !== 0) { PC = PC + 7 + ((M[PC + 6] << 24) >> 24); cyc++ } else PC = PC + 7 },
  () => { A = M[(M[PC + 1] | (M[PC + 2] << 8))]; Z = A; HN = 0; CY = 0; PC += 4; cyc += 5 },
  () => { A = M[65280 | M[PC + 1]]; var v = M[PC + 3], r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; PC += 4; cyc += 5 },
  () => { var a = 65280 | M[PC + 1]; if (a > 65407) A = M[a]; else { cyc += 0 + 2; A = rd(a); cyc -= 0 + 2 }; A = Z = A & M[PC + 3]; HN = 16; CY = 0; cyc += 7; if (Z !== 0) { PC = PC + 6 + ((M[PC + 5] << 24) >> 24); cyc++ } else PC = PC + 6 },
  () => { var v = M[PC + 1], r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; cyc += 5; if (Z === 0) { PC = (M[PC + 3] | (M[PC + 4] << 8)); cyc++ } else PC = PC + 5 },
  () => { L = (L + 1) & 255; HN = L ^ (L + 1); L = Z = (L + 1) & 255; PC += 2; cyc += 2 },
  () => { A = M[(M[PC + 1] | (M[PC + 2] << 8))]; Z = A; HN = 16; CY = 0; PC += 4; cyc += 5 },
  () => { M[65280 | M[PC + 1]] = A; A = M[65280 | M[PC + 3]]; PC += 4; cyc += 6 },
  () => { var f = M[SP]; A = M[SP + 1]; SP = (SP + 2) & 65535; Z = (f & 128) ^ 128; HN = ((f & 32) >> 1) | ((f & 64) << 3); CY = (f >> 4) & 1; cyc += 7; var p = M[SP] | (M[SP + 1] << 8); SP = (SP + 2) & 65535; PC = p; IME = 1; limit = 0 },
  () => { var v = M[PC + 1], r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; cyc += 4; if (CY === 0) { PC = PC + 4 + ((M[PC + 3] << 24) >> 24); cyc++ } else PC = PC + 4 },
  () => { A = M[PC + 1]; var a = 65280 | M[PC + 3]; if (a > 65407 && a !== 65535) M[a] = A; else { cyc += 2 + 2; wr(a, A); cyc -= 2 + 2 }; PC += 4; cyc += 5 },
  () => { var v = M[PC + 1], r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; cyc += 4; if (Z !== 0) { PC = PC + 4 + ((M[PC + 3] << 24) >> 24); cyc++ } else PC = PC + 4 },
  () => { var a = 65280 | M[PC + 1]; if (a > 65407) A = M[a]; else { cyc += 0 + 2; A = rd(a); cyc -= 0 + 2 }; var a = 65280 | M[PC + 3]; if (a > 65407) A = M[a]; else { cyc += 3 + 2; A = rd(a); cyc -= 3 + 2 }; var a = 65280 | M[PC + 5]; if (a > 65407) A = M[a]; else { cyc += 6 + 2; A = rd(a); cyc -= 6 + 2 }; var a = 65280 | M[PC + 7]; if (a > 65407) A = M[a]; else { cyc += 9 + 2; A = rd(a); cyc -= 9 + 2 }; PC += 8; cyc += 12 },
  () => { A = M[PC + 1]; M[65280 | M[PC + 3]] = A; PC += 4; cyc += 5 },
  () => { A = M[(M[PC + 1] | (M[PC + 2] << 8))]; Z = A; HN = 0; CY = 0; cyc += 8; if (Z !== 0) { PC = (M[PC + 5] | (M[PC + 6] << 8)); cyc++ } else PC = PC + 7 },
  () => { A = M[65280 | M[PC + 1]]; var v = M[PC + 3], r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; cyc += 7; if (Z !== 0) { var p = M[SP] | (M[SP + 1] << 8); SP = (SP + 2) & 65535; PC = p; cyc += 3 } else PC = PC + 5 },
  () => { HN = A ^ (A - 1) | 512; A = Z = (A - 1) & 255; cyc += 3; if (Z !== 0) { PC = PC + 3 + ((M[PC + 2] << 24) >> 24); cyc++ } else PC = PC + 3 },
  () => { var a = 65280 | M[PC + 1]; if (a > 65407) A = M[a]; else { cyc += 0 + 2; A = rd(a); cyc -= 0 + 2 }; A = A & M[PC + 3]; Z = A; HN = 0; CY = 0; cyc += 8; if (Z === 0) { PC = PC + 7 + ((M[PC + 6] << 24) >> 24); cyc++ } else PC = PC + 7 },
  () => { A = M[(M[PC + 1] | (M[PC + 2] << 8))]; var v = M[PC + 4], r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; PC += 5; cyc += 6 },
  () => { var v = M[PC + 1], r = A + v; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; L = A; PC += 3; cyc += 3 },
  () => { var a = (H << 8) | L; Z = (a < 57344 ? M[a] : rd(a)) & 128; HN = 16; cyc += 5; if (Z === 0) { PC = PC + 4 + ((M[PC + 3] << 24) >> 24); cyc++ } else PC = PC + 4 },
  () => { A = M[PC + 1]; var v = M[PC + 3], r = A + v + CY; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; PC += 4; cyc += 4 },
  () => { A = M[(M[PC + 1] | (M[PC + 2] << 8))]; A = Z = A & M[PC + 4]; HN = 16; CY = 0; PC += 5; cyc += 6 },
  () => { E = M[SP]; D = M[SP + 1]; SP = (SP + 2) & 65535; C = M[SP]; B = M[SP + 1]; SP = (SP + 2) & 65535; PC += 2; cyc += 6 },
  () => { A = B; A = Z = A | C; HN = 0; CY = 0; PC += 2; cyc += 2 },
  () => { A = M[PC + 1]; M[(M[PC + 3] | (M[PC + 4] << 8))] = A; PC += 5; cyc += 6 },
  () => { if (SP > 49153) { SP -= 2; M[SP + 1] = B; M[SP] = C } else pushSlow(B, C); if (SP > 49153) { SP -= 2; M[SP + 1] = D; M[SP] = E } else pushSlow(D, E); PC += 2; cyc += 8 },
  () => { A = B; A = Z = A | C; HN = 0; CY = 0; cyc += 4; if (Z !== 0) { PC = PC + 4 + ((M[PC + 3] << 24) >> 24); cyc++ } else PC = PC + 4 },
  () => { A = Z = A | C; HN = 0; CY = 0; C = A; PC += 2; cyc += 2 },
  () => { A = M[65280 | M[PC + 1]]; A = Z = A & M[PC + 3]; HN = 16; CY = 0; PC += 4; cyc += 5 },
  () => { A = M[65280 | M[PC + 1]]; Z = A; HN = 16; CY = 0; cyc += 6; if (Z === 0) { PC = PC + 5 + ((M[PC + 4] << 24) >> 24); cyc++ } else PC = PC + 5 },
  () => { L = M[PC + 1]; H = M[PC + 2]; var h = (H << 8) | L, v = (B << 8) | C, r = h + v; HN = ((h ^ v ^ r) >> 8) & 16; CY = r >> 16; H = (r >> 8) & 255; L = r & 255; PC += 4; cyc += 5 },
  () => { A = Z = 0; HN = 0; CY = 0; M[(M[PC + 2] | (M[PC + 3] << 8))] = A; PC += 4; cyc += 5 },
  () => { var v = M[PC + 1], r = A + v; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; C = A; PC += 3; cyc += 3 },
  () => { L = M[PC + 1]; H = M[PC + 2]; cyc += 9; var a = (M[PC + 4] | (M[PC + 5] << 8)), s = PC + 6; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = a },
  () => { A = M[(M[PC + 1] | (M[PC + 2] << 8))]; var v = B, r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; A = Z = r & 255; PC += 4; cyc += 5 },
  () => { if (SP > 49153) { SP -= 2; M[SP + 1] = B; M[SP] = C } else pushSlow(B, C); if (SP > 49153) { SP -= 2; M[SP + 1] = D; M[SP] = E } else pushSlow(D, E); if (SP > 49153) { SP -= 2; M[SP + 1] = H; M[SP] = L } else pushSlow(H, L); PC += 3; cyc += 12 },
  () => { L = M[SP]; H = M[SP + 1]; SP = (SP + 2) & 65535; E = M[SP]; D = M[SP + 1]; SP = (SP + 2) & 65535; C = M[SP]; B = M[SP + 1]; SP = (SP + 2) & 65535; PC += 3; cyc += 9 },
  () => { A = A ^ 255; A = Z = A & M[PC + 2]; HN = 16; CY = 0; PC += 3; cyc += 3 },
  () => { A = M[65280 | M[PC + 1]]; var v = M[PC + 3], r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; cyc += 7; if (Z === 0) { PC = PC + 6 + ((M[PC + 5] << 24) >> 24); cyc++ } else PC = PC + 6 },
  () => { if (E === 255) { E = 0; D = (D + 1) & 255 } else E++; var a = (D << 8) | E; A = (a < 57344 ? M[a] : rd(a)); PC += 2; cyc += 4 },
  () => { A = M[(M[PC + 1] | (M[PC + 2] << 8))]; var v = B, r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; A = Z = r & 255; cyc += 7; if (Z === 0) { PC = PC + 6 + ((M[PC + 5] << 24) >> 24); cyc++ } else PC = PC + 6 },
  () => { L = M[PC + 1]; H = M[PC + 2]; var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); PC += 4; cyc += 5 },
  () => { L = (L + 1) & 255; L = (L + 1) & 255; HN = L ^ (L + 1); L = Z = (L + 1) & 255; PC += 3; cyc += 3 },
  () => { L = A; H = M[PC + 2]; PC += 3; cyc += 3 },
  () => { E = M[PC + 1]; D = M[PC + 2]; var h = (H << 8) | L, v = (D << 8) | E, r = h + v; HN = ((h ^ v ^ r) >> 8) & 16; CY = r >> 16; H = (r >> 8) & 255; L = r & 255; PC += 4; cyc += 5 },
  () => { var f = (Z === 0 ? 128 : 0) | ((HN & 16) << 1) | ((HN & 512) >> 3) | (CY << 4); if (SP > 49153) { SP -= 2; M[SP + 1] = A; M[SP] = f } else pushSlow(A, f); if (SP > 49153) { SP -= 2; M[SP + 1] = H; M[SP] = L } else pushSlow(H, L); PC += 2; cyc += 8 },
  () => { var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; L = (L + 1) & 255; L = (L + 1) & 255; HN = L ^ (L + 1); L = Z = (L + 1) & 255; PC += 4; cyc += 5 },
  () => { L = M[SP]; H = M[SP + 1]; SP = (SP + 2) & 65535; E = M[SP]; D = M[SP + 1]; SP = (SP + 2) & 65535; C = M[SP]; B = M[SP + 1]; SP = (SP + 2) & 65535; var f = M[SP]; A = M[SP + 1]; SP = (SP + 2) & 65535; Z = (f & 128) ^ 128; HN = ((f & 32) >> 1) | ((f & 64) << 3); CY = (f >> 4) & 1; cyc += 16; var p = M[SP] | (M[SP + 1] << 8); SP = (SP + 2) & 65535; PC = p; IME = 1; limit = 0 },
  () => { var f = (Z === 0 ? 128 : 0) | ((HN & 16) << 1) | ((HN & 512) >> 3) | (CY << 4); if (SP > 49153) { SP -= 2; M[SP + 1] = A; M[SP] = f } else pushSlow(A, f); if (SP > 49153) { SP -= 2; M[SP + 1] = B; M[SP] = C } else pushSlow(B, C); if (SP > 49153) { SP -= 2; M[SP + 1] = D; M[SP] = E } else pushSlow(D, E); if (SP > 49153) { SP -= 2; M[SP + 1] = H; M[SP] = L } else pushSlow(H, L); PC += 4; cyc += 16 },
  () => { if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; HN = B ^ (B - 1) | 512; B = Z = (B - 1) & 255; cyc += 5; if (Z !== 0) { PC = PC + 4 + ((M[PC + 3] << 24) >> 24); cyc++ } else PC = PC + 4 },
  () => { Z = A; HN = 16; CY = 0; cyc += 3; if (Z === 0) { PC = PC + 3 + ((M[PC + 2] << 24) >> 24); cyc++ } else PC = PC + 3 },
  () => { A = Z = 0; HN = 0; CY = 0; var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; PC += 2; cyc += 3 },
  () => { A = M[(M[PC + 1] | (M[PC + 2] << 8))]; Z = A; HN = 16; CY = 0; cyc += 7; if (Z === 0) { PC = PC + 6 + ((M[PC + 5] << 24) >> 24); cyc++ } else PC = PC + 6 },
  () => { HN = C ^ (C + 1); C = Z = (C + 1) & 255; cyc += 3; if (Z !== 0) { PC = PC + 3 + ((M[PC + 2] << 24) >> 24); cyc++ } else PC = PC + 3 },
  () => { var a = (B << 8) | C; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (C === 255) { C = 0; B = (B + 1) & 255 } else C++; PC += 2; cyc += 4 },
  () => { A = Z = A & M[PC + 1]; HN = 16; CY = 0; var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; PC += 3; cyc += 4 },
  () => { var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; var a = (D << 8) | E; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (E === 255) { E = 0; D = (D + 1) & 255 } else E++; PC += 3; cyc += 6 },
  () => { L = M[PC + 1]; H = M[PC + 2]; var a = (H << 8) | L, o = (a < 57344 ? M[a] : rd(a)), r = (o + 1) & 255; HN = o ^ r; Z = r; if (a > 49151 && a < 57344) M[a] = r; else wr(a, r); PC += 4; cyc += 6 },
  () => { var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; PC += 3; cyc += 6 },
  () => { var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; L = (L + 1) & 255; L = (L + 1) & 255; L = (L + 1) & 255; HN = C ^ (C + 1); C = Z = (C + 1) & 255; cyc += 8; if (Z !== 0) { PC = PC + 7 + ((M[PC + 6] << 24) >> 24); cyc++ } else PC = PC + 7 },
  () => { A = M[65280 | M[PC + 1]]; C = A; PC += 3; cyc += 4 },
  () => { var v = M[PC + 1], r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; cyc += 4; if (CY !== 0) { PC = PC + 4 + ((M[PC + 3] << 24) >> 24); cyc++ } else PC = PC + 4 },
  () => { var a = (H << 8) | L; H = (a < 57344 ? M[a] : rd(a)); L = A; PC += 2; cyc += 3 },
  () => { var a = 65280 | M[PC + 1]; if (a > 65407) A = M[a]; else { cyc += 0 + 2; A = rd(a); cyc -= 0 + 2 }; var a = 65280 | M[PC + 3]; if (a > 65407) A = M[a]; else { cyc += 3 + 2; A = rd(a); cyc -= 3 + 2 }; A = A ^ 255; A = Z = A & M[PC + 6]; HN = 16; CY = 0; PC += 7; cyc += 9 },
  () => { var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; HN = B ^ (B - 1) | 512; B = Z = (B - 1) & 255; cyc += 11; if (Z !== 0) { PC = PC + 7 + ((M[PC + 6] << 24) >> 24); cyc++ } else PC = PC + 7 },
  () => { var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; var a = (H << 8) | L; H = (a < 57344 ? M[a] : rd(a)); L = A; PC += 3; cyc += 5 },
  () => { var a = (D << 8) | E; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); cyc += 5; if (CY !== 0) { var a = (M[PC + 2] | (M[PC + 3] << 8)), s = PC + 4; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = a; cyc += 3 } else PC = PC + 4 },
  () => { var v = B, r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; A = Z = r & 255; cyc += 3; if (CY === 0) { PC = PC + 3 + ((M[PC + 2] << 24) >> 24); cyc++ } else PC = PC + 3 },
  () => { A = M[PC + 1]; cyc += 2 + 3; wr((M[PC + 3] | (M[PC + 4] << 8)), A); cyc -= 2 + 3; PC += 5; cyc += 6 },
  () => { E = A; D = M[PC + 2]; PC += 3; cyc += 3 },
  () => { HN = C ^ (C - 1) | 512; C = Z = (C - 1) & 255; cyc += 3; if (Z !== 0) { PC = PC + 3 + ((M[PC + 2] << 24) >> 24); cyc++ } else PC = PC + 3 },
  () => { var v = C; var r = (v >> 1) | (CY << 7); CY = v & 1; Z = r; HN = 0; C = r; cyc += 4; if (CY === 0) { PC = PC + 4 + ((M[PC + 3] << 24) >> 24); cyc++ } else PC = PC + 4 },
  () => { A = M[PC + 1]; var a = 65280 | M[PC + 3]; if (a > 65407 && a !== 65535) M[a] = A; else { cyc += 2 + 2; wr(a, A); cyc -= 2 + 2 }; var a = 65280 | M[PC + 5]; if (a > 65407) A = M[a]; else { cyc += 5 + 2; A = rd(a); cyc -= 5 + 2 }; var a = 65280 | M[PC + 7]; if (a > 65407) A = M[a]; else { cyc += 8 + 2; A = rd(a); cyc -= 8 + 2 }; var a = 65280 | M[PC + 9]; if (a > 65407) A = M[a]; else { cyc += 11 + 2; A = rd(a); cyc -= 11 + 2 }; var a = 65280 | M[PC + 11]; if (a > 65407) A = M[a]; else { cyc += 14 + 2; A = rd(a); cyc -= 14 + 2 }; PC += 12; cyc += 17 },
  () => { Z = A & 4; HN = 16; cyc += 4; if (Z === 0) { PC = PC + 4 + ((M[PC + 3] << 24) >> 24); cyc++ } else PC = PC + 4 },
  () => { var h = (H << 8) | L, v = (D << 8) | E, r = h + v; H = (r >> 8) & 255; L = r & 255; var v = B, r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; A = Z = r & 255; cyc += 5; if (CY === 0) { PC = PC + 4 + ((M[PC + 3] << 24) >> 24); cyc++ } else PC = PC + 4 },
  () => { var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); var a = 65280 | M[PC + 2]; if (a > 65407 && a !== 65535) M[a] = A; else { cyc += 2 + 2; wr(a, A); cyc -= 2 + 2 }; PC += 3; cyc += 5 },
  () => { var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); Z = A; HN = 0; CY = 0; PC += 2; cyc += 3 },
  () => { HN = C ^ (C - 1) | 512; C = Z = (C - 1) & 255; cyc += 3; if (Z !== 0) { var d = (M[PC + 2] << 24) >> 24, s = PC + 3; PC = s + d; cyc++; if (d < 0) loop(PC, s) } else PC = PC + 3 },
  () => { var a = 65280 | M[PC + 1]; if (a > 65407) A = M[a]; else { cyc += 0 + 2; A = rd(a); cyc -= 0 + 2 }; var v = A, r = A + v; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; PC += 3; cyc += 4 },
  () => { var a = 65280 | M[PC + 1]; if (a > 65407) A = M[a]; else { cyc += 0 + 2; A = rd(a); cyc -= 0 + 2 }; var v = A, r = A + v; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; cyc += 6; if (CY === 0) { var p = M[SP] | (M[SP + 1] << 8); SP = (SP + 2) & 65535; PC = p; cyc += 3 } else PC = PC + 4 },
  () => { A = C; var a = (D << 8) | E; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (E === 255) { E = 0; D = (D + 1) & 255 } else E++; PC += 3; cyc += 5 },
  () => { A = M[65280 | M[PC + 1]]; Z = A; HN = 16; CY = 0; cyc += 6; if (Z === 0) { var p = M[SP] | (M[SP + 1] << 8); SP = (SP + 2) & 65535; PC = p; cyc += 3 } else PC = PC + 4 },
  () => { var a = (D << 8) | E; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); HN = E ^ (E + 1); E = Z = (E + 1) & 255; PC += 2; cyc += 3 },
  () => { M[(M[PC + 1] | (M[PC + 2] << 8))] = A; cyc += 8; var p = M[SP] | (M[SP + 1] << 8); SP = (SP + 2) & 65535; PC = p },
  () => { var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); var v = M[PC + 2], r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; cyc += 6; if (Z === 0) { PC = PC + 5 + ((M[PC + 4] << 24) >> 24); cyc++ } else PC = PC + 5 },
  () => { var v = A, r = A + v; A = r & 255; var v = A, r = A + v; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; PC += 2; cyc += 2 },
  () => { A = Z = A & B; HN = 16; CY = 0; cyc += 3; if (Z === 0) { PC = PC + 3 + ((M[PC + 2] << 24) >> 24); cyc++ } else PC = PC + 3 },
  () => { if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; PC += 4; cyc += 8 },
  () => { var v = A; var r = v >> 1; A = r; var v = A; CY = v & 1; var r = v >> 1; Z = r; HN = 0; A = r; PC += 4; cyc += 4 },
  () => { var a = (H << 8) | L; Z = (a < 57344 ? M[a] : rd(a)) & 8; HN = 16; cyc += 5; if (Z === 0) { PC = PC + 4 + ((M[PC + 3] << 24) >> 24); cyc++ } else PC = PC + 4 },
  () => { A = M[PC + 1]; var v = M[PC + 3], r = A + v + CY; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; H = A; PC += 5; cyc += 5 },
  () => { M[(M[PC + 1] | (M[PC + 2] << 8))] = A; M[(M[PC + 4] | (M[PC + 5] << 8))] = A; PC += 6; cyc += 8 },
  () => { A = A | C; C = A; A = M[(M[PC + 3] | (M[PC + 4] << 8))]; A = Z = A & M[PC + 6]; HN = 16; CY = 0; PC += 7; cyc += 8 },
  () => { A = M[65280 | M[PC + 1]]; A = Z = A & B; HN = 16; CY = 0; cyc += 6; if (Z === 0) { PC = PC + 5 + ((M[PC + 4] << 24) >> 24); cyc++ } else PC = PC + 5 },
  () => { var v = B; var r = ((v << 1) & 255) | CY; CY = v >> 7; Z = r; HN = 0; B = r; cyc += 4; if (CY === 0) { PC = PC + 4 + ((M[PC + 3] << 24) >> 24); cyc++ } else PC = PC + 4 },
  () => { var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); M[65280 | M[PC + 2]] = A; A = M[65280 | M[PC + 4]]; PC += 5; cyc += 8 },
  () => { L = M[SP]; H = M[SP + 1]; SP = (SP + 2) & 65535; var f = M[SP]; A = M[SP + 1]; SP = (SP + 2) & 65535; Z = (f & 128) ^ 128; HN = ((f & 32) >> 1) | ((f & 64) << 3); CY = (f >> 4) & 1; cyc += 10; var p = M[SP] | (M[SP + 1] << 8); SP = (SP + 2) & 65535; PC = p; IME = 1; limit = 0 },
  () => { A = M[65280 | M[PC + 1]]; Z = A; HN = 16; CY = 0; cyc += 6; if (Z !== 0) { PC = PC + 5 + ((M[PC + 4] << 24) >> 24); cyc++ } else PC = PC + 5 },
  () => { A = M[PC + 1]; var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; PC += 3; cyc += 4 },
  () => { A = H; M[(M[PC + 2] | (M[PC + 3] << 8))] = A; PC += 4; cyc += 5 },
  () => { var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); M[65280 | M[PC + 2]] = A; PC += 3; cyc += 5 },
  () => { L = M[PC + 1]; H = M[PC + 2]; var h = (H << 8) | L, v = (D << 8) | E, r = h + v; HN = ((h ^ v ^ r) >> 8) & 16; CY = r >> 16; H = (r >> 8) & 255; L = r & 255; PC += 4; cyc += 5 },
  () => { A = M[(M[PC + 1] | (M[PC + 2] << 8))]; Z = A; HN = 16; CY = 0; cyc += 7; if (Z !== 0) { PC = PC + 6 + ((M[PC + 5] << 24) >> 24); cyc++ } else PC = PC + 6 },
  () => { var v = M[PC + 1], r = A + v; CY = r >> 8; A = r & 255; L = A; A = M[PC + 4]; var v = M[PC + 6], r = A + v + CY; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; H = A; PC += 8; cyc += 8 },
  () => { A = M[(M[PC + 1] | (M[PC + 2] << 8))]; var a = 65280 | M[PC + 4]; if (a > 65407 && a !== 65535) M[a] = A; else { cyc += 4 + 2; wr(a, A); cyc -= 4 + 2 }; PC += 5; cyc += 7 },
  () => { cyc += 0 + 3; A = rd((M[PC + 1] | (M[PC + 2] << 8))); cyc -= 0 + 3; Z = A; HN = 16; CY = 0; PC += 4; cyc += 5 },
  () => { var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); Z = A; HN = 16; CY = 0; cyc += 5; if (Z === 0) { PC = PC + 4 + ((M[PC + 3] << 24) >> 24); cyc++ } else PC = PC + 4 },
  () => { A = L; M[(M[PC + 2] | (M[PC + 3] << 8))] = A; PC += 4; cyc += 5 },
  () => { var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); A = Z = A & M[PC + 2]; HN = 16; CY = 0; PC += 3; cyc += 4 },
  () => { M[(M[PC + 1] | (M[PC + 2] << 8))] = A; A = M[(M[PC + 4] | (M[PC + 5] << 8))]; PC += 6; cyc += 8 },
  () => { var a = (H << 8) | L; var v = (a < 57344 ? M[a] : rd(a)), r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; cyc += 4; if (Z === 0) { PC = PC + 3 + ((M[PC + 2] << 24) >> 24); cyc++ } else PC = PC + 3 },
  () => { A = Z = 0; HN = 0; CY = 0; var a = (B << 8) | C; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (C === 255) { C = 0; B = (B + 1) & 255 } else C++; PC += 3; cyc += 5 },
  () => { M[(M[PC + 1] | (M[PC + 2] << 8))] = A; cyc += 10; var a = (M[PC + 4] | (M[PC + 5] << 8)), s = PC + 6; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = a },
  () => { L = M[PC + 1]; H = M[PC + 2]; A = Z = 0; HN = 0; CY = 0; PC += 4; cyc += 4 },
  () => { PC += 4; cyc += 4 },
  () => { var a = (D << 8) | E; A = (a < 57344 ? M[a] : rd(a)); if (E === 255) { E = 0; D = (D + 1) & 255 } else E++; PC += 2; cyc += 4 },
  () => { var f = (Z === 0 ? 128 : 0) | ((HN & 16) << 1) | ((HN & 512) >> 3) | (CY << 4); if (SP > 49153) { SP -= 2; M[SP + 1] = A; M[SP] = f } else pushSlow(A, f); if (SP > 49153) { SP -= 2; M[SP + 1] = B; M[SP] = C } else pushSlow(B, C); if (SP > 49153) { SP -= 2; M[SP + 1] = D; M[SP] = E } else pushSlow(D, E); if (SP > 49153) { SP -= 2; M[SP + 1] = H; M[SP] = L } else pushSlow(H, L); cyc += 22; var a = (M[PC + 5] | (M[PC + 6] << 8)), s = PC + 7; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = a },
  () => { B = A; A = M[65280 | M[PC + 2]]; PC += 3; cyc += 4 },
  () => { var v = M[PC + 1], r = A + v; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; C = A; A = L; PC += 4; cyc += 4 },
  () => { A = B; var a = (D << 8) | E; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (E === 255) { E = 0; D = (D + 1) & 255 } else E++; PC += 3; cyc += 5 },
  () => { B = M[PC + 1]; L = M[PC + 3]; H = M[PC + 4]; var h = (H << 8) | L, v = (B << 8) | C, r = h + v; HN = ((h ^ v ^ r) >> 8) & 16; CY = r >> 16; H = (r >> 8) & 255; L = r & 255; PC += 6; cyc += 7 },
  () => { A = M[PC + 1]; cyc += 8; var a = (M[PC + 3] | (M[PC + 4] << 8)), s = PC + 5; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = a },
  () => { var v = M[PC + 1], r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; cyc += 4; if (Z === 0) { var p = M[SP] | (M[SP + 1] << 8); SP = (SP + 2) & 65535; PC = p; cyc += 3 } else PC = PC + 3 },
  () => { A = Z = 0; HN = 0; CY = 0; var a = (D << 8) | E; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (E === 255) { E = 0; D = (D + 1) & 255 } else E++; PC += 3; cyc += 5 },
  () => { A = B; var a = (D << 8) | E; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (E === 255) { E = 0; D = (D + 1) & 255 } else E++; A = C; var a = (D << 8) | E; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (E === 255) { E = 0; D = (D + 1) & 255 } else E++; PC += 6; cyc += 10 },
  () => { var v = M[PC + 1], r = A + v; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; C = A; A = L; var a = (D << 8) | E; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (E === 255) { E = 0; D = (D + 1) & 255 } else E++; PC += 6; cyc += 8 },
  () => { var v = M[PC + 1], r = A + v; A = r & 255; L = A; A = Z = 0; HN = 0; CY = 0; var a = (D << 8) | E; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (E === 255) { E = 0; D = (D + 1) & 255 } else E++; PC += 6; cyc += 8 },
  () => { var v = M[PC + 1], r = A + v; A = r & 255; L = A; A = 0; CY = 0; var a = (D << 8) | E; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (E === 255) { E = 0; D = (D + 1) & 255 } else E++; HN = H ^ (H - 1) | 512; H = Z = (H - 1) & 255; PC += 7; cyc += 9 },
  () => { A = 0; CY = 0; var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; var v = B; var r = ((v << 1) & 255) | CY; CY = v >> 7; Z = r; HN = 0; B = r; cyc += 7; if (CY === 0) { PC = PC + 6 + ((M[PC + 5] << 24) >> 24); cyc++ } else PC = PC + 6 },
  () => { A = C; var v = M[PC + 2], r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; cyc += 5; if (Z === 0) { PC = PC + 5 + ((M[PC + 4] << 24) >> 24); cyc++ } else PC = PC + 5 },
  () => { var v = M[PC + 1], r = A + v; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; E = A; PC += 3; cyc += 3 },
  () => { if (SP > 49153) { SP -= 2; M[SP + 1] = B; M[SP] = C } else pushSlow(B, C); if (SP > 49153) { SP -= 2; M[SP + 1] = H; M[SP] = L } else pushSlow(H, L); PC += 2; cyc += 8 },
  () => { A = Z = 0; HN = 0; CY = 0; var a = (B << 8) | C; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (C === 255) { C = 0; B = (B + 1) & 255 } else C++; cyc += 8; PC = PC + 5 + ((M[PC + 4] << 24) >> 24) },
  () => { M[65280 | M[PC + 1]] = A; A = M[PC + 3]; var a = 65280 | M[PC + 5]; if (a > 65407 && a !== 65535) M[a] = A; else { cyc += 5 + 2; wr(a, A); cyc -= 5 + 2 }; PC += 6; cyc += 8 },
  () => { A = M[(M[PC + 1] | (M[PC + 2] << 8))]; var v = M[PC + 4], r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; cyc += 9; if (CY === 0) { PC = (M[PC + 6] | (M[PC + 7] << 8)); cyc++ } else PC = PC + 8 },
  () => { A = M[(M[PC + 1] | (M[PC + 2] << 8))]; var v = M[PC + 4], r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; cyc += 8; if (CY === 0) { var p = M[SP] | (M[SP + 1] << 8); SP = (SP + 2) & 65535; PC = p; cyc += 3 } else PC = PC + 6 },
  () => { A = M[65280 | M[PC + 1]]; var a = 65280 | M[PC + 3]; if (a > 65407 && a !== 65535) M[a] = A; else { cyc += 3 + 2; wr(a, A); cyc -= 3 + 2 }; PC += 4; cyc += 6 },
  () => { L = M[PC + 1]; H = M[PC + 2]; var a = (H << 8) | L; Z = (a < 57344 ? M[a] : rd(a)) & 8; HN = 16; cyc += 8; if (Z === 0) { PC = PC + 7 + ((M[PC + 6] << 24) >> 24); cyc++ } else PC = PC + 7 },
  () => { E = M[PC + 1]; D = M[PC + 2]; cyc += 9; var a = (M[PC + 4] | (M[PC + 5] << 8)), s = PC + 6; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = a },
  () => { cyc += 0 + 3; A = rd((M[PC + 1] | (M[PC + 2] << 8))); cyc -= 0 + 3; var v = M[PC + 4], r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; cyc += 9; if (Z === 0) { PC = (M[PC + 6] | (M[PC + 7] << 8)); cyc++ } else PC = PC + 8 },
  () => { L = M[PC + 1]; H = M[PC + 2]; A = 0; var a = (H << 8) | L; var v = (a < 57344 ? M[a] : rd(a)), r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; cyc += 8; if (Z === 0) { PC = PC + 7 + ((M[PC + 6] << 24) >> 24); cyc++ } else PC = PC + 7 },
  () => { var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; PC += 2; cyc += 4 },
  () => { A = M[65280 | M[PC + 1]]; M[65280 | M[PC + 3]] = A; PC += 4; cyc += 6 },
  () => { A = L; M[65280 | M[PC + 2]] = A; PC += 3; cyc += 4 },
  () => { A = Z = 0; HN = 0; CY = 0; M[65280 | M[PC + 2]] = A; PC += 3; cyc += 4 },
  () => { HN = E ^ (E - 1) | 512; E = Z = (E - 1) & 255; cyc += 3; if (Z !== 0) { PC = PC + 3 + ((M[PC + 2] << 24) >> 24); cyc++ } else PC = PC + 3 },
  () => { A = Z = A & M[PC + 1]; HN = 16; CY = 0; var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; var a = (B << 8) | C; A = (a < 57344 ? M[a] : rd(a)); PC += 4; cyc += 6 },
  () => { L = M[SP]; H = M[SP + 1]; SP = (SP + 2) & 65535; cyc += 7; var p = M[SP] | (M[SP + 1] << 8); SP = (SP + 2) & 65535; PC = p },
  () => { if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); M[65280 | M[PC + 3]] = A; A = M[65280 | M[PC + 5]]; PC += 6; cyc += 10 },
  () => { var v = A; var r = (v << 1) & 255; A = r; var v = A; CY = v >> 7; var r = (v << 1) & 255; Z = r; HN = 0; A = r; PC += 4; cyc += 4 },
  () => { var v = B, r = A + v; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; var a = 65280 | M[PC + 2]; if (a > 65407 && a !== 65535) M[a] = A; else { cyc += 1 + 2; wr(a, A); cyc -= 1 + 2 }; PC += 3; cyc += 4 },
  () => { A = M[65280 | M[PC + 1]]; Z = A; HN = 16; CY = 0; cyc += 6; if (Z === 0) { var d = (M[PC + 4] << 24) >> 24, s = PC + 5; PC = s + d; cyc++; if (d < 0) loop(PC, s) } else PC = PC + 5 },
  () => { A = M[(M[PC + 1] | (M[PC + 2] << 8))]; B = A; PC += 4; cyc += 5 },
  () => { A = M[65280 | M[PC + 1]]; Z = A; HN = 16; CY = 0; cyc += 6; if (Z !== 0) { var p = M[SP] | (M[SP + 1] << 8); SP = (SP + 2) & 65535; PC = p; cyc += 3 } else PC = PC + 4 },
  () => { E = M[PC + 1]; D = M[PC + 2]; C = M[PC + 4]; B = M[PC + 5]; PC += 6; cyc += 6 },
  () => { if (C === 0) { C = 255; B = (B - 1) & 255 } else C--; A = B; A = Z = A | C; HN = 0; CY = 0; cyc += 6; if (Z !== 0) { PC = PC + 5 + ((M[PC + 4] << 24) >> 24); cyc++ } else PC = PC + 5 },
  () => { if (C === 255) { C = 0; B = (B + 1) & 255 } else C++; var a = (B << 8) | C; A = (a < 57344 ? M[a] : rd(a)); PC += 2; cyc += 4 },
  () => { var v = M[PC + 1], r = A + v; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; PC += 3; cyc += 4 },
  () => { HN = B ^ (B - 1) | 512; B = Z = (B - 1) & 255; cyc += 3; if (Z !== 0) { var d = (M[PC + 2] << 24) >> 24, s = PC + 3; PC = s + d; cyc++; if (d < 0) loop(PC, s) } else PC = PC + 3 },
  () => { var v = M[PC + 1], r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; cyc += 5; if (Z !== 0) { PC = (M[PC + 3] | (M[PC + 4] << 8)); cyc++ } else PC = PC + 5 },
  () => { var a = 65280 | M[PC + 1]; if (a > 65407) A = M[a]; else { cyc += 0 + 2; A = rd(a); cyc -= 0 + 2 }; A = Z = A & M[PC + 3]; HN = 16; CY = 0; var a = 65280 | M[PC + 5]; if (a > 65407 && a !== 65535) M[a] = A; else { cyc += 5 + 2; wr(a, A); cyc -= 5 + 2 }; PC += 6; cyc += 8 },
  () => { if (E === 255) { E = 0; D = (D + 1) & 255 } else E++; if (E === 255) { E = 0; D = (D + 1) & 255 } else E++; PC += 2; cyc += 4 },
  () => { var v = C, r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; cyc += 5; var s = PC + 2; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = 8 },
  () => { A = H; M[65280 | M[PC + 2]] = A; PC += 3; cyc += 4 },
  () => { var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; if (E === 255) { E = 0; D = (D + 1) & 255 } else E++; PC += 2; cyc += 4 },
  () => { var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); M[65280 | M[PC + 2]] = A; if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); M[65280 | M[PC + 6]] = A; A = M[65280 | M[PC + 8]]; PC += 9; cyc += 15 },
  () => { C = A; A = M[65280 | M[PC + 2]]; PC += 3; cyc += 4 },
  () => { A = L; M[(M[PC + 2] | (M[PC + 3] << 8))] = A; A = H; M[(M[PC + 6] | (M[PC + 7] << 8))] = A; PC += 8; cyc += 10 },
  () => { var v = B; CY = v >> 7; var r = (v << 1) & 255; B = r; var v = C; var r = (v >> 1) | (CY << 7); CY = v & 1; Z = r; HN = 0; C = r; cyc += 6; if (CY === 0) { PC = PC + 6 + ((M[PC + 5] << 24) >> 24); cyc++ } else PC = PC + 6 },
  () => { A = (A + 1) & 255; var v = M[PC + 2], r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; cyc += 5; if (CY === 0) { PC = PC + 5 + ((M[PC + 4] << 24) >> 24); cyc++ } else PC = PC + 5 },
  () => { A = M[65280 | M[PC + 1]]; C = A; A = (A + 1) & 255; var v = M[PC + 5], r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; cyc += 9; if (CY === 0) { PC = PC + 8 + ((M[PC + 7] << 24) >> 24); cyc++ } else PC = PC + 8 },
  () => { B = M[PC + 1]; var v = B, r = A + v; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; var a = 65280 | M[PC + 4]; if (a > 65407 && a !== 65535) M[a] = A; else { cyc += 3 + 2; wr(a, A); cyc -= 3 + 2 }; PC += 5; cyc += 6 },
  () => { cyc += 0 + 3; A = rd((M[PC + 1] | (M[PC + 2] << 8))); cyc -= 0 + 3; var v = M[PC + 4], r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; A = Z = r & 255; PC += 5; cyc += 6 },
  () => { var f = M[SP]; A = M[SP + 1]; SP = (SP + 2) & 65535; Z = (f & 128) ^ 128; HN = ((f & 32) >> 1) | ((f & 64) << 3); CY = (f >> 4) & 1; cyc += 7; var p = M[SP] | (M[SP + 1] << 8); SP = (SP + 2) & 65535; PC = p },
  () => { if (C === 255) { C = 0; B = (B + 1) & 255 } else C++; var a = (B << 8) | C; A = (a < 57344 ? M[a] : rd(a)); M[65280 | M[PC + 3]] = A; A = M[65280 | M[PC + 5]]; PC += 6; cyc += 10 },
  () => { M[65280 | M[PC + 1]] = A; if (C === 255) { C = 0; B = (B + 1) & 255 } else C++; var a = (B << 8) | C; A = (a < 57344 ? M[a] : rd(a)); M[65280 | M[PC + 5]] = A; A = M[65280 | M[PC + 7]]; PC += 8; cyc += 13 },
  () => { A = M[(M[PC + 1] | (M[PC + 2] << 8))]; H = A; PC += 4; cyc += 5 },
  () => { A = 0; var v = C, r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; PC += 2; cyc += 2 },
  () => { var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; var a = (H << 8) | L; H = (a < 57344 ? M[a] : rd(a)); L = A; cyc += 6; PC = (H << 8) | L },
  () => { A = A ^ C; Z = A; HN = 16; CY = 0; PC += 2; cyc += 2 },
  () => { var f = M[SP]; A = M[SP + 1]; SP = (SP + 2) & 65535; CY = (f >> 4) & 1; HN = A ^ (A - 1) | 512; A = Z = (A - 1) & 255; cyc += 6; if (Z !== 0) { PC = PC + 4 + ((M[PC + 3] << 24) >> 24); cyc++ } else PC = PC + 4 },
  () => { M[65280 | M[PC + 1]] = A; var v = A; var r = (v << 1) & 255; A = r; var v = A; CY = v >> 7; var r = (v << 1) & 255; Z = r; HN = 0; A = r; PC += 6; cyc += 7 },
  () => { M[65280 | M[PC + 1]] = A; var v = A; var r = (v << 1) & 255; A = r; var v = A; var r = (v << 1) & 255; A = r; B = M[PC + 7]; var v = B, r = A + v; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; var a = 65280 | M[PC + 10]; if (a > 65407 && a !== 65535) M[a] = A; else { cyc += 10 + 2; wr(a, A); cyc -= 10 + 2 }; PC += 11; cyc += 13 },
  () => { B = M[PC + 1]; L = M[PC + 3]; H = M[PC + 4]; var h = (H << 8) | L, v = (B << 8) | C, r = h + v; HN = ((h ^ v ^ r) >> 8) & 16; CY = r >> 16; H = (r >> 8) & 255; L = r & 255; var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); var a = 65280 | M[PC + 8]; if (a > 65407 && a !== 65535) M[a] = A; else { cyc += 9 + 2; wr(a, A); cyc -= 9 + 2 }; PC += 9; cyc += 12 },
  () => { A = 0; var v = C, r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; cyc += 4; if (Z !== 0) { var p = M[SP] | (M[SP + 1] << 8); SP = (SP + 2) & 65535; PC = p; cyc += 3 } else PC = PC + 3 },
  () => { var v = L, r = A + v; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; L = A; PC += 2; cyc += 2 },
  () => { var a = 65280 | M[PC + 1]; if (a > 65407) A = M[a]; else { cyc += 0 + 2; A = rd(a); cyc -= 0 + 2 }; var a = 65280 | M[PC + 3]; if (a > 65407) A = M[a]; else { cyc += 3 + 2; A = rd(a); cyc -= 3 + 2 }; A = A ^ 255; A = A & M[PC + 6]; A = Z = A | B; HN = 0; CY = 0; PC += 8; cyc += 10 },
  () => { var v = A; CY = 0; var r = (v >> 4) | ((v & 15) << 4); Z = r; HN = 0; A = r; B = A; PC += 3; cyc += 3 },
  () => { L = M[PC + 1]; H = M[PC + 2]; var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; PC += 4; cyc += 5 },
  () => { B = A; var a = (B << 8) | C; A = (a < 57344 ? M[a] : rd(a)); PC += 2; cyc += 3 },
  () => { A = M[PC + 1]; M[65280 | M[PC + 3]] = A; A = M[PC + 5]; M[65280 | M[PC + 7]] = A; PC += 8; cyc += 10 },
  () => { var a = (D << 8) | E; A = (a < 57344 ? M[a] : rd(a)); Z = A; HN = 16; CY = 0; PC += 2; cyc += 3 },
  () => { D = A; cyc += 3; if (Z === 0) { PC = PC + 3 + ((M[PC + 2] << 24) >> 24); cyc++ } else PC = PC + 3 },
  () => { if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; var a = (H << 8) | L; D = (a < 57344 ? M[a] : rd(a)); PC += 2; cyc += 4 },
  () => { var a = (H << 8) | L; E = (a < 57344 ? M[a] : rd(a)); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; var a = (H << 8) | L; D = (a < 57344 ? M[a] : rd(a)); PC += 3; cyc += 6 },
  () => { if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); if (L === 0) { L = 255; H = (H - 1) & 255 } else L--; PC += 2; cyc += 4 },
  () => { C = M[PC + 1]; B = M[PC + 2]; var h = (H << 8) | L, v = (B << 8) | C, r = h + v; HN = ((h ^ v ^ r) >> 8) & 16; CY = r >> 16; H = (r >> 8) & 255; L = r & 255; PC += 4; cyc += 5 },
  () => { M[65280 | M[PC + 1]] = A; A = M[PC + 3]; var a = 65280 | M[PC + 5]; if (a > 65407 && a !== 65535) M[a] = A; else { cyc += 5 + 2; wr(a, A); cyc -= 5 + 2 }; cyc += 12; var p = M[SP] | (M[SP + 1] << 8); SP = (SP + 2) & 65535; PC = p },
  () => { var v = M[PC + 1], r = A + v; CY = r >> 8; A = r & 255; C = A; A = M[PC + 4]; var v = M[PC + 6], r = A + v + CY; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; PC += 7; cyc += 7 },
  () => { A = A ^ C; A = Z = A & C; HN = 16; CY = 0; PC += 2; cyc += 2 },
  () => { A = A ^ C; var v = M[PC + 2], r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; A = Z = r & 255; PC += 3; cyc += 3 },
  () => { C = M[PC + 1]; B = M[PC + 2]; cyc += 7; var s = PC + 4; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = 8 },
  () => { L = M[PC + 1]; H = M[PC + 2]; B = M[PC + 4]; PC += 5; cyc += 5 },
  () => { A = M[65280 | M[PC + 1]]; var a = (H << 8) | L; var v = (a < 57344 ? M[a] : rd(a)), r = A + v; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; PC += 3; cyc += 5 },
  () => { var h = (H << 8) | L, v = (D << 8) | E, r = h + v; HN = ((h ^ v ^ r) >> 8) & 16; CY = r >> 16; H = (r >> 8) & 255; L = r & 255; var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); PC += 2; cyc += 4 },
  () => { A = M[(M[PC + 1] | (M[PC + 2] << 8))]; var a = 65280 | M[PC + 4]; if (a > 65407 && a !== 65535) M[a] = A; else { cyc += 4 + 2; wr(a, A); cyc -= 4 + 2 }; A = M[(M[PC + 6] | (M[PC + 7] << 8))]; var a = 65280 | M[PC + 9]; if (a > 65407 && a !== 65535) M[a] = A; else { cyc += 11 + 2; wr(a, A); cyc -= 11 + 2 }; PC += 10; cyc += 14 },
  () => { A = L; A = Z = A & M[PC + 2]; HN = 16; CY = 0; PC += 3; cyc += 3 },
  () => { L = M[PC + 1]; H = M[PC + 2]; A = M[(M[PC + 4] | (M[PC + 5] << 8))]; PC += 6; cyc += 7 },
  () => { var v = A, r = A + v; A = r & 255; cyc += 1 + 3; A = rd((M[PC + 2] | (M[PC + 3] << 8))); cyc -= 1 + 3; var v = M[PC + 5], r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; A = Z = r & 255; PC += 6; cyc += 7 },
  () => { var v = H, r = A - v; A = r & 255; A = Z = A ^ C; HN = 0; CY = 0; PC += 2; cyc += 2 },
  () => { L = D; cyc += 7; var a = (M[PC + 2] | (M[PC + 3] << 8)), s = PC + 4; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = a },
  () => { H = E; cyc += 7; var a = (M[PC + 2] | (M[PC + 3] << 8)), s = PC + 4; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = a },
  () => { HN = A ^ (A - 1) | 512; A = Z = (A - 1) & 255; M[65280 | M[PC + 2]] = A; PC += 3; cyc += 4 },
  () => { Z = A; HN = 16; CY = 0; cyc += 4; if (Z === 0) { PC = (M[PC + 2] | (M[PC + 3] << 8)); cyc++ } else PC = PC + 4 },
  () => { var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; var a = (D << 8) | E; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); HN = E ^ (E + 1); E = Z = (E + 1) & 255; PC += 3; cyc += 5 },
  () => { A = M[PC + 1]; var a = 65280 | M[PC + 3]; if (a > 65407 && a !== 65535) M[a] = A; else { cyc += 2 + 2; wr(a, A); cyc -= 2 + 2 }; var a = 65280 | M[PC + 5]; if (a > 65407) A = M[a]; else { cyc += 5 + 2; A = rd(a); cyc -= 5 + 2 }; var a = 65280 | M[PC + 7]; if (a > 65407) A = M[a]; else { cyc += 8 + 2; A = rd(a); cyc -= 8 + 2 }; A = A ^ 255; A = Z = A & M[PC + 10]; HN = 16; CY = 0; PC += 11; cyc += 14 },
  () => { B = M[PC + 1]; cyc += 8; var a = (M[PC + 3] | (M[PC + 4] << 8)), s = PC + 5; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = a },
  () => { HN = C ^ (C + 1); C = Z = (C + 1) & 255; cyc += 7; var a = (M[PC + 2] | (M[PC + 3] << 8)), s = PC + 4; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = a },
  () => { var v = M[PC + 1], r = A + v; CY = r >> 8; A = r & 255; C = A; A = M[PC + 4]; var v = M[PC + 6], r = A + v + CY; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; B = A; var a = (B << 8) | C; A = (a < 57344 ? M[a] : rd(a)); PC += 9; cyc += 10 },
  () => { var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; A = M[PC + 2]; var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; PC += 4; cyc += 6 },
  () => { var v = M[PC + 1], r = A + v; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; cyc += 8; var a = (M[PC + 3] | (M[PC + 4] << 8)), s = PC + 5; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = a },
  () => { A = M[65280 | M[PC + 1]]; Z = A & 4; HN = 16; cyc += 7; if (Z === 0) { PC = PC + 6 + ((M[PC + 5] << 24) >> 24); cyc++ } else PC = PC + 6 },
  () => { C = H; A = A ^ C; Z = A; HN = 16; CY = 0; PC += 3; cyc += 3 },
  () => { SP = (SP + 1) & 65535; L = D; cyc += 9; var a = (M[PC + 3] | (M[PC + 4] << 8)), s = PC + 5; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = a },
  () => { var v = A, r = A - v - CY; HN = A ^ v ^ r | 512; CY = r >>> 31; A = Z = r & 255; var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; PC += 2; cyc += 3 },
  () => { var a = (H << 8) | L; var v = (a < 57344 ? M[a] : rd(a)), r = A + v; A = r & 255; A = Z = A ^ H; HN = 0; CY = 0; PC += 2; cyc += 3 },
  () => { var a = (H << 8) | L; var v = (a < 57344 ? M[a] : rd(a)), r = A + v; A = r & 255; A = A ^ H; Z = A; HN = 16; CY = 0; cyc += 7; if (Z === 0) { PC = (M[PC + 4] | (M[PC + 5] << 8)); cyc++ } else PC = PC + 6 },
  () => { A = Z = A & B; HN = 16; CY = 0; B = E; PC += 2; cyc += 2 },
  () => { A = A & B; CY = 0; B = E; A = M[65280 | M[PC + 3]]; Z = A & 4; HN = 16; cyc += 9; if (Z === 0) { PC = PC + 8 + ((M[PC + 7] << 24) >> 24); cyc++ } else PC = PC + 8 },
  () => { A = M[(M[PC + 1] | (M[PC + 2] << 8))]; Z = A; HN = 0; CY = 0; cyc += 7; if (Z === 0) { PC = PC + 6 + ((M[PC + 5] << 24) >> 24); cyc++ } else PC = PC + 6 },
  () => { var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; var a = (D << 8) | E; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (E === 255) { E = 0; D = (D + 1) & 255 } else E++; HN = C ^ (C - 1) | 512; C = Z = (C - 1) & 255; cyc += 9; if (Z !== 0) { var d = (M[PC + 5] << 24) >> 24, s = PC + 6; PC = s + d; cyc++; if (d < 0) loop(PC, s) } else PC = PC + 6 },
  () => { PC += 3; cyc += 3 },
  () => { var v = M[PC + 1], r = A + v; CY = r >> 8; A = r & 255; E = A; A = M[PC + 4]; var v = M[PC + 6], r = A + v + CY; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; PC += 7; cyc += 7 },
  () => { Z = A; HN = 0; CY = 0; cyc += 3; if (Z === 0) { PC = PC + 3 + ((M[PC + 2] << 24) >> 24); cyc++ } else PC = PC + 3 },
  () => { var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; A = Z = A & M[PC + 2]; HN = 16; CY = 0; PC += 3; cyc += 4 },
  () => { A = M[PC + 1]; cyc += 5; PC = PC + 4 + ((M[PC + 3] << 24) >> 24) },
  () => { A = M[65280 | M[PC + 1]]; var v = M[PC + 3], r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; cyc += 8; if (Z === 0) { var a = (M[PC + 5] | (M[PC + 6] << 8)), s = PC + 7; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = a; cyc += 3 } else PC = PC + 7 },
  () => { var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; C = A; PC += 2; cyc += 3 },
  () => { cyc += 0 + 1; A = rd(65280 | C); cyc -= 0 + 1; cyc += 2 + 1; A = rd(65280 | C); cyc -= 2 + 1; PC += 2; cyc += 4 },
  () => { Z = A; HN = 0; CY = 0; cyc += 4; if (Z !== 0) { var a = (M[PC + 2] | (M[PC + 3] << 8)), s = PC + 4; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = a; cyc += 3 } else PC = PC + 4 },
  () => { L = M[PC + 1]; H = M[PC + 2]; cyc += 6; PC = PC + 5 + ((M[PC + 4] << 24) >> 24) },
  () => { var v = A, r = A + v; A = r & 255; var v = A, r = A + v; A = r & 255; var v = A, r = A + v; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; PC += 3; cyc += 3 },
  () => { var v = M[PC + 1], r = A + v; CY = r >> 8; A = r & 255; E = A; A = M[PC + 4]; var v = M[PC + 6], r = A + v + CY; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; D = A; PC += 8; cyc += 8 },
  () => { A = M[(M[PC + 1] | (M[PC + 2] << 8))]; L = A; PC += 4; cyc += 5 },
  () => { A = M[65280 | M[PC + 1]]; B = A; A = M[65280 | M[PC + 4]]; PC += 5; cyc += 7 },
  () => { Z = A; HN = 0; CY = 0; cyc += 3; if (Z !== 0) { PC = PC + 3 + ((M[PC + 2] << 24) >> 24); cyc++ } else PC = PC + 3 },
  () => { var h = (H << 8) | L, v = (D << 8) | E, r = h + v; HN = ((h ^ v ^ r) >> 8) & 16; CY = r >> 16; H = (r >> 8) & 255; L = r & 255; var a = (H << 8) | L; E = (a < 57344 ? M[a] : rd(a)); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; var a = (H << 8) | L; D = (a < 57344 ? M[a] : rd(a)); PC += 4; cyc += 8 },
  () => { var v = M[PC + 1], r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; cyc += 5; if (CY === 0) { PC = (M[PC + 3] | (M[PC + 4] << 8)); cyc++ } else PC = PC + 5 },
  () => { var v = E; CY = v >> 7; var r = (v << 1) & 255; E = r; var v = D; var r = ((v << 1) & 255) | CY; CY = v >> 7; Z = r; HN = 0; D = r; PC += 4; cyc += 4 },
  () => { A = L; var v = M[PC + 2], r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; cyc += 5; if (CY === 0) { PC = PC + 5 + ((M[PC + 4] << 24) >> 24); cyc++ } else PC = PC + 5 },
  () => { B = (B + 1) & 255; HN = C ^ (C + 1); C = Z = (C + 1) & 255; PC += 2; cyc += 2 },
  () => { A = Z = A & M[PC + 1]; HN = 16; CY = 0; var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); PC += 3; cyc += 4 },
  () => { A = H; M[65280 | M[PC + 2]] = A; A = L; M[65280 | M[PC + 5]] = A; PC += 6; cyc += 8 },
  () => { var a = (H << 8) | L; var v = (a < 57344 ? M[a] : rd(a)), r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; A = Z = r & 255; if (L === 0) { L = 255; H = (H - 1) & 255 } else L--; PC += 2; cyc += 4 },
  () => { C = A; A = M[65280 | M[PC + 2]]; A = A ^ C; A = Z = A & C; HN = 16; CY = 0; PC += 5; cyc += 6 },
  () => { var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; HN = B ^ (B - 1) | 512; B = Z = (B - 1) & 255; cyc += 5; if (Z !== 0) { PC = PC + 4 + ((M[PC + 3] << 24) >> 24); cyc++ } else PC = PC + 4 },
  () => { var v = A; var r = (v >> 1) | (CY << 7); CY = v & 1; A = r; A = Z = A & M[PC + 3]; HN = 16; CY = 0; var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; var a = (B << 8) | C; A = (a < 57344 ? M[a] : rd(a)); PC += 6; cyc += 8 },
  () => { var v = M[PC + 1], r = A + v; A = r & 255; var v = M[PC + 3], r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; cyc += 6; if (CY === 0) { PC = PC + 6 + ((M[PC + 5] << 24) >> 24); cyc++ } else PC = PC + 6 },
  () => { HN = A ^ (A - 1) | 512; A = Z = (A - 1) & 255; M[(M[PC + 2] | (M[PC + 3] << 8))] = A; PC += 4; cyc += 5 },
  () => { M[65280 | M[PC + 1]] = A; if (E === 255) { E = 0; D = (D + 1) & 255 } else E++; var a = (D << 8) | E; A = (a < 57344 ? M[a] : rd(a)); PC += 4; cyc += 7 },
  () => { var h = (H << 8) | L, v = (B << 8) | C, r = h + v; HN = ((h ^ v ^ r) >> 8) & 16; CY = r >> 16; H = (r >> 8) & 255; L = r & 255; cyc += 5; PC = PC + 3 + ((M[PC + 2] << 24) >> 24) },
  () => { A = M[65280 | M[PC + 1]]; Z = A & 1; HN = 16; PC += 4; cyc += 5 },
  () => { var h = (H << 8) | L, v = (H << 8) | L, r = h + v; H = (r >> 8) & 255; L = r & 255; var h = (H << 8) | L, v = (D << 8) | E, r = h + v; HN = ((h ^ v ^ r) >> 8) & 16; CY = r >> 16; H = (r >> 8) & 255; L = r & 255; PC += 2; cyc += 4 },
  () => { var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = M[PC + 1]; else wr(a, M[PC + 1]); var h = (H << 8) | L, v = (B << 8) | C, r = h + v; HN = ((h ^ v ^ r) >> 8) & 16; CY = r >> 16; H = (r >> 8) & 255; L = r & 255; cyc += 8; PC = PC + 5 + ((M[PC + 4] << 24) >> 24) },
  () => { var a = (D << 8) | E; A = (a < 57344 ? M[a] : rd(a)); if (E === 255) { E = 0; D = (D + 1) & 255 } else E++; var v = A, r = A + v; A = r & 255; var v = A, r = A + v; A = r & 255; var v = A, r = A + v; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; PC += 5; cyc += 7 },
  () => { A = C; var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; A = M[PC + 3]; var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; PC += 5; cyc += 7 },
  () => { E = M[PC + 1]; D = M[PC + 2]; C = M[PC + 4]; B = M[PC + 5]; cyc += 12; var a = (M[PC + 7] | (M[PC + 8] << 8)), s = PC + 9; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = a },
  () => { B = (B + 1) & 255; HN = C ^ (C + 1); C = Z = (C + 1) & 255; cyc += 5; PC = PC + 4 + ((M[PC + 3] << 24) >> 24) },
  () => { var a = (D << 8) | E; A = (a < 57344 ? M[a] : rd(a)); M[65280 | M[PC + 2]] = A; if (E === 255) { E = 0; D = (D + 1) & 255 } else E++; var a = (D << 8) | E; A = (a < 57344 ? M[a] : rd(a)); PC += 5; cyc += 9 },
  () => { A = M[65280 | M[PC + 1]]; L = M[PC + 3]; H = M[PC + 4]; PC += 5; cyc += 6 },
  () => { L = (L + 1) & 255; HN = B ^ (B - 1) | 512; B = Z = (B - 1) & 255; cyc += 4; if (Z !== 0) { PC = PC + 4 + ((M[PC + 3] << 24) >> 24); cyc++ } else PC = PC + 4 },
  () => { var v = A, r = A + v; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; C = M[PC + 2]; B = M[PC + 3]; PC += 4; cyc += 4 },
  () => { var a = (D << 8) | E; A = (a < 57344 ? M[a] : rd(a)); M[65280 | M[PC + 2]] = A; if (E === 255) { E = 0; D = (D + 1) & 255 } else E++; var a = (D << 8) | E; A = (a < 57344 ? M[a] : rd(a)); M[65280 | M[PC + 6]] = A; A = M[65280 | M[PC + 8]]; PC += 9; cyc += 15 },
  () => { var a = (D << 8) | E; A = (a < 57344 ? M[a] : rd(a)); var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; PC += 2; cyc += 4 },
  () => { if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; A = M[65280 | M[PC + 2]]; M[65280 | M[PC + 4]] = A; PC += 5; cyc += 8 },
  () => { if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; A = M[65280 | M[PC + 2]]; M[65280 | M[PC + 4]] = A; var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); var v = M[PC + 7], r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; cyc += 14; if (Z === 0) { PC = PC + 10 + ((M[PC + 9] << 24) >> 24); cyc++ } else PC = PC + 10 },
  () => { var a = (H << 8) | L; H = (a < 57344 ? M[a] : rd(a)); cyc += 8; var a = (M[PC + 2] | (M[PC + 3] << 8)), s = PC + 4; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = a },
  () => { HN = B ^ (B - 1) | 512; B = Z = (B - 1) & 255; cyc += 3; if (Z === 0) { PC = PC + 3 + ((M[PC + 2] << 24) >> 24); cyc++ } else PC = PC + 3 },
  () => { A = Z = A | C; HN = 0; CY = 0; cyc += 5; var p = M[SP] | (M[SP + 1] << 8); SP = (SP + 2) & 65535; PC = p },
  () => { if (SP > 49153) { SP -= 2; M[SP + 1] = H; M[SP] = L } else pushSlow(H, L); if (SP > 49153) { SP -= 2; M[SP + 1] = D; M[SP] = E } else pushSlow(D, E); PC += 2; cyc += 8 },
  () => { A = M[PC + 1]; cyc += 4; if (Z === 0) { PC = PC + 4 + ((M[PC + 3] << 24) >> 24); cyc++ } else PC = PC + 4 },
  () => { A = M[65280 | M[PC + 1]]; var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; PC += 3; cyc += 5 },
  () => { C = A; A = M[(M[PC + 2] | (M[PC + 3] << 8))]; PC += 4; cyc += 5 },
  () => { L = A; H = M[PC + 2]; var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); var a = 65280 | M[PC + 5]; if (a > 65407 && a !== 65535) M[a] = A; else { cyc += 5 + 2; wr(a, A); cyc -= 5 + 2 }; PC += 6; cyc += 8 },
  () => { HN = B ^ (B - 1) | 512; B = Z = (B - 1) & 255; cyc += 4; if (Z !== 0) { PC = (M[PC + 2] | (M[PC + 3] << 8)); cyc++ } else PC = PC + 4 },
  () => { Z = A; HN = 0; CY = 0; cyc += 4; if (Z === 0) { PC = (M[PC + 2] | (M[PC + 3] << 8)); cyc++ } else PC = PC + 4 },
  () => { L = M[PC + 1]; cyc += 8; var a = (M[PC + 3] | (M[PC + 4] << 8)), s = PC + 5; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = a },
  () => { C = M[PC + 1]; B = M[PC + 2]; var h = (H << 8) | L, v = (B << 8) | C, r = h + v; HN = ((h ^ v ^ r) >> 8) & 16; CY = r >> 16; H = (r >> 8) & 255; L = r & 255; C = M[SP]; B = M[SP + 1]; SP = (SP + 2) & 65535; PC += 5; cyc += 8 },
  () => { var a = (H << 8) | L; var v = (a < 57344 ? M[a] : rd(a)); var r = (v >> 1) | (CY << 7); CY = v & 1; Z = r; HN = 0; if (a > 49151 && a < 57344) M[a] = r; else wr(a, r); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; PC += 3; cyc += 6 },
  () => { var f = M[SP]; A = M[SP + 1]; SP = (SP + 2) & 65535; Z = (f & 128) ^ 128; HN = ((f & 32) >> 1) | ((f & 64) << 3); CY = (f >> 4) & 1; cyc += 3 + 3; wr((M[PC + 2] | (M[PC + 3] << 8)), A); cyc -= 3 + 3; PC += 4; cyc += 7 },
  () => { CY = A >> 7; A = ((A << 1) & 255) | CY; CY = A >> 7; A = ((A << 1) & 255) | CY; Z = 1; HN = 0; PC += 2; cyc += 2 },
  () => { var a = (H << 8) | L; var v = (a < 57344 ? M[a] : rd(a)), r = A - v; A = r & 255; var v = M[PC + 2], r = A + v; A = r & 255; var v = M[PC + 4], r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; cyc += 8; if (CY === 0) { PC = PC + 7 + ((M[PC + 6] << 24) >> 24); cyc++ } else PC = PC + 7 },
  () => { A = C; M[65280 | M[PC + 2]] = A; A = M[PC + 4]; var a = 65280 | M[PC + 6]; if (a > 65407 && a !== 65535) M[a] = A; else { cyc += 6 + 2; wr(a, A); cyc -= 6 + 2 }; cyc += 13; var p = M[SP] | (M[SP + 1] << 8); SP = (SP + 2) & 65535; PC = p },
  () => { L = M[SP]; H = M[SP + 1]; SP = (SP + 2) & 65535; C = M[PC + 2]; B = M[PC + 3]; var h = (H << 8) | L, v = (B << 8) | C, r = h + v; HN = ((h ^ v ^ r) >> 8) & 16; CY = r >> 16; H = (r >> 8) & 255; L = r & 255; C = M[SP]; B = M[SP + 1]; SP = (SP + 2) & 65535; PC += 6; cyc += 11 },
  () => { if (SP > 49153) { SP -= 2; M[SP + 1] = B; M[SP] = C } else pushSlow(B, C); if (SP > 49153) { SP -= 2; M[SP + 1] = H; M[SP] = L } else pushSlow(H, L); A = L; M[(M[PC + 4] | (M[PC + 5] << 8))] = A; A = H; M[(M[PC + 8] | (M[PC + 9] << 8))] = A; PC += 10; cyc += 18 },
  () => { L = M[SP]; H = M[SP + 1]; SP = (SP + 2) & 65535; C = M[PC + 2]; B = M[PC + 3]; var h = (H << 8) | L, v = (B << 8) | C, r = h + v; CY = r >> 16; H = (r >> 8) & 255; L = r & 255; C = M[SP]; B = M[SP + 1]; SP = (SP + 2) & 65535; HN = B ^ (B - 1) | 512; B = Z = (B - 1) & 255; cyc += 15; if (Z !== 0) { PC = (M[PC + 8] | (M[PC + 9] << 8)); cyc++ } else PC = PC + 10 },
  () => { A = Z = A ^ D; HN = 0; CY = 0; cyc += 5; var s = PC + 2; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = 8 },
  () => { L = M[PC + 1]; H = M[PC + 2]; var a = (H << 8) | L; Z = (a < 57344 ? M[a] : rd(a)) & 1; HN = 16; PC += 5; cyc += 6 },
  () => { B = D; PC += 2; cyc += 2 },
  () => { var v = A; var r = v >> 1; A = r; var v = A; var r = v >> 1; A = r; var v = A; CY = v & 1; var r = v >> 1; Z = r; HN = 0; A = r; PC += 6; cyc += 6 },
  () => { var a = (D << 8) | E; A = (a < 57344 ? M[a] : rd(a)); var a = (H << 8) | L; A = Z = A & (a < 57344 ? M[a] : rd(a)); HN = 16; CY = 0; PC += 2; cyc += 4 },
  () => { var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); Z = A; HN = 0; CY = 0; cyc += 6; if (Z !== 0) { PC = (M[PC + 3] | (M[PC + 4] << 8)); cyc++ } else PC = PC + 5 },
  () => { if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); if (L === 0) { L = 255; H = (H - 1) & 255 } else L--; Z = A; HN = 0; CY = 0; cyc += 8; if (Z === 0) { PC = (M[PC + 4] | (M[PC + 5] << 8)); cyc++ } else PC = PC + 6 },
  () => { E = A; D = M[PC + 2]; var h = (H << 8) | L, v = (D << 8) | E, r = h + v; HN = ((h ^ v ^ r) >> 8) & 16; CY = r >> 16; H = (r >> 8) & 255; L = r & 255; var a = (H << 8) | L; E = (a < 57344 ? M[a] : rd(a)); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; var a = (H << 8) | L; D = (a < 57344 ? M[a] : rd(a)); PC += 7; cyc += 11 },
  () => { D = M[PC + 1]; E = M[PC + 3]; PC += 4; cyc += 4 },
  () => { L = E; HN = L ^ (L - 1) | 512; L = Z = (L - 1) & 255; PC += 2; cyc += 2 },
  () => { A = M[65280 | M[PC + 1]]; var v = M[PC + 3], r = A + v; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; PC += 4; cyc += 5 },
  () => { var a = (H << 8) | L; H = (a < 57344 ? M[a] : rd(a)); cyc += 9; var a = (M[PC + 3] | (M[PC + 4] << 8)), s = PC + 5; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = a },
  () => { A = M[(M[PC + 1] | (M[PC + 2] << 8))]; var v = M[PC + 4], r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; cyc += 9; if (Z === 0) { PC = (M[PC + 6] | (M[PC + 7] << 8)); cyc++ } else PC = PC + 8 },
  () => { M[65280 | M[PC + 1]] = A; A = M[PC + 3]; PC += 4; cyc += 5 },
  () => { if (L === 0) { L = 255; H = (H - 1) & 255 } else L--; var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); PC += 2; cyc += 4 },
  () => { var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); HN = A ^ (A + 1); A = Z = (A + 1) & 255; PC += 2; cyc += 3 },
  () => { var v = A, r = A + v; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; L = M[SP]; H = M[SP + 1]; SP = (SP + 2) & 65535; PC += 2; cyc += 4 },
  () => { A = M[65280 | M[PC + 1]]; Z = A & 8; HN = 16; PC += 4; cyc += 5 },
  () => { cyc += 0 + 3; A = rd((M[PC + 1] | (M[PC + 2] << 8))); cyc -= 0 + 3; M[(M[PC + 4] | (M[PC + 5] << 8))] = A; PC += 6; cyc += 8 },
  () => { M[65280 | M[PC + 1]] = A; cyc += 3 + 3; wr((M[PC + 3] | (M[PC + 4] << 8)), A); cyc -= 3 + 3; PC += 5; cyc += 7 },
  () => { var v = A; var r = (v >> 1) | (CY << 7); CY = v & 1; A = r; var v = A; var r = (v >> 1) | (CY << 7); CY = v & 1; A = r; A = Z = A & M[PC + 5]; HN = 16; CY = 0; var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; var a = (B << 8) | C; A = (a < 57344 ? M[a] : rd(a)); PC += 8; cyc += 10 },
  () => { A = Z = 0; HN = 0; CY = 0; var a = 65280 | M[PC + 2]; if (a > 65407 && a !== 65535) M[a] = A; else { cyc += 1 + 2; wr(a, A); cyc -= 1 + 2 }; PC += 3; cyc += 4 },
  () => { A = 0; var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; if (C === 0) { C = 255; B = (B - 1) & 255 } else C--; A = B; A = Z = A | C; HN = 0; CY = 0; cyc += 9; if (Z !== 0) { PC = PC + 7 + ((M[PC + 6] << 24) >> 24); cyc++ } else PC = PC + 7 },
  () => { M[65280 | M[PC + 1]] = A; cyc += 7; var p = M[SP] | (M[SP + 1] << 8); SP = (SP + 2) & 65535; PC = p },
  () => { H = B; cyc += 4; PC = PC + 3 + ((M[PC + 2] << 24) >> 24) },
  () => { var v = B; CY = v & 1; var r = v >> 1; B = r; var v = C; var r = (v >> 1) | (CY << 7); CY = v & 1; Z = r; HN = 0; C = r; PC += 4; cyc += 4 },
  () => { var a = (H << 8) | L; var v = (a < 57344 ? M[a] : rd(a)); var r = (v >> 1) | (CY << 7); CY = v & 1; if (a > 49151 && a < 57344) M[a] = r; else wr(a, r); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; HN = A ^ (A - 1) | 512; A = Z = (A - 1) & 255; cyc += 9; if (Z !== 0) { PC = PC + 6 + ((M[PC + 5] << 24) >> 24); cyc++ } else PC = PC + 6 },
  () => { var h = (H << 8) | L, v = (D << 8) | E, r = h + v; HN = ((h ^ v ^ r) >> 8) & 16; CY = r >> 16; H = (r >> 8) & 255; L = r & 255; var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); cyc += 8; var p = M[SP] | (M[SP + 1] << 8); SP = (SP + 2) & 65535; PC = p },
  () => { C = M[PC + 1]; B = M[PC + 2]; var v = M[PC + 4], r = A + v + CY; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; PC += 5; cyc += 5 },
  () => { var a = (H << 8) | L; L = (a < 57344 ? M[a] : rd(a)); H = M[PC + 2]; PC += 3; cyc += 4 },
  () => { A = M[65280 | M[PC + 1]]; HN = A ^ (A - 1) | 512; A = Z = (A - 1) & 255; M[65280 | M[PC + 4]] = A; PC += 5; cyc += 7 },
  () => { var v = L, r = A + v; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; L = A; cyc += 4; if (CY === 0) { PC = PC + 4 + ((M[PC + 3] << 24) >> 24); cyc++ } else PC = PC + 4 },
  () => { A = M[65280 | M[PC + 1]]; var a = (H << 8) | L; var v = (a < 57344 ? M[a] : rd(a)), r = A + v; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; var a = 65280 | M[PC + 4]; if (a > 65407 && a !== 65535) M[a] = A; else { cyc += 5 + 2; wr(a, A); cyc -= 5 + 2 }; PC += 5; cyc += 8 },
  () => { var v = A; CY = v & 1; var r = (v >> 1) | (CY << 7); A = r; var v = A; CY = v & 1; var r = (v >> 1) | (CY << 7); Z = r; HN = 0; A = r; PC += 4; cyc += 4 },
  () => { var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; var a = (D << 8) | E; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); E = (E + 1) & 255; var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; var a = (D << 8) | E; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); HN = E ^ (E + 1); E = Z = (E + 1) & 255; PC += 6; cyc += 10 },
  () => { A = M[65280 | M[PC + 1]]; var v = M[PC + 3], r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; A = Z = r & 255; PC += 4; cyc += 5 },
  () => { CY = A >> 7; A = ((A << 1) & 255) | CY; Z = 1; HN = 0; cyc += 4; if (CY !== 0) { var a = (M[PC + 2] | (M[PC + 3] << 8)), s = PC + 4; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = a; cyc += 3 } else PC = PC + 4 },
  () => { A = C; A = Z = A & M[PC + 2]; HN = 16; CY = 0; PC += 3; cyc += 3 },
  () => { var a = 65280 | M[PC + 1]; if (a > 65407) A = M[a]; else { cyc += 0 + 2; A = rd(a); cyc -= 0 + 2 }; cyc += 9; var a = (M[PC + 3] | (M[PC + 4] << 8)), s = PC + 5; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = a },
  () => { L = M[PC + 1]; H = M[PC + 2]; var a = (H << 8) | L; Z = (a < 57344 ? M[a] : rd(a)) & 1; HN = 16; cyc += 8; if (Z !== 0) { var p = M[SP] | (M[SP + 1] << 8); SP = (SP + 2) & 65535; PC = p; cyc += 3 } else PC = PC + 6 },
  () => { var f = (Z === 0 ? 128 : 0) | ((HN & 16) << 1) | ((HN & 512) >> 3) | (CY << 4); if (SP > 49153) { SP -= 2; M[SP + 1] = A; M[SP] = f } else pushSlow(A, f); if (SP > 49153) { SP -= 2; M[SP + 1] = H; M[SP] = L } else pushSlow(H, L); cyc += 14; var a = (M[PC + 3] | (M[PC + 4] << 8)), s = PC + 5; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = a },
  () => { var a = 65280 | M[PC + 1]; if (a > 65407) A = M[a]; else { cyc += 0 + 2; A = rd(a); cyc -= 0 + 2 }; L = M[PC + 3]; H = M[PC + 4]; var a = (H << 8) | L; Z = (a < 57344 ? M[a] : rd(a)) & 1; HN = 16; cyc += 11; if (Z !== 0) { var p = M[SP] | (M[SP + 1] << 8); SP = (SP + 2) & 65535; PC = p; cyc += 3 } else PC = PC + 8 },
  () => { D = A; var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; A = Z = A & M[PC + 3]; HN = 16; CY = 0; PC += 4; cyc += 5 },
  () => { if (SP > 49153) { SP -= 2; M[SP + 1] = B; M[SP] = C } else pushSlow(B, C); var a = (H << 8) | L; C = (a < 57344 ? M[a] : rd(a)); PC += 2; cyc += 6 },
  () => { var f = (Z === 0 ? 128 : 0) | ((HN & 16) << 1) | ((HN & 512) >> 3) | (CY << 4); if (SP > 49153) { SP -= 2; M[SP + 1] = A; M[SP] = f } else pushSlow(A, f); A = M[PC + 2]; cyc += 6 + 3; wr((M[PC + 4] | (M[PC + 5] << 8)), A); cyc -= 6 + 3; PC += 6; cyc += 10 },
  () => { var a = (D << 8) | E; A = (a < 57344 ? M[a] : rd(a)); Z = A; HN = 16; CY = 0; A = M[PC + 3]; cyc += 7; if (Z === 0) { PC = PC + 6 + ((M[PC + 5] << 24) >> 24); cyc++ } else PC = PC + 6 },
  () => { A = Z = A | M[PC + 1]; HN = 0; CY = 0; var a = 65280 | M[PC + 3]; if (a > 65407 && a !== 65535) M[a] = A; else { cyc += 2 + 2; wr(a, A); cyc -= 2 + 2 }; PC += 4; cyc += 5 },
  () => { HN = A ^ (A + 1); A = Z = (A + 1) & 255; L = A; H = M[PC + 3]; var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); var a = 65280 | M[PC + 6]; if (a > 65407 && a !== 65535) M[a] = A; else { cyc += 6 + 2; wr(a, A); cyc -= 6 + 2 }; PC += 7; cyc += 9 },
  () => { HN = A ^ (A + 1); A = Z = (A + 1) & 255; L = A; H = M[PC + 3]; var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); var a = 65280 | M[PC + 6]; if (a > 65407 && a !== 65535) M[a] = A; else { cyc += 6 + 2; wr(a, A); cyc -= 6 + 2 }; cyc += 13; var p = M[SP] | (M[SP + 1] << 8); SP = (SP + 2) & 65535; PC = p },
  () => { var v = B, r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; cyc += 3; if (CY === 0) { PC = PC + 3 + ((M[PC + 2] << 24) >> 24); cyc++ } else PC = PC + 3 },
  () => { A = M[(M[PC + 1] | (M[PC + 2] << 8))]; HN = A ^ (A + 1); A = Z = (A + 1) & 255; PC += 4; cyc += 5 },
  () => { A = M[(M[PC + 1] | (M[PC + 2] << 8))]; var v = M[PC + 4], r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; cyc += 8; if (Z !== 0) { PC = PC + 7 + ((M[PC + 6] << 24) >> 24); cyc++ } else PC = PC + 7 },
  () => { var a = (H << 8) | L; B = (a < 57344 ? M[a] : rd(a)); L = M[PC + 2]; cyc += 10; var a = (M[PC + 4] | (M[PC + 5] << 8)), s = PC + 6; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = a },
  () => { var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; PC += 3; cyc += 6 },
  () => { var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; var a = (H << 8) | L; var v = (a < 57344 ? M[a] : rd(a)), r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; A = Z = r & 255; if (L === 0) { L = 255; H = (H - 1) & 255 } else L--; PC += 5; cyc += 10 },
  () => { if (L === 0) { L = 255; H = (H - 1) & 255 } else L--; var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); var v = M[PC + 3], r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; cyc += 8; if (CY === 0) { PC = PC + 6 + ((M[PC + 5] << 24) >> 24); cyc++ } else PC = PC + 6 },
  () => { if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; HN = C ^ (C - 1) | 512; C = Z = (C - 1) & 255; cyc += 11; if (Z !== 0) { PC = PC + 7 + ((M[PC + 6] << 24) >> 24); cyc++ } else PC = PC + 7 },
  () => { var f = (Z === 0 ? 128 : 0) | ((HN & 16) << 1) | ((HN & 512) >> 3) | (CY << 4); if (SP > 49153) { SP -= 2; M[SP + 1] = A; M[SP] = f } else pushSlow(A, f); if (SP > 49153) { SP -= 2; M[SP + 1] = H; M[SP] = L } else pushSlow(H, L); var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; C = A; PC += 4; cyc += 11 },
  () => { L = M[SP]; H = M[SP + 1]; SP = (SP + 2) & 65535; if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; PC += 5; cyc += 11 },
  () => { var h = (H << 8) | L, v = (D << 8) | E, r = h + v; CY = r >> 16; H = (r >> 8) & 255; L = r & 255; HN = B ^ (B - 1) | 512; B = Z = (B - 1) & 255; cyc += 5; if (Z !== 0) { PC = PC + 4 + ((M[PC + 3] << 24) >> 24); cyc++ } else PC = PC + 4 },
  () => { A = M[65280 | M[PC + 1]]; var a = (H << 8) | L; var v = (a < 57344 ? M[a] : rd(a)), r = A - v; A = r & 255; var v = M[PC + 4], r = A + v; A = r & 255; var v = M[PC + 6], r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; cyc += 11; if (CY === 0) { PC = PC + 9 + ((M[PC + 8] << 24) >> 24); cyc++ } else PC = PC + 9 },
  () => { var v = C; var r = v >> 1; C = r; var v = C; CY = v & 1; var r = v >> 1; Z = r; HN = 0; C = r; PC += 4; cyc += 4 },
  () => { Z = A; HN = 16; CY = 0; cyc += 3; if (Z !== 0) { PC = PC + 3 + ((M[PC + 2] << 24) >> 24); cyc++ } else PC = PC + 3 },
  () => { var v = A, r = A + v; A = r & 255; var v = L, r = A + v; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; L = A; cyc += 5; if (CY === 0) { PC = PC + 5 + ((M[PC + 4] << 24) >> 24); cyc++ } else PC = PC + 5 },
  () => { var f = (Z === 0 ? 128 : 0) | ((HN & 16) << 1) | ((HN & 512) >> 3) | (CY << 4); if (SP > 49153) { SP -= 2; M[SP + 1] = A; M[SP] = f } else pushSlow(A, f); if (SP > 49153) { SP -= 2; M[SP + 1] = H; M[SP] = L } else pushSlow(H, L); A = M[65280 | M[PC + 3]]; L = M[PC + 5]; H = M[PC + 6]; PC += 7; cyc += 14 },
  () => { L = M[SP]; H = M[SP + 1]; SP = (SP + 2) & 65535; C = M[SP]; B = M[SP + 1]; SP = (SP + 2) & 65535; PC += 2; cyc += 6 },
  () => { if (SP > 49153) { SP -= 2; M[SP + 1] = B; M[SP] = C } else pushSlow(B, C); var a = (H << 8) | L; C = (a < 57344 ? M[a] : rd(a)); A = Z = 0; HN = 0; CY = 0; PC += 3; cyc += 7 },
  () => { if (SP > 49153) { SP -= 2; M[SP + 1] = B; M[SP] = C } else pushSlow(B, C); var a = (H << 8) | L; C = (a < 57344 ? M[a] : rd(a)); A = 0; CY = 0; var v = C; var r = (v >> 1) | (CY << 7); CY = v & 1; Z = r; HN = 0; C = r; cyc += 11; if (CY === 0) { PC = PC + 7 + ((M[PC + 6] << 24) >> 24); cyc++ } else PC = PC + 7 },
  () => { E = M[PC + 1]; D = M[PC + 2]; var h = (H << 8) | L, v = (D << 8) | E, r = h + v; H = (r >> 8) & 255; L = r & 255; var a = (H << 8) | L; var v = (a < 57344 ? M[a] : rd(a)), r = A + v; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; PC += 5; cyc += 7 },
  () => { E = M[PC + 1]; D = M[PC + 2]; var h = (H << 8) | L, v = (D << 8) | E, r = h + v; H = (r >> 8) & 255; L = r & 255; var a = (H << 8) | L; var v = (a < 57344 ? M[a] : rd(a)), r = A + v; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; cyc += 9; if (CY === 0) { PC = PC + 7 + ((M[PC + 6] << 24) >> 24); cyc++ } else PC = PC + 7 },
  () => { C = A; A = Z = A & M[PC + 2]; HN = 16; CY = 0; var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); PC += 4; cyc += 5 },
  () => { C = A; A = Z = A & M[PC + 2]; var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); E = M[PC + 5]; D = M[PC + 6]; var h = (H << 8) | L, v = (D << 8) | E, r = h + v; HN = ((h ^ v ^ r) >> 8) & 16; CY = r >> 16; H = (r >> 8) & 255; L = r & 255; PC += 8; cyc += 10 },
  () => { A = C; A = Z = A & M[PC + 2]; HN = 16; CY = 0; C = M[SP]; B = M[SP + 1]; SP = (SP + 2) & 65535; PC += 4; cyc += 6 },
  () => { A = C; A = A & M[PC + 2]; C = M[SP]; B = M[SP + 1]; SP = (SP + 2) & 65535; var v = C; var r = v >> 1; C = r; var v = C; CY = v & 1; var r = v >> 1; Z = r; HN = 0; C = r; PC += 8; cyc += 10 },
  () => { A = C; A = A & M[PC + 2]; C = M[SP]; B = M[SP + 1]; SP = (SP + 2) & 65535; var v = C; var r = v >> 1; C = r; var v = C; CY = v & 1; var r = v >> 1; Z = r; HN = 0; C = r; cyc += 12; if (CY !== 0) { PC = PC + 10 + ((M[PC + 9] << 24) >> 24); cyc++ } else PC = PC + 10 },
  () => { var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); var v = M[PC + 2], r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; cyc += 6; if (Z !== 0) { PC = PC + 5 + ((M[PC + 4] << 24) >> 24); cyc++ } else PC = PC + 5 },
  () => { D = M[PC + 1]; E = A; PC += 3; cyc += 3 },
  () => { var a = (D << 8) | E; A = (a < 57344 ? M[a] : rd(a)); var v = M[PC + 2], r = A + v; HN = A ^ v ^ r; CY = r >> 8; A = Z = r & 255; PC += 3; cyc += 4 },
  () => { var v = E; CY = v >> 7; var r = (v << 1) & 255; Z = r; HN = 0; E = r; cyc += 4; if (CY === 0) { PC = PC + 4 + ((M[PC + 3] << 24) >> 24); cyc++ } else PC = PC + 4 },
  () => { var v = B; CY = v & 1; var r = v >> 1; B = r; var v = C; var r = (v >> 1) | (CY << 7); CY = v & 1; C = r; HN = A ^ (A - 1) | 512; A = Z = (A - 1) & 255; cyc += 7; if (Z !== 0) { PC = PC + 7 + ((M[PC + 6] << 24) >> 24); cyc++ } else PC = PC + 7 },
  () => { var v = M[PC + 1], r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; PC += 3; cyc += 3 },
  () => { var a = 65280 | M[PC + 1]; if (a > 65407) A = M[a]; else { cyc += 0 + 2; A = rd(a); cyc -= 0 + 2 }; L = A; H = M[PC + 4]; PC += 5; cyc += 6 },
  () => { var a = 65280 | M[PC + 1]; if (a > 65407) A = M[a]; else { cyc += 0 + 2; A = rd(a); cyc -= 0 + 2 }; L = A; H = M[PC + 4]; var a = (H << 8) | L; A = (a < 57344 ? M[a] : rd(a)); var v = M[PC + 7], r = A - v; HN = A ^ v ^ r | 512; CY = r >>> 31; Z = r & 255; cyc += 12; if (Z === 0) { PC = PC + 10 + ((M[PC + 9] << 24) >> 24); cyc++ } else PC = PC + 10 },
  () => { var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); cyc += 6; var p = M[SP] | (M[SP + 1] << 8); SP = (SP + 2) & 65535; PC = p },
  () => { if (C === 255) { C = 0; B = (B + 1) & 255 } else C++; HN = E ^ (E - 1) | 512; E = Z = (E - 1) & 255; cyc += 5; if (Z !== 0) { PC = PC + 4 + ((M[PC + 3] << 24) >> 24); cyc++ } else PC = PC + 4 },
  () => { A = M[PC + 1]; L = M[PC + 3]; H = M[PC + 4]; PC += 5; cyc += 5 },
  () => { A = M[(M[PC + 1] | (M[PC + 2] << 8))]; Z = A; HN = 16; CY = 0; cyc += 7; if (Z === 0) { var p = M[SP] | (M[SP + 1] << 8); SP = (SP + 2) & 65535; PC = p; cyc += 3 } else PC = PC + 5 },
  () => { E = M[SP]; D = M[SP + 1]; SP = (SP + 2) & 65535; L = M[SP]; H = M[SP + 1]; SP = (SP + 2) & 65535; cyc += 10; var p = M[SP] | (M[SP + 1] << 8); SP = (SP + 2) & 65535; PC = p },
  () => { A = M[PC + 1]; cyc += 4; if (Z !== 0) { PC = PC + 4 + ((M[PC + 3] << 24) >> 24); cyc++ } else PC = PC + 4 },
  () => { A = M[65280 | M[PC + 1]]; cyc += 9; var a = (M[PC + 3] | (M[PC + 4] << 8)), s = PC + 5; if (SP > 49153) { SP -= 2; M[SP + 1] = s >> 8; M[SP] = s & 255 } else pushSlow(s >> 8, s & 255); PC = a },
  () => { A = M[PC + 1]; var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); PC += 3; cyc += 4 },
  () => { var f = (Z === 0 ? 128 : 0) | ((HN & 16) << 1) | ((HN & 512) >> 3) | (CY << 4); if (SP > 49153) { SP -= 2; M[SP + 1] = A; M[SP] = f } else pushSlow(A, f); var a = 65280 | M[PC + 2]; if (a > 65407) A = M[a]; else { cyc += 4 + 2; A = rd(a); cyc -= 4 + 2 }; A = Z = A & M[PC + 4]; HN = 16; CY = 0; cyc += 11; if (Z !== 0) { PC = PC + 7 + ((M[PC + 6] << 24) >> 24); cyc++ } else PC = PC + 7 },
  () => { var a = (H << 8) | L; if (a > 49151 && a < 57344) M[a] = A; else wr(a, A); if (L === 255) { L = 0; H = (H + 1) & 255 } else L++; if (E === 255) { E = 0; D = (D + 1) & 255 } else E++; A = M[65280 | M[PC + 3]]; PC += 4; cyc += 7 },
  mlBanco,
  mlPiso,
  mlLados,
  mlPorta,
  mlTeto,
  mlVez,
  mlJoga,
  mlMeio,
  mlCorre,
  mlBorda,
  mlCamera,
  mlMira,
  mlVeste,
  mlPoe,
  mlApaga,
  mlLimita,
  mlTraz,
  mlGuarda,
  mlEntra,
  mlCerebro,
  mlSalta,
  mlDesenho,
  mlVolta,
  mlNasce,
  mlQuadro,
  mlFim,
  mlControle,
  mlRelogio,
  mlPasso,
  mlGira,
  mlDescansa,
  mlAcorda,
  mlFase,
  mlDesce,
  mlTopo,
  mlLugar,
  mlTodos,
  mlVestiu,
  mlTiro,
  mlNada,
  mlVai,
  mlAcaba,
  toSom,
  toOuve,
  toDiv,
  toVezes,
  toGolpe,
  toPecas,
  toEnvio,
  toZera,
  toLimpa,
  toBarra,
  toSoma,
  toDobro,
  toPonteiro,
  toLonge,
  toVolta,
  toTamanho,
  toProximo,
  toLista,
  toPasso,
  toAcao,
  toEspera,
  toFicha,
  toDesenho,
  toEnche,
  toFaixa,
  toCopia,
  toQuadro,
  toMemoria,
  toComeco,
  toSolta,
  toOnda,
  toPausa,
  jgSom,
  t2Som,
  t2Ouve,
  tpSom,
  mlSom,
  blCabe,
  blPeca,
  t2Gira,
  t2Soma,
  t2Vezes,
  t2Peca,
  t2Cinco,
  t2Livre,
  t2Canto,
  tpVaga,
  tpLetra,
  tpTela,
  tpLista,
  taLimpa,
  taPeca,
  taCasas,
  taQueda,
  taLinha,
  taColuna,
  taDesenha,
  taCopia,
  mlVivos,
  mlMapa,
  mlConta,
  mlFila,
  mlEnvia,
  mlPeca,
  t2Bloco,
  t2Onde,
  t2Ficha,
  t2Digito,
  mlTiros,
  taSom,
  pecas,
  semSom,
  pkPecas,
  pkVez,
  pkPerto,
  pkNumero,
  pkVolta,
  pkLonge,
  pkDeLonge,
  pkSorte,
  pkBotoes,
  pkMenu,
  pkSeta,
  pkLetra,
  pkMusica,
  pkBloco,
  pkLinhas,
  pkEspera,
  pkFimA,
  pkFimB,
  pkFimC,
  pkFimD,
  pkRelogio,
  pkTeclas,
  pkVisivel,
  pkNome,
  pkGente,
  pkCerca,
  pkPika,
  pkEsbarra,
  pkCor,
  pkPacote,
  pkSabe,
  rbPecas,
  rbLonge,
  rbFimA,
  rbFimB,
  rbFimC,
  rbFimD
]
// Endereço fora da ROM: CODE devolve undefined, e a tabela atende por esse nome
F['undefined'] = decode

/** Roda até o próximo vblank (ou um quadro de tempo, com a tela desligada). Devolve os ciclos gastos. */
export function runFrame() {
  const from = cyc
  end = cyc + FR + (lcdOn ? 228 : 0)
  while (cyc < end) {
    if (eiDelay === 1) { eiDelay = 0; F[IDX[M[PC]]](); IME = 1 }
    interrupts()
    limit = evVid < evTimer ? evVid : evTimer
    if (limit > end) limit = end
    if (limit > evSer) limit = evSer
    if (halted === 1 || asleep === 1) { if (cyc < limit) cyc = limit }
    else if (odd === 1) oddStep()
    else if (code === null) while (cyc < limit) { const k = CODE[PC]; stat.calls++; stat.work += W[k === undefined ? IDX[M[PC]] : k]; F[k]() }
    else while (cyc < limit) { const k = PC < 16384 ? CODE[PC] : code[PC - 16384]; stat.calls++; stat.work += W[k === undefined ? IDX[M[PC]] : k]; F[k]() }
    while (cyc >= evVid) vidEvent()
    while (cyc >= evTimer) { M[0xff05] = M[0xff06]; M[0xff0f] |= 4; tBase = evTimer; timerPlan() }
    if (cyc >= evSer) { evSer = NEVER; M[0xff01] = 255; M[0xff02] &= 127; M[0xff0f] |= 8 }
  }
  const used = cyc - from
  if (cyc > 0x10000000) {
    // contadores pequenos: inteiros de 31 bits são o caso rápido
    const k = cyc & ~0xffff
    cyc -= k; fs -= k; tBase -= k; divBase -= k
    if (evTimer !== NEVER) evTimer -= k
    if (evSer !== NEVER) evSer -= k
    napEnd = 0
    if (evVid !== NEVER) evVid -= k
  }
  return used
}
export function setSerial(cb) { onSerial = cb }
/** Vai e volta entre dois bancos, para medir quanto custa uma troca. Termina no mesmo banco. Devolve quantas trocas fez. */
export function flipBanks(n) {
  if (nbanks < 3 || slots.length < 2) return 0
  const b = bank, o = slots[0].bank === b ? slots[1].bank : slots[0].bank
  for (let i = 0; i < n; i++) { setBank(o); setBank(b) }
  return n * 2
}

/**
 * first: os primeiros 32 KB. banks e fetch: quantos bancos de 16 KB o jogo tem e como ler um
 * deles, fetch(banco, destino). max: quantos bancos manter na memória ao mesmo tempo.
 */
export function load(first, banks, fetch, max) {
  M.fill(0)
  KIND.clear()
  M.set(first.length > 0x8000 ? first.subarray(0, 0x8000) : first, 0)
  const t = first[0x147], r = first[0x149]
  mbc = t === 0 ? 0 : t <= 3 ? 1 : t === 5 || t === 6 ? 2 : t >= 0x0f && t <= 0x13 ? 3 : t >= 0x19 && t <= 0x1e ? 5 : 0
  battery = t === 3 || t === 6 || t === 9 || t === 0x0f || t === 0x10 || t === 0x13 || t === 0x1b || t === 0x1e
  ramBanks = r === 3 ? 4 : r === 4 ? 16 : r === 5 ? 8 : 1; ramBank = 0
  ramStore = ramBanks > 1 ? new Uint8Array(ramBanks << 13) : null
  bank = 1; bankHi = 0
  nbanks = banks || first.length >> 14; fetchBank = fetch || ((b, into) => into.set(first.subarray(b << 14, (b + 1) << 14)))
  slots = []; tables = []; PKAT = []; code = null; clock = 0; most = max || 8
  { const n = nbanks > 2 ? 0x4000 : 0x8000; if (CODE.length === n) CODE.fill(0); else { CODE = VOID; CODE = new Uint16Array(n) } }
  stat.swaps = stat.reads = stat.slots = 0
  if (nbanks > 2) {
    slotOf = new Int16Array(nbanks).fill(-1)
    const s = { data: M.slice(0x4000, 0x8000), code: new Uint16Array(0x4000), bank: 1, used: 0 }
    slots.push(s); slotOf[1] = 0; code = s.code; stat.slots = 1
  }
  A = 1; Z = 0; HN = 16; CY = 1; B = 0; C = 0x13; D = 0; E = 0xd8; H = 1; L = 0x4d; SP = 0xfffe; PC = 0x100
  IME = eiDelay = halted = asleep = odd = 0
  cyc = divBase = tBase = fs = vpos = 0; tStep = 0; evTimer = evSer = NEVER; napEnd = 0
  lcdOn = 1; keys = 0; frames = 0
  M[0xff00] = 0xcf; M[0xff40] = 0x91; M[0xff47] = 0xfc; M[0xff0f] = 1; M[0xff07] = 0xf8; M[0xff02] = 0x7e
  V.mapN = V.tileN = 0; V.oam = 1; mapD.fill(0); tileD.fill(0)
  tint.use = tint.n = 0; tint.table = tint.maps = null; tint.fixed = 0; tint.ids.fill(16); tint.area.fill(0)
  firstSeg(); plan(); cuts()
}
/** Memória salva do cartucho (progresso), ou null se o jogo não salva. */
export function getSave() {
  if (!battery) return null
  if (ramStore === null) return M.slice(0xa000, 0xc000)
  ramStore.set(M.subarray(0xa000, 0xc000), ramBank << 13)
  return ramStore.slice()
}
export function setSave(u) {
  if (!battery || !u) return
  if (ramStore === null) M.set(u.subarray(0, 0x2000), 0xa000)
  else { ramStore.set(u.subarray(0, ramStore.length)); M.set(ramStore.subarray(0, 0x2000), 0xa000) }
}
/** Solta a memória do jogo. Depois disso só load() pode ser chamado. */
export function unload() { slots = []; tables = []; code = null; CODE = VOID; ramStore = fetchBank = null }
/** Assinatura da memória, para conferir se o relógio chegou ao mesmo ponto que o PC. */
export function hash() { let h = 0; for (let i = 0x8000; i < 0xe000; i += 3) h = (h * 31 + M[i]) | 0; return h }
