// Atalhos: rotinas de jogos específicos que gastam muito, reescritas à mão como uma função só.
//
// Nenhum byte de jogo mora aqui, só somas de conferência: se o arquivo da pessoa tiver exatamente
// aquela rotina, o atalho vale; se não, o jogo roda do jeito normal. O resultado (memória, registradores e tempo) é igual ao da rotina original,
// menos o som, que o app não tem. tools/test-atalhos.mjs e test-pokemon.mjs comparam os dois com o seu arquivo.
import { CODIGO as JOGOS, FUNCOES as MAIS } from './atalhos-jogos.mjs'
export const FUNCOES = [...MAIS, 'pecas', 'semSom', 'pkPecas', 'pkVez', 'pkPerto', 'pkNumero', 'pkVolta', 'pkLonge', 'pkDeLonge', 'pkSorte', 'pkBotoes', 'pkMenu', 'pkSeta', 'pkLetra', 'pkMusica', 'pkBloco', 'pkLinhas', 'pkEspera', 'pkFimA', 'pkFimB', 'pkFimC', 'pkFimD', 'pkRelogio', 'pkTeclas', 'pkVisivel', 'pkNome', 'pkGente', 'pkCerca', 'pkPika', 'pkEsbarra', 'pkCor', 'pkPacote', 'pkSabe', 'rbPecas', 'rbLonge', 'rbFimA', 'rbFimB', 'rbFimC', 'rbFimD']

export const CODIGO = JOGOS + `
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
    CODE[P0] = CODE[P1] = CUT_pecas
    stat.cuts++
    break
  }
  // Som: só nos jogos em que foi conferido que nada fora da rotina depende dela (soma do título)
  if (nbanks > 2 || SILENT.indexOf(sum(0x134, 15, [])) < 0 || M[0x7ff0] !== 0xc3) return
  let t = M[0x7ff1] | (M[0x7ff2] << 8)
  if (M[t] === 0xf5) t += 4 // guarda os registradores antes de começar
  if (M[t] !== 0xfa || M[t + 1] !== 0x7f || M[t + 2] !== 0xdf || M[t + 3] !== 0xfe) return
  CODE[0x7ff0] = CUT_semSom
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
  /*W:30*/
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
  /*W:60 + n * 38*/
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
    [0, 0x1b9, CUT_pkBotoes, 0, 0xc21, CUT_pkBloco, 0, 0x381e, CUT_pkMenu, 0, 0x38eb, CUT_pkLetra, 0, 0x3bf1, CUT_pkSeta, 0, 0x3e6d, CUT_pkSorte, 0, 0x3e84, CUT_pkLonge, 0, 0x3e90, CUT_pkDeLonge, 0, 0x3eb4, CUT_pkNumero, 0, 0x3ed2, CUT_pkVolta, 1, 0x499b, CUT_pkPecas, 1, 0x4bbc, CUT_pkVez, 1, 0x4c29, CUT_pkPerto, 2, 0x509f, CUT_pkMusica, 0, 0x1b72, CUT_pkLinhas, 0, 0x385f, CUT_pkEspera, 0, 0x3ac6, CUT_pkEspera, 0, 0x1de5, CUT_pkFimA, 0, 0x1e09, CUT_pkFimB, 0, 0x1e2e, CUT_pkFimC, 0, 0x1e51, CUT_pkFimD, 0, 0x1ef5, CUT_pkRelogio, 0, 0x1c8, CUT_pkTeclas, 1, 0x503f, CUT_pkVisivel, 0x3f, 0x4de2, CUT_pkNome, 1, 0x4bc6, CUT_pkGente, 1, 0x4bf7, CUT_pkCerca, 0x3f, 0x4d25, CUT_pkPika, 0, 0x9bb, CUT_pkEsbarra, 0, 0x3e05, CUT_pkCor, 0x1c, 0x61bf, CUT_pkPacote, 0x1e, 0x5f1f, CUT_pkSabe, 0x1e, 0x5f57, CUT_pkSabe, 0x3e, 0x59b1, CUT_pkSabe, 0x3e, 0x5a26, CUT_pkSabe],
  ],
  [
    [0, 0x15f, 79, 0, 0xba7, 42, 0, 0xf1d, 48, 0, 0x1d01, 4, 0, 0x1d9e, 71, 0, 0x1e02, 4, 0, 0x1e5e, 4, 0, 0x1ebe, 12, 0, 0x2024, 139, 0, 0x28cb, 17, 0, 0x35d6, 22, 0, 0x3831, 102, 0, 0x38d3, 64, 0, 0x3ad9, 40, 0, 0x3c04, 56, 0, 0x3e5c, 56, 1, 0x4b0f, 222, 1, 0x4c34, 349, 1, 0x4ed1, 58, 1, 0x5057, 40, 1, 0x50dc, 146, 1, 0x5207, 40, 1, 0x5a5f, 22, 2, 0x5103, 205, 3, 0x4000, 60, 3, 0x71a6, 127, 4, 0x7a8f, 17, 6, 0x4dee, 109, 8, 0x5879, 205, 0x13, 0x7e49, 48, 0x1f, 0x5177, 205],
    [4180065148, 491227551], [0x13, 0x7e79],
    [0, 0x19a, CUT_pkBotoes, 0, 0xf1d, CUT_pkBloco, 0, 0x3831, CUT_pkMenu, 0, 0x38f6, CUT_pkLetra, 0, 0x3c04, CUT_pkSeta, 0, 0x3e5c, CUT_pkSorte, 0, 0x35d6, CUT_rbLonge, 0, 0x35e4, CUT_pkDeLonge, 0, 0x3e6d, CUT_pkNumero, 0, 0x3e8d, CUT_pkVolta, 1, 0x4b0f, CUT_rbPecas, 1, 0x4c39, CUT_pkVez, 1, 0x4ca5, CUT_pkPerto, 2, 0x5105, CUT_pkMusica, 8, 0x587b, CUT_pkMusica, 0x1f, 0x5179, CUT_pkMusica, 0, 0x1d9e, CUT_pkLinhas, 0, 0x3872, CUT_pkEspera, 0, 0x3ad9, CUT_pkEspera, 0, 0x2024, CUT_rbFimA, 0, 0x2042, CUT_rbFimB, 0, 0x2061, CUT_rbFimC, 0, 0x2094, CUT_rbFimD, 1, 0x50dc, CUT_pkVisivel, 1, 0x4c43, CUT_pkGente, 1, 0x4c70, CUT_pkCerca, 0, 0xba7, CUT_pkEsbarra, 0, 0x3def, CUT_pkCor, 0x1c, 0x5feb, CUT_pkPacote],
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
  /*W:90 + 11 * 16 + parts * 95*/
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
  /*W:40 + n * 24*/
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
  /*W:44 + n * 26*/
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
  /*W:130*/
}
/** Volta dela, com o banco de antes. */
function pkVolta() {
  if (near(30)) return F[choose(PC)]()
  var f = M[SP]
  A = M[SP + 1]; Z = f & 128 ? 0 : 1; HN = ((f & 32) >> 1) | ((f & 64) << 3); CY = (f >> 4) & 1
  SP = (SP + 2) & 65535
  M[0xffb8] = A; wrMbc(0x2000, A); cyc += RB ? 14 : 24; back()
  /*W:60*/
}
/** Chama uma rotina de outro banco e volta. */
function pkLonge() {
  if (near(30)) return F[choose(PC)]()
  put(M[0xffb8], flags())
  A = M[0xffb8] = B; wrMbc(0x2000, B)
  put(0x3e, 0x90)
  PC = (H << 8) | L; cyc += 22
  /*W:60*/
}
function pkDeLonge() {
  if (near(30)) return F[choose(PC)]()
  C = M[SP]; A = B = M[SP + 1]; SP = (SP + 2) & 65535
  M[0xffb8] = A; wrMbc(0x2000, A); cyc += 15; back()
  /*W:44*/
}
/** Sorteio: mistura o relógio interno do aparelho em dois números. */
function pkSorte() {
  if (near(110)) return F[choose(PC)]()
  var r = M[0xffd3] + (((cyc + RB + 47 - divBase) >> 6) & 255) + CY, a = M[0xffd4], v = ((cyc + RB + 58 - divBase) >> 6) & 255
  A = M[0xffd3] = r & 255; r = a - v - (r >> 8)
  M[0xffd4] = Z = r & 255; HN = a ^ v ^ r | 512; CY = r >>> 31
  wrMbc(0x2000, M[0xffb8]); cyc += RB + 102; back()
  /*W:70*/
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
  /*W:110*/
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
  /*W:190*/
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
  /*W:70*/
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
  /*W:170*/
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
  /*W:50 + n * 60*/
}
/** Desenha um bloco de 4 por 4 do mapa. */
function pkBloco() {
  var d = (H << 8) | L, s = ((M[0xd52b + W1] | (M[0xd52c + W1] << 8)) + (C << 4)) & 65535, i = 0
  if (near(200) || d < 0xc000 || d > 0xdf00) return F[choose(PC)]()
  for (; i < 4; i++) { M[d] = M[s]; M[d + 1] = M[s + 1]; M[d + 2] = M[s + 2]; M[d + 3] = M[s + 3]; d += 24; s += 4 }
  A = M[s - 1]; B = C >> 4; C = Z = CY = 0; HN = 513
  H = d >> 8; L = d & 255; D = (s >> 8) & 255; E = s & 255; cyc += 197; back()
  /*W:210*/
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
  /*W:60 + w*/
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
  /*W:150*/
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
  /*W:150*/
}
function pkFimB() {
  var p = cyc - fs, w = M[0xffd7], t = 260
  if (IME === 1 || lcdOn === 0 || p < VB || p > FR - 100 || (M[0xffc1] | M[0xffd0] | M[0xffc6] | M[0xffcb]) !== 0 || M[0xff81] !== 0xc3 || M[0xff85] !== 40 || M[0xff89] !== 0xc9) return F[choose(PC)]()
  if (w !== 0) { p = M[0xffd8] + 1; if (p > 0x13) return F[choose(PC)](); M[0xffd8] = p; t += 18 }
  wrIo(0xff46, 0xc3)
  A = M[0xffb8] = 1; wrMbc(0x2000, 1); Z = 0; HN = 512; CY = w !== 0 ? 1 : 0; cyc += t; PC = 0x1e22
  /*W:110*/
}
function pkFimC() {
  var a = M[0xffd5], t = 97
  if (IME === 1 || M[0xcfc6] !== 0 || M[0xd082] > 127) return F[choose(PC)]()
  if (M[0xffd6] !== 0) { M[0xffd6] = 0; t += 3 }
  if (a !== 0) { M[0xffd5] = a - 1; t += 3 }
  if ((M[0xd72b] & 2) === 0) { M[0xff24] = 0x77; t += 6 }
  A = M[0xffb8] = 2; wrMbc(0x2000, 2); cyc += t; PC = 0x1e4e
  /*W:90*/
}
function pkFimD() {
  var s = SP, f = 0
  if (IME === 1 || M[0xd499] & 1) return F[choose(PC)]()
  M[0xffb8] = M[0xd121]; wrMbc(0x2000, M[0xd121]); M[0xff4f] = M[s + 1]
  L = M[s + 2]; H = M[s + 3]; E = M[s + 4]; D = M[s + 5]; C = M[s + 6]; B = M[s + 7]; f = M[s + 8]; A = M[s + 9]
  Z = f & 128 ? 0 : 1; HN = ((f & 32) >> 1) | ((f & 64) << 3); CY = (f >> 4) & 1
  PC = M[s + 10] | (M[s + 11] << 8); SP = (s + 12) & 65535; IME = 1; limit = 0; cyc += 50
  /*W:150*/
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
  /*W:80*/
}
/** Lê os botões do aparelho. */
function pkTeclas() {
  if (near(120) || M[0xfff8] !== 0) return F[choose(PC)]()
  B = (keys & 15) << 4; M[0xfff5] = B | (keys >> 4); M[0xff00] = 0xff
  A = M[0xffb8]; wrMbc(0x2000, A); cyc += 112; back()
  /*W:70*/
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
  /*W:300 + w * 16*/
  return t
}
function pkVisivel() {
  if (near(640)) return F[choose(PC)]()
  cyc += pkVer(); back()
  /*W:30*/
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
  /*W:130*/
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
  /*W:180*/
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
  /*W:120*/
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
  /*W:200*/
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
  /*W:60 + n * 26*/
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
  /*W:10*/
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
  /*W:10*/
}
/** Ou manda um pacote direto, em poucas telas. */
function pkPacote() {
  if (tint.use === 1) pkLePacote((H << 8) | L)
  A = M[(H << 8) | L]; PC++; cyc += 2
  /*W:10*/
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
  /*W:90 + 11 * 16 + parts * 85*/
}
/** Red e Blue: chama uma rotina de outro banco. */
function rbLonge() {
  if (near(30)) return F[choose(PC)]()
  put(M[0xffb8], flags())
  A = M[0xffb8] = B; wrMbc(0x2000, B)
  B = 0x35; C = 0xe4; put(B, C)
  PC = (H << 8) | L; cyc += 23
  /*W:60*/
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
  /*W:130*/
}
function rbFimB() {
  var p = 0, w = M[0xffd7], t = 260
  if (IME === 1 || (M[0xffc1] | M[0xffd0] | M[0xffc6] | M[0xffcb]) !== 0 || M[0xff81] !== 0xc3 || M[0xff85] !== 40 || M[0xff89] !== 0xc9) return F[choose(PC)]()
  if (w !== 0) { p = M[0xffd8] + 1; if (p > 0x13) return F[choose(PC)](); M[0xffd8] = p; t += 11 }
  wrIo(0xff46, 0xc3)
  A = M[0xffb8] = 1; wrMbc(0x2000, 1); Z = 0; HN = 512; CY = w !== 0 ? 1 : 0; cyc += t; PC = 0x205b
  /*W:110*/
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
  /*W:100*/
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
  /*W:200*/
}
`
