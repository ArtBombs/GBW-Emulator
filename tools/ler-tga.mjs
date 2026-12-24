// Lê uma imagem de 8 bits no formato de cada família de chip, para os testes. Escrito à parte de shared/tga.js, para um conferir o outro.
export const FAMILIES = { NXP: 0, ZPS: 0, DIALOG: 1, ZPS002: 5 }
/** Cor do índice i: [r, g, b, a]. */
export function color(b, family, i) {
  const k = FAMILIES[family], hex = i.toString(16).padStart(2, '0'), at = 64 + 4 * (k === 5 ? parseInt(hex[1] + hex[0], 16) : i), c = [...b.subarray(at, at + 4)]
  return k === 0 ? c : [c[2], c[1], c[0], c[3]]
}
/** Todos os pontos, em RGBA. */
export function pixels(b, family) {
  const w = b[12] | (b[13] << 8), h = b[14] | (b[15] << 8), out = Buffer.alloc(w * h * 4), all = Array.from({ length: 256 }, (x, i) => color(b, family, i))
  for (let i = 0; i < w * h; i++) out.set(all[b[1088 + i]], i * 4)
  return { w, h, out }
}
