// Atalhos de jogos com vários bancos: Tetris Blast (bl), Tetris 2 (t2), Tetris Plus (tp), Tetris Attack (ta), Super Mario Land 2 (ml) e
// Battle Arena Toshinden (to).
//
// Mesma regra de tools/atalhos.mjs: aqui só há somas de conferência e contas escritas à mão, nenhum byte de jogo. Cada
// função faz de uma vez uma rotina que gasta muito, com o mesmo resultado na memória e o mesmo tempo. Se o arquivo da
// pessoa não tiver exatamente aqueles trechos, o jogo roda do jeito normal. tools/test-jogos.mjs confere cada chamada.
//
// Som: o app não toca nada, então a rotina de som é só gasto. Ela é pulada quando foi conferido, no arquivo inteiro, que
// nada fora dela lê o que ela guarda (Blast, Plus, Attack). No Mario Land 2 só resta o que o jogo consulta: o pedido atendido e a
// música atual. No Tetris 2 três telas esperam a música acabar, e só nelas o som roda de verdade.
import { CODIGO as MARIO, FUNCOES as DOMARIO } from './atalhos-mario.mjs'
import { CODIGO as TOSH, FUNCOES as DOTOSH } from './atalhos-toshinden.mjs'
export const FUNCOES = [...DOMARIO, ...DOTOSH, 'jgSom', 't2Som', 't2Ouve', 'tpSom', 'mlSom', 'blCabe', 'blPeca', 't2Gira', 't2Soma', 't2Vezes', 't2Peca', 't2Cinco', 't2Livre', 't2Canto', 'tpVaga', 'tpLetra', 'tpTela', 'tpLista', 'taLimpa', 'taPeca', 'taCasas', 'taQueda', 'taLinha', 'taColuna', 'taDesenha', 'taCopia', 'mlVivos', 'mlMapa', 'mlConta', 'mlFila', 'mlEnvia', 'mlPeca', 't2Bloco', 't2Onde', 't2Ficha', 't2Digito', 'mlTiros', 'taSom']

export const CODIGO = MARIO + TOSH + `
// ───── Tetris Blast, Tetris 2, Tetris Plus, Tetris Attack e Super Mario Land 2 ─────
let SOM = 0, EAR = 0 // tempo médio da rotina de som pulada; quadros em que ela ainda precisa rodar
/** De cada jogo: soma do título, trechos que precisam ser idênticos, somas deles (só o banco 0, tudo), tempo do som e onde entra cada função. */
const GAMES = [
  [944360783, [0, 0x134, 0x1c, 0, 0x20, 2, 0, 0x6b, 9, 0, 0x10ef, 0x10, 0, 0x1573, 0xb1, 1, 0x488b, 0x55, 1, 0x4900, 0x4c], [1820414112, 1546563030], 3000, [0, 0x1573, CUT_jgSom, 1, 0x488b, CUT_blPeca, 1, 0x4900, CUT_blCabe], 'bl'],
  [3037701177, [0, 0x134, 0x1c, 0, 0x1bd, 0xc, 0, 0x20, 7, 0, 0x5b3, 0x26, 0, 0x610, 0x4c, 0, 0x694, 0xc5, 0, 0x7a3, 0x1b, 0, 0xa77, 0x43, 0, 0x1a68, 0x60, 0, 0x2efc, 0x17, 0, 0x2e79, 0x30, 0, 0x2fa4, 0x16, 0, 0x3011, 0x46, 1, 0x5d8e, 5, 1, 0x6d09, 5, 2, 0x4c06, 0x5b, 2, 0x7160, 0x30, 2, 0x72a5, 0x22], [2372815281, 837928606], 3000, [0, 0x7a3, CUT_t2Onde, 0, 0x2e79, CUT_t2Digito, 2, 0x7160, CUT_t2Bloco, 2, 0x72a5, CUT_t2Ficha, 0, 0x20, CUT_t2Soma, 0, 0x1bd, CUT_t2Gira, 0, 0x5b3, CUT_t2Peca, 0, 0x5bb, CUT_t2Peca, 0, 0x610, CUT_t2Cinco, 0, 0x636, CUT_t2Cinco, 0, 0x694, CUT_t2Canto, 0, 0x6b1, CUT_t2Canto, 0, 0x6ce, CUT_t2Canto, 0, 0x6eb, CUT_t2Canto, 0, 0x708, CUT_t2Livre, 0, 0x1a68, CUT_t2Som, 0, 0x3011, CUT_t2Vezes, 1, 0x5d8e, CUT_t2Ouve, 1, 0x6d09, CUT_t2Ouve, 2, 0x4c06, CUT_t2Ouve, 2, 0x4c29, CUT_t2Ouve, 2, 0x4c40, CUT_t2Ouve, 2, 0x4c52, CUT_t2Ouve], 't2'],
  [143982273, [0, 0x134, 0x1c, 0, 0x1b78, 0x12, 0, 0x1e22, 0x19, 1, 0x5211, 9, 1, 0x544a, 9, 1, 0x769b, 0x20, 3, 0x4000, 0x40], [833192674, 4107534164], 900, [0, 0x1b78, CUT_tpLista, 0, 0x1e22, CUT_tpVaga, 1, 0x5211, CUT_tpTela, 1, 0x769b, CUT_tpLetra, 3, 0x4000, CUT_tpSom], 'tp'],
  [2533508719, [0, 0x134, 0x1c, 0, 0x4a4, 0x46, 0, 0x1500, 0x7b, 1, 0x40cb, 0xb, 1, 0x4105, 0xf, 1, 0x412e, 0xe, 1, 0x43df, 0x96, 1, 0x470d, 0x28, 1, 0x478e, 0x2c, 1, 0x4e7c, 0x5d, 1, 0x5b34, 0x5f], [1770215403, 2587121963], 900, [0, 0x4a4, CUT_taPeca, 0, 0x4b5, CUT_taPeca, 0, 0x4dd, CUT_taLimpa, 0, 0x1500, CUT_taSom, 1, 0x40cd, CUT_taCasas, 1, 0x43e1, CUT_taQueda, 1, 0x478f, CUT_taLinha, 1, 0x470e, CUT_taColuna, 1, 0x4e7e, CUT_taDesenha, 1, 0x5b34, CUT_taCopia], 'ta'],
  [516295325, [0, 0x134, 0x1c, 0, 0x28, 0xc, 0, 0x154, 0x91, 0, 0x264, 0x3b, 0, 0x2ad, 3, 0, 0x2ff, 0x1d, 0, 0x5d8, 0x90, 0, 0x76e, 0x70, 0, 0x87c, 0x52b, 0, 0xf74, 0x8b, 0, 0x1093, 0x5c, 0, 0x118c, 5, 0, 0x12a2, 0xdf, 0, 0x1401, 0x3f, 0, 0x14a9, 0x110, 0, 0x160d, 0x2f, 0, 0x16b1, 1, 0, 0x16cf, 0xf9, 0, 0x181f, 0x93, 0, 0x1c02, 0x176, 0, 0x1d78, 9, 0, 0x1da7, 1, 0, 0x1e01, 0x33, 0, 0x1e3e, 0xba, 0, 0x1efd, 0x57, 0, 0x1fd5, 0x3a, 0, 0x2065, 0x1b, 0, 0x208c, 0xe, 0, 0x20a7, 0xb, 0, 0x21f1, 0x14, 0, 0x2741, 5, 0, 0x2a5b, 0xb, 0, 0x2c64, 0xb, 0, 0x2c85, 0xb, 0, 0x2d02, 0x16, 0, 0x2d80, 0x34, 0, 0x2ee0, 0x95, 0, 0x3080, 0x1b, 0, 0x31a2, 5, 0, 0x3252, 0x12, 0, 0x32c4, 5, 0, 0x331f, 0x12, 0, 0x3454, 5, 0, 0x387e, 0x55, 0, 0x3a50, 0x14, 0, 0x3a8c, 0x14, 0, 0x3c80, 0x14, 0, 0x3caa, 7, 1, 0x5297, 0x6b, 1, 0x530d, 0x216, 1, 0x5997, 0xb, 1, 0x59df, 0xc, 1, 0x5d25, 0x25, 1, 0x5d6a, 0x1a, 1, 0x5e12, 6, 1, 0x6485, 5, 2, 0x4000, 0x18d, 2, 0x418d, 0xb3, 2, 0x426d, 0x18, 2, 0x428f, 0x18, 2, 0x42d5, 0x43, 2, 0x45aa, 4, 2, 0x4c31, 0x47, 3, 0x4000, 0xb1, 4, 0x4030, 0x4d, 22, 0x4000, 0x40], [192856780, 2887741665], 900, [0, 0x28, CUT_mlSalta, 0, 0x264, CUT_mlGira, 0, 0x27c, CUT_mlDescansa, 0, 0x300, CUT_mlAcorda, 0, 0x5d8, CUT_mlFase, 0, 0x612, CUT_mlPasso, 0, 0x621, CUT_mlPasso, 0, 0x63c, CUT_mlPasso, 0, 0xf87, CUT_mlDesce, 0, 0x1e01, CUT_mlTopo, 0, 0x1f32, CUT_mlLugar, 0, 0x2d80, CUT_mlTodos, 0, 0x154, CUT_mlQuadro, 0, 0x1cf, CUT_mlFim, 0, 0x5ea, CUT_mlVez, 0, 0x87c, CUT_mlBorda, 0, 0x9c1, CUT_mlFila, 0, 0xa8d, CUT_mlFila, 0, 0xb01, CUT_mlEnvia, 0, 0xb2d, CUT_mlCamera, 0, 0xf74, CUT_mlJoga, 0, 0xf8d, CUT_mlMeio, 0, 0xf9c, CUT_mlCorre, 0, 0x12a2, CUT_mlTeto, 0, 0x1416, CUT_mlLados, 0, 0x1c02, CUT_mlPorta, 0, 0x1e7f, CUT_mlPiso, 0, 0x1e90, CUT_mlPiso, 0, 0x1efd, CUT_mlMapa, 0, 0x1fd5, CUT_mlControle, 0, 0x2065, CUT_mlMira, 0, 0x2d8f, CUT_mlVivos, 0, 0x3a5b, CUT_mlVolta, 1, 0x54fe, CUT_mlVestiu, 1, 0x5997, CUT_mlTiro, 1, 0x6485, CUT_mlNada, 2, 0x416a, CUT_mlVai, 2, 0x417d, CUT_mlAcaba, 1, 0x5297, CUT_mlPoe, 1, 0x52bb, CUT_mlPeca, 1, 0x52e7, CUT_mlApaga, 1, 0x530d, CUT_mlVeste, 1, 0x599a, CUT_mlTiros, 1, 0x5d25, CUT_mlRelogio, 2, 0x4000, CUT_mlConta, 2, 0x412e, CUT_mlEntra, 2, 0x4131, CUT_mlEntra, 2, 0x41a7, CUT_mlTraz, 2, 0x41ba, CUT_mlGuarda, 2, 0x426d, CUT_mlLimita, 2, 0x428f, CUT_mlLimita, 2, 0x4c31, CUT_mlNasce, 3, 0x4000, CUT_mlDesenho, 4, 0x4030, CUT_mlSom, 22, 0x4000, CUT_mlCerebro], 'ml'],
  [4105060791, [0, 8, 4, 0, 0x10, 4, 0, 0x30, 4, 0, 0x38, 4, 0, 0x134, 0x1c, 0, 0x28b, 0xd, 0, 0x2dc, 0xb, 0, 0x2f6, 7, 0, 0x31e, 7, 0, 0x338, 7, 0, 0x370, 0x38, 0, 0x3ab, 0xf, 0, 0x1774, 3, 0, 0x17cb, 3, 0, 0x1d22, 0x2f, 0, 0x1d89, 0x1e, 0, 0x1da7, 0x26, 0, 0x1e45, 0x34, 0, 0x1eb0, 0xe, 0, 0x1f81, 0x4a, 0, 0x20f8, 9, 0, 0x21f8, 9, 0, 0x2231, 0xc7, 0, 0x22f8, 0x83, 0, 0x23d4, 0x28, 0, 0x2416, 0x49, 0, 0x2504, 0xf, 0, 0x2513, 7, 0, 0x2524, 7, 0, 0x2595, 0x69, 0, 0x2894, 0x2f6, 0, 0x2ba8, 0xc, 0, 0x2be8, 0x18, 0, 0x2c00, 0x2e, 0, 0x2d11, 0x51, 0, 0x2ef8, 0x1f, 0, 0x3684, 5, 1, 0x41c2, 0x32, 1, 0x421f, 0x32, 1, 0x4262, 0x1f, 1, 0x4431, 0x37, 5, 0x5b4b, 8, 15, 0x5654, 0x12, 15, 0x5672, 0x76], [2807049075, 3259706406], 120, [0, 0x20f8, CUT_toZera, 0, 0x21f8, CUT_toZera, 0, 0x22f8, CUT_toPecas, 0, 0x2375, CUT_toPecas, 0, 0x2416, CUT_toEnvio, 0, 0x2423, CUT_toEnvio, 0, 0x2430, CUT_toEnvio, 0, 0x243d, CUT_toEnvio, 0, 0x244a, CUT_toEnvio, 0, 0x2457, CUT_toEnvio, 0, 0x2be8, CUT_toVezes, 0, 0x2d11, CUT_toDiv, 0, 0x2d15, CUT_toDiv, 0, 0x2d34, CUT_toDiv, 0, 0x3684, CUT_toOuve, 1, 0x41c2, CUT_toBarra, 1, 0x421f, CUT_toBarra, 5, 0x5b4b, CUT_toLimpa, 15, 0x5672, CUT_toGolpe, 15, 0x568b, CUT_toGolpe, 0, 8, CUT_toPonteiro, 0, 0x338, CUT_toPonteiro, 0, 0x30, CUT_toSoma, 0, 0x31e, CUT_toSoma, 0, 0x38, CUT_toDobro, 0, 0x2dc, CUT_toDobro, 0, 0x370, CUT_toLonge, 0, 0x39c, CUT_toVolta, 1, 0x4431, CUT_toTamanho, 1, 0x4451, CUT_toTamanho, 15, 0x5654, CUT_toProximo, 15, 0x565b, CUT_toProximo, 0, 0x3ab, CUT_toSom, 0, 0x1774, CUT_toLista, 0, 0x17cb, CUT_toLista, 0, 0x2595, CUT_toPasso, 0, 0x2ef8, CUT_toAcao, 0, 0x2231, CUT_toFicha, 0, 0x23d4, CUT_toDesenho, 0, 0x2513, CUT_toEspera, 0, 0x2524, CUT_toEspera, 0, 0x1e46, CUT_toEnche, 0, 0x1e5c, CUT_toFaixa, 0, 0x1d32, CUT_toCopia, 0, 0x1d89, CUT_toQuadro, 0, 0x1daa, CUT_toQuadro, 0, 0x2bab, CUT_toMemoria, 0, 0x28e, CUT_toComeco, 0, 0x2894, CUT_toSolta, 0, 0x1f81, CUT_toOnda, 0, 0x1eb0, CUT_toPausa, 0, 0x1eb7, CUT_toPausa], 'to'],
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
      if (CODE[a] === 0 && M[a + 2] === 0xea && M[a + 3] === 0x4e && M[a + 4] === 0xa2 && M[a + 5] === 0xea && M[a + 6] === 0 && M[a + 7] === 0x21 && (o === 0xcd || o === 0xc3 || o === 0xc9)) CODE[a] = CUT_mlBanco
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
  /*W:30*/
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
  /*W:90 + (16 - b * 4) * 14*/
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
  /*W:110 + k * 12 + n * 40*/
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
  /*W:60 + n * 26*/
}
/** hl += a */
function t2Soma() {
  if (near(10)) return norm()
  var r = A + L, h = H, v = 0
  L = r & 255; v = h + (r >> 8); A = H = Z = v & 255; HN = h ^ v; CY = v >> 8
  cyc += 10; back()
  /*W:44*/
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
  /*W:110*/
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
  /*W:70 + n * 44*/
}
/** Ficha de um dos quatro blocos da peça: traz (610) ou guarda (636) os 5 valores. */
function t2Cinco() {
  if (near(76)) return norm()
  var a = M[0xc6ab], i = 0xc5e0 + (((a << 2) + a) & 255), k = 0
  if (PC === 0x610) { for (k = 0; k < 5; k++) M[0xc6ac + k] = M[i + k]; A = M[i + 4] }
  else { for (k = 0; k < 5; k++) M[i + k] = M[0xc6ac + k]; A = M[0xc6b0] }
  Z = i >> 8; HN = CY = 0; cyc += 75; back()
  /*W:100*/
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
  /*W:120*/
}
/** Um dos cantos do bloco atual, em pontos da tela. */
function t2Canto() {
  if (near(44)) return norm()
  var y = M[0xc6ad] + M[0xc0a0] + (PC === 0x694 || PC === 0x6ce ? 7 : 1), x = M[0xc0a1] + (PC < 0x6ce ? 8 : 255) & 255, c = M[0xc6ae], r = x + c
  M[0xc699] = y; A = M[0xc698] = Z = r & 255; HN = x ^ c ^ r; CY = r >> 8
  cyc += 43; back()
  /*W:80*/
}

/** Este bloco da peça ainda tem vizinhos? */
function t2Bloco() {
  if (near(140)) return norm()
  var m = M[0xc15c], n = 0, k = 0, t = 47 + 64
  for (; k < 4; k++, m >>= 2) if ((m & 3) === 0) { t += 5; if (M[0xc656 + k] === 0) n++ }
  if (n === M[0xc15d]) A = Z = HN = 0; else { A = Z = 1; HN = 16 }
  CY = 0; cyc += t; back()
  /*W:110*/
}
/** Posição do bloco atual. */
function t2Onde() {
  if (near(68)) return norm()
  var i = M[0xc6ab]
  M[0xc0a0] = M[0xc64a + (i << 1 & 255)]; A = M[0xc0a1] = M[0xc652 + i]
  Z = 0xc6 + (0x52 + i >> 8); HN = CY = 0; cyc += 67; back()
  /*W:60*/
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
  /*W:120*/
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
  /*W:130*/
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
  /*W:60 + n * 14*/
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
  /*W:70 + n * 15*/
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
  /*W:60 + n * 60*/
}
/** Lista de desenhos, até o próximo código de controle. */
function tpLista() {
  var d = (D << 8) | E, h = (H << 8) | L, n = 0, v = 0, room = IME === 0 ? NEVER : limit - 24
  if (h < 0xc000 || h > 0xdf00) return norm()
  while (cyc <= room) { v = M[d + 1]; if (v > 0xfc) break; M[h++] = v; d++; n++; cyc += 22; A = v }
  if (n === 0) return norm()
  D = d >> 8; E = d & 255; H = h >> 8; L = h & 255
  Z = (A - 0xfd) & 255; HN = A ^ 0xfd ^ Z | 512; CY = 1
  /*W:50 + n * 18*/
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
  /*W:70*/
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
  /*W:80 + n * 46*/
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
  /*W:60 + n * 28*/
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
  /*W:60 + n * 34*/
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
  /*W:50 + n * 24*/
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
  /*W:50 + n * 24*/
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
  /*W:60 + n * 46*/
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
  /*W:80 + 24 * 24*/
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
  /*W:60 + n * 26 + m * 110*/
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
  /*W:50 + n * 12*/
}
/** De uma posição da fase para a casa do mapa. */
function mlMapa() {
  if (near(70)) return norm()
  var y = ((M[0xffb8] << 8 | M[0xffb7]) - 16) & 0xffff, x = ((M[0xffba] << 8 | M[0xffb9]) - 8) & 0xffff, a = (y >> 4) & 255, r = a + 0xb0
  H = r & 255; L = (x >> 4) & 255; B = x >> 8; C = x & 255
  A = M[0xa20d] = rd((H << 8) | L)
  Z = L; HN = CY = 0
  cyc += 62; back()
  /*W:90*/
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
  /*W:300*/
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
  /*W:120 + n * 100*/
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
  /*W:60 + n * 120*/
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
  /*W:60 + n * 60*/
}
`
