// O que o menu, o teste da tela e a partida usam das imagens. Fica fora de video.js para o menu não carregar o emulador junto.

// Imagens guardadas por peça. Animação costuma alternar 2 ou 3 figuras: com todas já abertas, trocar é só
// esconder uma e mostrar outra. Abrir a figura de novo custa uns 7 ms no relógio, e o Dr. Mario trocava 8 por vez.
export const SPARE = 3
export const HEAD = 1088 // cabeçalho do TGA de 8 bits: 18 + 46 + paleta de 256 cores

// Cada família de chip lê o arquivo de um jeito. É o que o zeus faz ao converter as artes do pacote para cada relógio:
//   mark   byte 26 do cabeçalho
//   bgr    a paleta guarda azul, verde, vermelho, em vez de vermelho, verde, azul
//   swap   a cor i mora no lugar com as duas metades do número trocadas (18 em 0x12 fica em 0x21)
const CHIPS = [
  { name: 'NXP', mark: 0, bgr: false, swap: false }, // Balance
  { name: 'ZPS', mark: 1, bgr: false, swap: false }, // também MHS
  { name: 'ZPS002', mark: 0, bgr: true, swap: true }, // também MHS002 e APOLLO
  { name: 'DIALOG', mark: 0, bgr: true, swap: false },
]
let chip = CHIPS[0]
export const chipName = () => chip.name
const slot = (c, i) => 64 + (c.swap ? ((i & 15) << 4) | (i >> 4) : i) * 4

/** Grava a cor `i` da paleta. */
export function setColor(b, i, red, green, blue) {
  const at = slot(chip, i)
  b[at] = chip.bgr ? blue : red; b[at + 1] = green; b[at + 2] = chip.bgr ? red : blue; b[at + 3] = 255
}

// Cores de assets/gt.r/sonda.png, em 4 colunas iguais. O zeus encolhe as imagens nas telas menores, então o ponto é lido pelo meio da coluna
const PROBE = [[200, 20, 40], [30, 180, 60], [20, 40, 220], [240, 230, 90]]
/** Descobre a família pela sonda, que veio no pacote já convertida para este relógio. Sem resposta clara, fica a do Balance. */
export function learnChip(u) {
  chip = CHIPS[0]
  if (!u || u.length < HEAD || u[0] !== 46 || u[2] !== 1) return false
  const wide = u[22] | (u[23] << 8), row = HEAD + (u[14] >> 1) * (u[12] | (u[13] << 8)) // largura de verdade, sem o que completa 16
  const near = (a, b) => a - b < 9 && b - a < 9
  for (const c of CHIPS) {
    if (c.mark !== u[26]) continue
    let ok = true
    for (let k = 0; k < 4; k++) { const [r, g, b] = PROBE[k], at = slot(c, u[row + ((wide * (k * 2 + 1)) >> 3)]); if (!near(u[at], c.bgr ? b : r) || !near(u[at + 1], g) || !near(u[at + 2], c.bgr ? r : b)) ok = false }
    if (ok) { chip = c; return true }
  }
  return false
}

/** Mesmo cabeçalho que o zeus gera. A largura precisa ser múltipla de 16. */
export function tgaHead(b, w, h) {
  b[0] = 46; b[1] = 1; b[2] = 1; b[6] = 1; b[7] = 32
  b[12] = w & 255; b[13] = w >> 8; b[14] = h & 255; b[15] = h >> 8; b[16] = 8; b[17] = 32
  b[18] = 0x53; b[19] = 0x4f; b[20] = 0x4d; b[21] = 0x48 // "SOMH"
  b[22] = w & 255; b[23] = w >> 8
  b[26] = chip.mark
}
