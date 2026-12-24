// Atalhos do Super Mario Land 2, segunda parte: jogador, câmera, inimigos e fim de quadro.
//
// Mesma regra de tools/atalhos-jogos.mjs: só contas escritas à mão, nenhum byte do jogo, e valem só para o arquivo com os
// trechos idênticos. O jogo é uma corrente de rotinas pequenas que perguntam "aconteceu algo?" e quase sempre ouvem não.
// Cada função daqui percorre um pedaço da corrente de uma vez. No caso raro (porta, morte, inimigo novo) ela não mexe em
// nada, ou para em um ponto conhecido, e o jogo segue pelas instruções dele.
// t conta os ciclos na mesma ordem das instruções originais. tools/test-jogos.mjs confere cada chamada.
export const FUNCOES = ['mlBanco', 'mlPiso', 'mlLados', 'mlPorta', 'mlTeto', 'mlVez', 'mlJoga', 'mlMeio', 'mlCorre', 'mlBorda', 'mlCamera', 'mlMira', 'mlVeste', 'mlPoe', 'mlApaga', 'mlLimita', 'mlTraz', 'mlGuarda', 'mlEntra', 'mlCerebro', 'mlSalta', 'mlDesenho', 'mlVolta', 'mlNasce', 'mlQuadro', 'mlFim', 'mlControle', 'mlRelogio', 'mlPasso', 'mlGira', 'mlDescansa', 'mlAcorda', 'mlFase', 'mlDesce', 'mlTopo', 'mlLugar', 'mlTodos', 'mlVestiu', 'mlTiro', 'mlNada', 'mlVai', 'mlAcaba']

export const CODIGO = `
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
  /*W:60*/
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
  /*W:110*/
  return t
}
function mlPiso() {
  if (near(440)) return norm()
  var first = PC === 0x1e7f, t = mlEncosta(first ? 0x0b : 0x14)
  if (t === 0) return norm()
  cyc += t + (first ? 31 : 28); back()
  /*W:40*/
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
  /*W:60*/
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
  /*W:150*/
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
  /*W:200*/
}
/** Guarda a posição e chama a corrente do jogador. */
function mlVez() {
  if (near(60) || M[0xa224] === 255 || M[0xa20e] !== 0) return norm()
  M[0xa229] = M[0xffc0]; M[0xa22a] = M[0xffc1]; M[0xa227] = M[0xffc2]; M[0xa228] = M[0xffc3]
  M[0xa25c] = A = Z = HN = CY = 0; put(6, 0x12); PC = 0xf74; cyc += 54
  /*W:70*/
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
  /*W:110*/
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
  /*W:260*/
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
  /*W:420*/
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
  /*W:110*/
}
/** Que fileira ou coluna do mapa vai entrar na tela, e onde. */
function mlPrepara(v) {
  var x = (g16(0xffca) + (v === 3 ? 0x70 : -0x80)) & 4095, y = (g16(0xffc8) + (v === 1 ? 0x78 : -0x78)) & 4095, m = 0x9800 + ((y & 0xf0) << 2) + ((x & 0xf0) >> 3)
  M[0xa24c] = 255; s16(0xffce, x); s16(0xffcc, y); M[0xa223] = M[0xa223] & (v < 2 ? 0x3f : 0xcf); M[0xffae] = 16; s16(0xffaa, m)
  H = (((y >> 8) << 4) + 0xb0) & 255; L = (x >> 8) << 4; D = 0; E = (x & 0xf0) >> 3
  M[0xa204] = H | ((y >> 4) & 15); A = Z = M[0xa203] = L | ((x >> 4) & 15); HN = CY = 0
  cyc += v === 1 ? 163 : 164; PC = v < 2 ? 0x9c1 : 0xa8d
  /*W:90*/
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
  /*W:360*/
}
/** Posição da tela a partir da câmera. */
function mlMira() {
  if (near(40)) return norm()
  var v = M[0xa2b3], a = M[0xffca], r = a - 0x50
  B = v & 3; M[0xa2b0] = M[0xffc8] - 0x48 - B
  A = M[0xa2b1] = Z = r & 255; HN = a ^ 0x50 ^ r | 512; CY = r >>> 31
  cyc += v === 0 ? 33 : 35; back()
  /*W:60*/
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
  /*W:260*/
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
  /*W:80*/
  mlPeca()
}
/** Sem estrela nem enfeite para desenhar junto: termina a figura do jogador. */
function mlVestiu() {
  if (near(40) || M[0xa287] & 4 || M[0xa27a] !== 0) return norm()
  M[0xffc7] = M[0xffbb] = A = Z = CY = 0; HN = 16; cyc += 26; back()
  /*W:40*/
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
  /*W:70*/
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
  /*W:70*/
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
  /*W:60*/
}
/** Traz a ficha do personagem para a memória rápida. */
function mlTraz() {
  if (near(330)) return norm()
  var o = M[0xaf28] << 8 | (M[0xaf29] & 0xf0)
  M.copyWithin(0xffd0, o, o + 32)
  o += 32; H = o >> 8; L = o & 255; D = 0xff; E = 0xf0; B = Z = CY = 0; HN = 512; A = M[0xffef]
  cyc += 318; back()
  /*W:70*/
}
/** Medidas da figura atual e a ficha de volta ao lugar. Devolve os ciclos. */
function mlDevolve() {
  var T = bankOf(2), o = M[0xaf28] << 8 | (M[0xaf29] & 0xf0), z = M[0xaf06], p = (z !== 0 ? 0x935 : 0x737) + M[0xffdb] * 2
  p = T[p] | (T[p + 1] << 8)
  if (p < 0x4000 || p > 0x7ffc) T = M; else p -= 0x4000
  M[0xffe3] = T[p]; M[0xffe4] = T[p + 1]; M[0xffe5] = T[p + 2]; M[0xffe6] = T[p + 3]; if (T !== M) p += 0x4000
  M.copyWithin(o, 0xffd0, 0xfff0)
  H = 0xff; L = 0xf0; D = o >> 8; E = (o + 32) & 255; C = p & 255; B = Z = CY = 0; HN = 512; A = M[0xffef]
  /*W:90*/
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
        /*W:170*/
        return
      }
      cyc += t
    }
    n++; h += 32; PC = 0x4131
    if (h > 0xaeff) { cyc -= 2; PC = 0x417d; break }
  }
  /*W:60 + n * 26*/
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
  /*W:120*/
  mlSalta()
}
/** Salto por tabela: rst 28. */
function mlSalta() {
  if (near(24)) return norm()
  var a = (A << 1) & 255, p = (M[SP] | (M[SP + 1] << 8)) + a
  CY = 0; A = Z = a; HN = 0; SP = (SP + 2) & 65535
  E = L = M[p]; D = H = M[p + 1]; PC = (H << 8) | L; cyc += 23
  M[SP - 1] = H; M[SP - 2] = L
  /*W:60*/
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
  /*W:140 + n * 60*/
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
  /*W:110*/
}
/** Passa ao próximo da lista. */
function mlSegue() {
  var h = (M[0xaf28] << 8 | M[0xaf29]) + 32
  H = h >> 8; L = h & 255; D = 0; E = 32; A = H; Z = (H - 0xaf) & 255; HN = H ^ 0xaf ^ Z | 512
  if (Z === 0) { CY = 0; cyc += 21; PC = 0x417d; return }
  CY = 1; cyc += 23; PC = 0x4131
  /*W:30*/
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
  /*W:40*/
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
  /*W:70 + n * 30*/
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
        /*W:500*/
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
  /*W:300*/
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
  /*W:80*/
}
/** Lê os botões. */
function mlControle() {
  if (near(90)) return norm()
  var a = M[0xff80], b = (keys & 15) << 4, c = b | (keys >> 4) & 15
  M[0xa2d0] = a; M[0xff00] = 255
  M[0xff81] = (a ^ c) & c; M[0xff80] = c
  B = b; C = c; A = 0x30; Z = M[0xff81]; HN = 16; CY = 0
  cyc += 79; back()
  /*W:100*/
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
  /*W:100*/
}

// ── a corrente do quadro ──
/** Acordou do aviso de fim de quadro: conta o quadro e volta ao começo do laço. */
function mlAcorda() {
  if (near(60) || M[0xff82] === 0) return norm()
  M[0xff97] = M[0xff97] + 1; M[0xa298] = M[0xa298] + 1; M[0xff82] = M[0xff8d] = 0; M[0xff8c] = 0xc0
  A = Z = HN = CY = 0; cyc += 39; back()
  /*W:50*/
  if (PC === 0x29c) { PC = 0x264; cyc += 4 }
}
/** Começo do laço: botões e a rotina da tela atual. */
function mlGira() {
  if (near(240) || M[0xa20e] !== 0 || M[0xa2dc] === 3 || M[0xa2ce] !== 0) return norm()
  M[0xaa01] = 0; cyc += 24; put(2, 0x76); mlControle()
  cyc += 26 + 6 + 3 + 4; A = M[0xff9b]; put(2, 0x7c); put(2, 0xb0); PC = 0x28
  /*W:50*/
  mlSalta()
}
/** Em fase, nada pendente: espera o próximo quadro. */
function mlDescansa() {
  var k = M[0xff80] & 15
  if (near(80) || M[0xff9b] !== 4 || (M[0xa28e] | M[0xa28f]) !== 0 || k === 15) return norm()
  M[0xa249] = M[0xa24a]; M[0xa24a] = M[0xa2a8] = B = CY = 0
  A = k; Z = (k - 15) & 255; HN = k ^ 15 ^ Z | 512; CY = 1; put(2, 0x9c); PC = 0x2ff; cyc += 73
  /*W:60*/
}
/** Em fase: botões travados?, relógio. */
function mlFase() {
  if (near(140) || M[0xa24e] !== bank) return norm()
  B = M[0xa266]; A = B | M[0xa267]; HN = CY = 0
  if (A === 0) cyc += 13; else { M[0xff81] = M[0xff80] = A = 0; cyc += 19 }
  Z = A; put(5, 0xea); troca(1); A = 1; cyc += 6 + 14; PC = 0x5d25
  /*W:50*/
  mlRelogio()
}
/** Chão e lados. */
function mlDesce() {
  if (!chama(0xf87, 0xf8a, 0x12a2)) return norm()
  mlTeto()
  if (chama(0xf8a, 0xf8d, 0x1416)) mlLados()
  /*W:30*/
}
/** O que há na altura da cabeça do jogador. */
function mlTopo() {
  if (near(160)) return norm()
  var x = (g16(0xffc2) + 16) & 65535, y = (g16(0xffc0) + (M[0xa216] === 0 ? 0x1c : 0x12)) & 65535, v = mlCasa(y, x)
  if (v === 0x7e) return norm()
  s16(0xffb9, x); s16(0xffb7, y); M[0xa20d] = A = v; Z = (v - 0x38) & 255; HN = v ^ 0x38 ^ Z | 512; CY = v < 0x38 ? 1 : 0
  cyc += M[0xa216] === 0 ? 142 : 140; back()
  /*W:100*/
}
/** De uma posição para a casa do mapa, sem o desconto da borda. */
function mlLugar() {
  if (near(50)) return norm()
  var b = M[0xffb7], c = M[0xffb9]
  H = ((((M[0xffb8] & 15) << 4) | (b >> 4)) + 0xb0) & 255; L = ((M[0xffba] & 15) << 4) | (c >> 4)
  A = rd((H << 8) | L); Z = L; HN = CY = 0; cyc += 42; back()
  /*W:80*/
}
/** Antes de conferir quem encostou no jogador. */
function mlTodos() {
  if (near(30)) return norm()
  M[0xa26b] = M[0xa2d4] = 0; A = Z = M[0xa224]; HN = 16; CY = 0; cyc += 19
  if (A !== 0) back(); else { H = 0xad; L = 0; PC = 0x2d8f }
  /*W:40*/
}
function mlTiro() {
  if (near(50)) return norm()
  H = 0xaa; L = 0x80; PC = 0x599a; cyc += 3
  mlTiros()
}
function mlNada() {
  if (near(16) || M[0xa2b6] !== 0) return norm()
  A = Z = CY = 0; HN = 16; cyc += 10; back()
  /*W:20*/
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
  /*W:120*/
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
  /*W:120*/
}
/** O fim das correntes: última busca, restos do quadro anterior, menu. E o banco certo de volta. */
function mlCauda() {
  if (M[0xa24e] === 2) { if (segue(0x417d)) mlAcaba(); if (segue(0x667)) { cyc += 4; back() } }
  if (chama(0x63c, 0x63f, 0x2d02)) {
    mlBanco()
    if (segue(0x52e7)) mlApaga()
    if (M[0xff81] !== 8 && limit - cyc > 24 && PC === 0x63f) { A = M[0xff81]; Z = (A - 8) & 255; HN = A ^ 8 ^ Z | 512; CY = A < 8 ? 1 : 0; cyc += 6 + 10 + 4; back() }
  }
  /*W:60*/
  solta()
}
`
