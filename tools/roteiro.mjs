// Partida fixa do Adjustris para tools/test-core.mjs: as mesmas teclas nos mesmos quadros precisam deixar a memória do jogo
// sempre igual. Se EXPECTED mudar sem querer, a emulação errou em algum ponto.
export const TOTAL = 2040, EXPECTED = 1617753961
export function script(f) {
  const t = (f / 60) | 0
  if (t < 5) return t === 3 ? 128 : t === 4 ? 16 : 0
  return [2, 0, 0, 0, 1, 0, 0, 0, 16, 0, 0, 8, 0, 0, 0, 0][(f >> 3) & 15]
}
