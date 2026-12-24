import { pick } from '../shared/idioma'

// Desenho da partida: 2 tamanhos, 2 estilos e 2 controles (arte de ArtBombs), na tela redonda de 480x480 e na quadrada de 390x450.
// As imagens ficam em assets/gt.r/e/ (redonda) e assets/gt.s/e/ (quadrada) e são recortadas por tools/montar-estilos.py.
// Primeiro a redonda; a quadrada está no fim, em SQUARE.
//
// A imagem original tem 160x144 pontos. scale diz quantas vezes ela cresce:
//   2      320x288  cada ponto vira exatamente 2x2, o mais nítido
//   2.25   360x324  o maior que cabe inteiro no círculo, centralizado
// Use múltiplos de 0.125, para as peças caírem em posições inteiras.
//
// touch: áreas invisíveis das direções, [x, y, largura, altura]. Podem passar por cima do jogo.
// Os botões vêm depois delas, então ganham o toque onde se cruzam.
// press: altura em que começa a área de toque de Select e Start, que vai até o fim da tela.
// dip: na tela 360 a seta para baixo fica entre Select e Start; esta área devolve o toque a ela.
// arrows: as setas, [x, y], iguais nos dois controles.
export const SIZES = [
  {
    name: '320', scale: 2, x: 80, y: 63,
    touch: { left: [0, 62, 160, 266], right: [320, 62, 160, 266], up: [160, 46, 160, 161], down: [152, 207, 176, 194] },
    arrows: { cima: [234, 47], baixo: [234, 356], esq: [61, 204], dir: [405, 204] },
    select: [159, 408], start: [239, 408], press: 404,
  },
  {
    name: '360', scale: 2.25, x: 60, y: 78,
    touch: { left: [0, 78, 160, 250], right: [320, 78, 160, 250], up: [160, 52, 160, 188], down: [152, 240, 176, 165] },
    arrows: { cima: [234, 59], baixo: [234, 408], esq: [41, 232], dir: [427, 232] },
    select: [159, 412], start: [239, 412], press: 404, dip: [224, 398, 34, 26],
  },
]

// shades: as 4 cores do jogo, da mais clara para a mais escura (vermelho, verde, azul).
// move: o que muda de lugar só neste estilo, um para cada tamanho.
// frame: pedaços da moldura, [imagem, x, y, largura, altura]. Sem moldura, o resto da tela é preto.
export const STYLES = [
  {
    name: ['Preto', 'Black'], shades: null, exit: [[201, 8], [201, 14]],
    a: ['a_branco', 'a_aro'], b: ['b_branco', 'b_aro'],
    move: [{ select: [162, 387], start: [242, 387], press: 383 }, null],
    frame: [null, null], extra: [[['bateria', 8, 154, 64, 44]], []],
  },
  {
    name: ['Console', 'Console'], shades: [0xa9, 0xbf, 0x58, 0x7e, 0x94, 0x42, 0x48, 0x5e, 0x2c, 0x1a, 0x28, 0x16], exit: [[201, 8], [201, 8]],
    a: ['a_vermelho', 'a_aro'], b: ['b_vermelho', 'b_aro'],
    frame: [
      [['console320_cima', 0, 0, 480, 63], ['console320_baixo', 0, 351, 480, 129], ['console320_esq', 0, 63, 80, 288], ['console320_dir', 400, 63, 80, 288]],
      [['console360_cima', 0, 0, 480, 78], ['console360_baixo', 0, 402, 480, 78], ['console360_esq', 0, 78, 60, 324], ['console360_dir', 420, 78, 60, 324]],
    ],
    extra: [[], []],
  },
]

// Centralizado: B na esquerda, A na direita, Select e Start no meio.
// Clássico: A e B juntos na direita, Select e Start na esquerda. Um desenho para cada tamanho:
//   a, b            canto do botão. fit: imagem justa de 96x96, em vez de 152x152
//   touch           áreas de toque que mudam. sel, sta, a, b: folga para o dedo em volta dos botões
//   pills: '_aro'   Select e Start só com contorno, porque encostam no jogo
export const CONTROLS = [
  { name: ['Centralizado', 'Centered'], at: null },
  {
    name: ['Clássico', 'Classic'],
    at: [
      {
        a: [355, 331], b: [274, 394], fit: true, select: [73, 368], start: [126, 406], pills: '',
        touch: { left: [0, 62, 160, 290], right: [320, 62, 160, 266], up: [160, 46, 160, 161], down: [160, 207, 160, 273], sel: [40, 352, 125, 58], sta: [90, 410, 125, 70], a: [340, 290, 140, 140], b: [240, 392, 126, 88] },
      },
      {
        a: [360, 254], b: [250, 360], fit: false, select: [45, 363], start: [101, 404], pills: '_aro',
        touch: { left: [0, 78, 160, 285], right: [320, 78, 160, 250], up: [160, 52, 160, 188], down: [160, 240, 160, 240], sel: [20, 348, 130, 62], sta: [75, 410, 110, 70] },
      },
    ],
  },
]

// As cores do jogo saem de shared/cores.js; com "4 tons" valem as do estilo
export const TINTS = [{ name: ['do jogo', 'original'] }, { name: ['4 tons', '4 shades'] }]

// ───── tela quadrada, 390x450 ─────
// Posições medidas nos dois desenhos do ArtBombs: 360 Centralizado e 320 Clássico, estilo Console. As outras combinações saem deles.
// at: um desenho para cada controle, Centralizado e Clássico. a, b: [x, y, largura, altura].
// pics: finais dos nomes das imagens. O B "_corte" passa da borda esquerda e já vem cortado nela.
const SQUARE = {
  width: 390, height: 450, leave: [140, 0, 110, 42], exit: [153, 7],
  sizes: [
    {
      x: 34, y: 61, arrows: { cima: [190, 44], baixo: [190, 353], esq: [17, 201], dir: [361, 201] },
      frame: [['console320_cima', 0, 0, 390, 61], ['console320_baixo', 0, 349, 390, 101], ['console320_esq', 0, 61, 34, 288], ['console320_dir', 354, 61, 36, 288]],
      at: [
        {
          a: [306, 340, 96, 96], b: [0, 340, 82, 96], select: [106, 392], start: [196, 392], ends: ['_justo', '_justo_corte', ''],
          touch: { left: [0, 60, 130, 270], right: [260, 60, 130, 270], up: [130, 42, 130, 163], down: [124, 205, 142, 181], sel: [98, 386, 92, 64], sta: [190, 386, 92, 64], a: [290, 330, 100, 120], b: [0, 330, 98, 120] },
        },
        {
          a: [306, 340, 96, 96], b: [219, 379, 96, 96], select: [18, 353], start: [74, 391], ends: ['_justo', '_justo', ''],
          touch: { left: [0, 60, 130, 282], right: [260, 60, 130, 270], up: [130, 42, 130, 163], down: [130, 205, 130, 245], sel: [0, 342, 104, 56], sta: [50, 398, 124, 52], a: [288, 325, 102, 110], b: [206, 386, 104, 64] },
        },
      ],
    },
    {
      x: 13, y: 63, arrows: { cima: [187, 46], baixo: [187, 387], esq: [1, 218], dir: [373, 218] },
      frame: [['console360_cima', 0, 0, 390, 63], ['console360_baixo', 0, 387, 390, 63], ['console360_esq', 0, 63, 13, 324], ['console360_dir', 373, 63, 17, 324]],
      at: [
        {
          a: [281, 313, 152, 152], b: [0, 313, 105, 152], select: [106, 392], start: [196, 392], ends: ['', '_corte', ''],
          touch: { left: [0, 62, 130, 251], right: [260, 62, 130, 251], up: [130, 42, 130, 183], down: [120, 225, 150, 163], sel: [106, 388, 84, 62], sta: [190, 388, 84, 62], dip: [181, 378, 26, 25] },
        },
        {
          a: [298, 236, 152, 152], b: [200, 348, 152, 152], select: [18, 353], start: [74, 391], ends: ['', '', '_aro'],
          touch: { left: [0, 62, 130, 280], right: [260, 62, 130, 250], up: [130, 42, 130, 183], down: [130, 225, 130, 225], sel: [0, 342, 104, 56], sta: [50, 398, 124, 52], dip: [181, 380, 26, 26] },
        },
      ],
    },
  ],
}

/** Junta tamanho, estilo e controle no que a página da partida precisa. */
export function layoutOf(size, style, control, square) {
  const i = SIZES[size] ? size : 0, z = SIZES[i], s = STYLES[style] || STYLES[0], c = (CONTROLS[control] || CONTROLS[0]).at
  if (square) {
    const { width, height, leave, exit, sizes } = SQUARE, { at, frame, ...q } = sizes[i], { ends, ...m } = at[c === null ? 0 : 1]
    // No 320 vai o botão do estilo, só o disco; no 360 vai o contorno, porque ele passa por cima do jogo
    return { name: z.name, scale: z.scale, width, height, leave, exit, ...q, ...m, style: pick(s.name), shades: s.shades, frame: s.frame[i] && frame, extra: [], pics: { a: s.a[i] + ends[0], b: s.b[i] + ends[1], select: 'select' + ends[2], start: 'start' + ends[2] } }
  }
  const l = { width: 480, height: 480, leave: [180, 0, 120, 46], ...z, ...(s.move && s.move[i]), style: pick(s.name), shades: s.shades, frame: s.frame[i], extra: s.extra[i], exit: s.exit[i] }
  l.pics = { a: s.a[i], b: s.b[i], select: 'select', start: 'start' }
  let side = 152
  if (c === null) {
    l.a = [328, 328, side, side]; l.b = [0, 328, side, side]
    l.touch = { ...z.touch, sel: [152, l.press, 84, 480 - l.press], sta: [236, l.press, 84, 480 - l.press], dip: z.dip } // maiores que os desenhos, para o dedo
    return l
  }
  Object.assign(l, c[i])
  if (l.fit) { side = 96; l.pics.a += '_justo'; l.pics.b += '_justo' }
  if (l.pills) { l.pics.select += l.pills; l.pics.start += l.pills }
  l.a = [...l.a, side, side]; l.b = [...l.b, side, side]
  return l
}
