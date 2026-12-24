// Cores para jogos de quatro tons, as mesmas que eles ganhavam no aparelho colorido: uma paleta para o cenário e duas para as
// peças. A escolha é pelo título: a soma das letras e, quando dois jogos dão a mesma soma, a quarta letra desempata.
// Jogo de outra empresa, ou fora da lista, usa a paleta 0.
//
// Tabelas do projeto SameBoy, de Lior Halphon (BootROMs/cgb_boot.asm), licença Expat. O aviso completo está em LICENSE-THIRD-PARTY.md.
let M, tint // do núcleo em uso

const SUMS = [
  0, 136, 22, 54, 209, 219, 242, 60, 140, 146, 61, 92, 88, 201, 62, 112, 29, 89, 105, 25, 53, 168, 20, 170, 117, 149, 153, 52,
  111, 21, 255, 151, 75, 144, 23, 16, 57, 247, 246, 162, 73, 78, 67, 104, 224, 139, 240, 206, 12, 41, 232, 183, 134, 154, 82, 1,
  157, 113, 156, 189, 93, 109, 103, 63, 107, 179, 70, 40, 165, 198, 211, 39, 97, 24, 102, 106, 191, 13, 244, 179, 70, 40, 165,
  198, 211, 39, 97, 24, 102, 106, 191, 13, 244, 179
]
const LETTERS = 'BEFAARBEKEK R-URAR INAILICE R', FIRST = 65 // a partir de FIRST a soma se repete e a letra decide
const PICK = [
  0, 4, 5, 35, 34, 3, 31, 15, 10, 5, 19, 36, 7, 37, 30, 44, 21, 32, 31, 20, 5, 33, 13, 14, 5, 29, 5, 18, 9, 3, 2, 26, 25, 25, 41,
  42, 26, 45, 42, 45, 36, 38, 26, 42, 30, 41, 34, 34, 5, 42, 6, 5, 33, 25, 42, 42, 40, 2, 16, 25, 42, 42, 5, 0, 39, 36, 22, 25,
  6, 32, 12, 36, 11, 39, 18, 39, 24, 31, 50, 17, 46, 6, 27, 0, 47, 41, 41, 0, 0, 19, 34, 23, 18, 29
]
// De cada combinação, onde começa a paleta: peças 0, peças 1, cenário
const SETS = [
  [16,16,116], [72,72,72], [80,80,80], [96,96,96], [36,36,36], [0,0,0], [108,108,108], [20,20,20], [48,48,48], [104,104,104],
  [64,32,32], [16,112,112], [16,8,8], [12,16,16], [16,116,116], [112,16,112], [8,68,8], [64,64,32], [16,16,28], [16,16,72],
  [16,16,80], [76,76,36], [15,15,44], [68,68,8], [16,16,8], [16,16,12], [112,112,0], [12,12,0], [0,0,4], [72,88,72], [80,88,80],
  [96,88,96], [64,88,32], [68,16,52], [111,0,56], [111,16,60], [76,91,36], [64,112,40], [16,92,112], [68,88,8], [16,0,8],
  [16,112,12], [112,12,0], [12,112,16], [84,112,16], [12,112,0], [100,12,112], [0,112,32], [16,12,112], [112,12,24],
  [16,112,116]
]
// 5 bits por cor: vermelho nos mais baixos, depois verde e azul
const COLORS = [
  0x7fff, 0x32bf, 0xd0, 0x0, 0x639f, 0x4279, 0x15b0, 0x4cb, 0x7fff, 0x6e31, 0x454a, 0x0, 0x7fff, 0x1bef, 0x200, 0x0, 0x7fff,
  0x421f, 0x1cf2, 0x0, 0x7fff, 0x5294, 0x294a, 0x0, 0x7fff, 0x3ff, 0x12f, 0x0, 0x7fff, 0x3ef, 0x1d6, 0x0, 0x7fff, 0x42b5, 0x3dc8,
  0x0, 0x7e74, 0x3ff, 0x180, 0x0, 0x67ff, 0x77ac, 0x1a13, 0x2d6b, 0x7ed6, 0x4bff, 0x2175, 0x0, 0x53ff, 0x4a5f, 0x7e52, 0x0,
  0x4fff, 0x7ed2, 0x3a4c, 0x1ce0, 0x3ed, 0x7fff, 0x255f, 0x0, 0x36a, 0x21f, 0x3ff, 0x7fff, 0x7fff, 0x1df, 0x112, 0x0, 0x231f,
  0x35f, 0xf2, 0x9, 0x7fff, 0x3ea, 0x11f, 0x0, 0x299f, 0x1a, 0xc, 0x0, 0x7fff, 0x27f, 0x1f, 0x0, 0x7fff, 0x3e0, 0x206, 0x120,
  0x7fff, 0x7eeb, 0x1f, 0x7c00, 0x7fff, 0x3fff, 0x7e00, 0x1f, 0x7fff, 0x3ff, 0x1f, 0x0, 0x3ff, 0x1f, 0xc, 0x0, 0x7fff, 0x33f,
  0x193, 0x0, 0x0, 0x4200, 0x37f, 0x7fff, 0x7fff, 0x7e8c, 0x7c00, 0x0, 0x7fff, 0x1bef, 0x6180, 0x0
]
const YELLOW = 49 // a edição amarela é um jogo colorido e não está na lista; esta é a combinação amarela do aparelho

/** Número da combinação do jogo que está carregado. */
function choose() {
  let sum = 0
  for (let a = 0x134; a < 0x144; a++) sum = (sum + M[a]) & 255
  if (M[0x143] & 128) return sum === 0x95 ? YELLOW : 0
  if (M[0x14b] === 0x33 ? M[0x144] !== 48 || M[0x145] !== 49 : M[0x14b] !== 1) return 0
  for (let i = 0; i < SUMS.length; i++) if (SUMS[i] === sum && (i < FIRST || LETTERS.charCodeAt(i - FIRST) === M[0x137])) return PICK[i]
  return 0
}
/** Quatro cores seguidas, prontas para a tela. A mistura imita o visor da época, que não mostrava cor pura. */
function four(at) {
  const o = []
  for (let i = at; i < at + 4; i++) {
    const c = COLORS[i], r = c & 31, g = (c >> 5) & 31, b = c >> 10
    for (const v of [r * 26 + g * 4 + b * 2, g * 24 + b * 8, r * 6 + g * 4 + b * 22]) o.push(Math.min(255, Math.round((v * 255) / 992)))
  }
  return o
}
/**
 * Pokémon: a paleta de cada cidade, de cada Pokémon e da barra de vida está no arquivo da pessoa (tint.table), e o próprio jogo
 * diz qual usar (pkCena, em tools/atalhos.mjs). Aqui só passamos as cores para o formato da tela.
 */
function scene() {
  const t = tint.table, o = new Uint8Array(64 * 12), mix = M[0x143] & 128 // Red e Blue mandavam essas cores para uma TV, sem mistura
  for (let i = 0, at = 0; i < 256; i++) {
    let c = t[i * 2] | (t[i * 2 + 1] << 8)
    if (c === 0x7fbf) c = 0x7fff // o branco delas puxava para o rosa; a edição colorida usou branco puro
    const r = c & 31, g = (c >> 5) & 31, b = (c >> 10) & 31
    for (const v of mix ? [r * 26 + g * 4 + b * 2, g * 24 + b * 8, r * 6 + g * 4 + b * 22] : [r * 32, g * 32, b * 32]) o[at++] = Math.min(255, Math.round((v * 255) / 992))
  }
  return o
}
/** Cores do jogo carregado: { bg, obj: [peças 0, peças 1], scene: todas as paletas, se o jogo escolhe as dele }. */
export function colors(core) {
  M = core.M; tint = core.tint
  if (tint.table !== null) {
    const all = scene(), first = Array.from(all.subarray(16 * 12, 17 * 12))
    tint.use = 1
    return { bg: first, obj: [first, first], scene: all }
  }
  const s = SETS[choose()], first = four(s[0])
  return { bg: four(s[2]), obj: [first, s[1] === s[0] ? first : four(s[1])] }
}
