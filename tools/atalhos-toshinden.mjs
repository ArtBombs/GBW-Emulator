// Atalhos de Battle Arena Toshinden (to). Mesma regra de tools/atalhos-jogos.mjs: contas escritas à mão, nenhum byte de jogo.
//
// O que pesava: a cada quadro o jogo refaz a conta das barras de vida por uma divisão de 16 bits (somas e deslocamentos, cerca de
// 600 instruções), compara os últimos botões com cada golpe especial e monta os lutadores bloco a bloco. Várias funções
// valem também no meio da rotina: fazem o que cabe antes do próximo evento e param em um ponto conhecido.
//
// Carregamento: para trocar de tela o jogo grava um byte por linha da imagem, esperando o intervalo de cada uma. São 40 quadros só
// para apagar os desenhos. As funções RAPIDAS gravam tudo de uma vez e quase não contam tempo: a troca de tela fica mais curta que no aparelho.
export const FUNCOES = ['toSom', 'toOuve', 'toDiv', 'toVezes', 'toGolpe', 'toPecas', 'toEnvio', 'toZera', 'toLimpa', 'toBarra', 'toSoma', 'toDobro', 'toPonteiro', 'toLonge', 'toVolta', 'toTamanho', 'toProximo', 'toLista', 'toPasso', 'toAcao', 'toEspera', 'toFicha', 'toDesenho', 'toEnche', 'toFaixa', 'toCopia', 'toQuadro', 'toMemoria', 'toComeco', 'toSolta', 'toOnda', 'toPausa']
/** As que não respeitam o tempo original: só existem para o jogo carregar mais rápido. tools/test-jogos.mjs confere o resto. */
export const RAPIDAS = ['toEnche', 'toFaixa', 'toCopia', 'toQuadro', 'toMemoria', 'toComeco', 'toSolta', 'toPausa']

export const CODIGO = `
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
  /*W:50 + n * 9*/
}
/** HL = A x E. */
function toVezes() {
  var a = A, v = a * E, t = 123
  if (near(135)) return norm()
  while (a !== 0) { t += a & 1; a >>= 1 }
  H = v >> 8; L = v & 255; D = E; E = 0; A = Z = 0; HN = 512; CY = 0; cyc += t; back()
  /*W:40*/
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
  /*W:50 + n * 14*/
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
  /*W:40 + n * 26*/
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
  /*W:40 + n * 24*/
}
/** Zera o resto da lista de peças. */
function toZera() {
  var l = L, k = 0xa0 - l, room = folga(8), t = 0
  if (k > 0) { t = (room / 11) | 0; if (t < k) k = t; if (k < 1) return norm() } else k = 0
  if (k > 0) M.fill(0, (H << 8) | l, (H << 8) | (l + k))
  L = l += k; t = k * 11
  if (l < 0xa0) { A = Z = HN = CY = 0 } else { A = l; Z = l - 0xa0; HN = 512; CY = 0; t += 6; PC += 9 }
  cyc += t
  /*W:36*/
}
/** Zera um pedaço da ficha do lutador. */
function toLimpa() {
  var n = (D << 8) | E, k = (folga(0) / 11) | 0, a = (B << 8) | C
  if (k > n) k = n
  if (k < 1 || B < 0xc0 || C + k > 255) return norm()
  M.fill(0, a, a + k); C += k; n -= k; D = n >> 8; E = n & 255; A = Z = D | E; HN = CY = 0
  if (n === 0) { cyc += k * 11 - 1; PC += 8 } else cyc += k * 11
  /*W:36*/
}
/** Desenha uma barra de vida: cheios, um pedaço, vazios. A do segundo lutador é espelhada. */
function toBarra() {
  var two = PC === 0x421f, o = two ? 0xc9e5 : 0xc9e1, d = M[o], b = M[o + 1], c = M[o + 2], h = two ? 0x988b : 0x9880, i = two ? d : c, j = two ? c : d, t = 41 + (i + j) * 14
  if (d > 20 || c > 20 || near(330)) return norm()
  for (; i > 0; i--) wr(h++, two ? 0x4c : 0x41)
  if ((b & 7) === 0) t += 4; else { t += 7; wr(h++, (b & 7) + (two ? 0x53 : 0x4c)) }
  for (; j > 0; j--) wr(h++, two ? 0x41 : 0x4c)
  A = Z = CY = 0; HN = 16; B = b; C = c; D = d; H = h >> 8; L = h & 255; PC = two ? 0x4261 : 0x4204; cyc += t - 5
  /*W:90*/
}
// Contas miúdas com ponteiros, chamadas dezenas de vezes por quadro. Cada uma tem duas entradas: a direta e a de um byte (rst).
/** HL += A. */
function toSoma() {
  var l = L + A, h = H + (l >> 8), t = PC === 0x30 ? 20 : 10
  if (near(25)) return norm()
  HN = (H & 15) + (l >> 8) > 15 ? 16 : 0; CY = h >> 8; L = l & 255; A = Z = H = h & 255; cyc += t; back()
  /*W:16*/
}
/** HL += 2 x A. */
function toDobro() {
  var h = (H << 8) | L, r = h + A * 2, t = PC === 0x38 ? 30 : 20
  if (near(35)) return norm()
  HN = ((h ^ (A * 2) ^ r) >> 8) & 16; CY = r >> 16; Z = A >> 7; H = (r >> 8) & 255; L = r & 255; cyc += t; back()
  /*W:16*/
}
/** HL = o endereço guardado em HL. */
function toPonteiro() {
  var h = (H << 8) | L, t = PC === 8 ? 27 : 17
  if (near(32) || h > 0xfefe) return norm()
  A = L = M[h]; H = M[h + 1]; cyc += t; back()
  /*W:16*/
}
/** Chama a rotina A do banco 1. */
function toLonge() {
  var p = 0x34da + A * 2
  if (near(115)) return norm()
  HN = ((0x34da ^ (A * 2) ^ p) >> 8) & 16; CY = 0; Z = A >> 7
  M[0xca3d] = L; M[0xca3e] = H; M[0xc801] = M[0xc802] = 1
  put(3, 0x9c); A = 1; PC = M[p] | (M[p + 1] << 8); cyc += 108; wrMbc(0x2000, 1)
  /*W:40*/
}
/** E volta ao banco de quem chamou. */
function toVolta() {
  if (near(30)) return norm()
  M[0xc801] = M[0xc9f7]; wrMbc(0x2000, M[0xc9f7]); cyc += 23; back()
  /*W:24*/
}
/** Envia a lista de peças para a tela, pela rotina que o jogo copia para a memória rápida. */
function toLista() {
  var c = M[0xdefe] === 0 ? 0xde : 0xdf, t = 193 + (c === 0xde ? 5 : 7), flip = M[0xdeff] !== 0
  if (near(230) || M[0xff80] !== 0xfa || M[0xff8c] !== 0xfa || M[0xff9d] !== 0xe0 || M[0xffa1] !== 0x3d || M[0xffa4] !== 0xc9) return norm()
  CY = 0
  if (!flip) t -= 5
  else if (c === 0xdf) { c = 0xde; t += 3 } else { c = 0xdf; CY = 1; t += 4 }
  C = c; wrIo(0xff46, c); A = Z = 0; HN = 512; PC += 3; cyc += t
  /*W:40*/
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
  /*W:24*/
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
  /*W:90*/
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
  /*W:40*/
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
  /*W:40*/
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
  /*W:40*/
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
  /*W:30*/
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
  /*W:40*/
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
  /*W:40 + k / 4*/
}
/** O mesmo num retângulo do mapa: B de largura, C linhas. */
function toFaixa() {
  var h = (H << 8) | L, w = B, c = C, t = w * 3 + 12
  if (w === 0 || w > 32 || c === 0 || h < 0x8000 || h + c * 32 > 0xa000) return norm()
  while (c > 0 && limit - cyc >= t) { toPoe(h, -1, D, w); h += 32; c--; cyc += t }
  H = h >> 8; L = h & 255; C = c
  if (c === 0) { A = D; Z = CY = 0; HN = 512; back() } else { cyc = limit; PC = 0x1e5c }
  /*W:300*/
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
  /*W:40 + k * 10*/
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
  /*W:300*/
}
/** Enche a memória comum com D. */
function toMemoria() {
  var n = (B << 8) | C, h = (H << 8) | L
  if (n === 0 || h < 0xc000 || h + n > 0xe000) return norm()
  if (limit - cyc < 40) { cyc = limit; return }
  M.fill(D, h, h + n); h += n; H = h >> 8; L = h & 255
  A = B = C = Z = HN = CY = 0; PC = 0x2bb2; cyc += 40
  /*W:30*/
}
/** Ao ligar: apaga a memória, 256 bytes de cada vez. */
function toComeco() {
  if (H < 0xc0 || H > 0xdf) return norm()
  M.fill(0, (H << 8) | L, (H + 1) << 8); H++
  L = Z = CY = 0; HN = 512; PC = 0x293; cyc += 40
  /*W:30*/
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
  /*W:400 + n * 5*/
}
/** Espera por um quadro: nada muda até a próxima interrupção. */
function toPausa() {
  if (IME === 0 || (PC === 0x1eb0 ? M[0xc809] === 0 : M[0xc80a] >= B)) return norm()
  cyc = limit
  /*W:10*/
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
  /*W:70*/
}
`
