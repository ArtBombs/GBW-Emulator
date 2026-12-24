// Memória de vídeo do jogo -> camadas que o relógio sabe mover sozinho.
//
// Redesenhar 160x144 pixels por quadro em JavaScript seria lento demais. Então o cenário vira
// uma imagem de 256x256 (o mapa inteiro, que o jogo só desloca) e cada peça móvel vira uma
// imagem pequena. Na maioria dos quadros só muda a posição, e isso o relógio faz por conta.
//
// Jogo que nunca rola a tela usa uma imagem menor, de 160x144, e remendos para o que muda aos poucos.
//
// present() roda a cada imagem e não pode criar objeto nenhum (ver copyRun em gen-core.mjs).
//
// Aqui fica só a conta. Quem cria arquivos e widgets é utils/stage.js, recebido em `io`.
import { HEAD, SPARE, setColor, tgaHead } from './tga'

let M, V, mapD, mapQ, seg, tileD, tileQ, tint // a memória do núcleo em uso (o app tem um por grupo de jogos, em shared/nucleo)

// As 4 cores do jogo, da mais clara para a mais escura. O estilo escolhido pode trocar (io.shades)
const FOUR = [0xe2, 0xec, 0xdc, 0x9d, 0xb5, 0x9a, 0x4c, 0x6b, 0x4f, 0x17, 0x25, 0x1c]
let SHADES = FOUR, OBJ0 = FOUR, OBJ1 = FOUR // cenário e as duas paletas de peças
// Jogo que escolhe as próprias cores (tint, em core.js): SCENE tem todas as paletas dele, 12 bytes cada. São até 4 na tela, uma
// por área. Na imagem, cada área usa um grupo de 4 cores, então mudar de cor é mudar a paleta do arquivo, não os pontos.
// AREA: por lugar dos dois mapas, o que somar a 4 pontos de uma vez. many: há mais de uma área; senão tudo usa a paleta only.
let SCENE = null, many = false, only = 0
const AREA = new Uint32Array(2048), pals = new Uint8Array(8)

/** Paleta do jogo (2 bits por cor) nas 4 primeiras cores do arquivo, ou nas 16, se cada área tem a sua. */
function setPal(b, p, clear, set) {
  if (set === undefined && SCENE !== null) {
    for (let g = 0; g < 4; g++) four(b, g * 4, p, SCENE, (many ? pals[g] : only) * 12)
    return
  }
  four(b, 0, p, set || SHADES, 0)
  // Transparente precisa ser preto: ao ampliar, o relógio soma a cor do ponto transparente ao fundo
  if (clear) b[64] = b[65] = b[66] = b[67] = 0
}
function four(b, first, p, c, from) {
  for (let i = 0; i < 4; i++) { const s = from + ((p >> (i * 2)) & 3) * 3; setColor(b, first + i, c[s], c[s + 1], c[s + 2]) }
}
// 1 byte de um plano de cor -> 4 pixels da esquerda e 4 da direita, já no formato do arquivo
const LEFT = new Uint32Array(256), RIGHT = new Uint32Array(256)
for (let i = 0; i < 256; i++) {
  LEFT[i] = (i >> 7) | (((i >> 6) & 1) << 8) | (((i >> 5) & 1) << 16) | (((i >> 4) & 1) << 24)
  RIGHT[i] = ((i >> 3) & 1) | (((i >> 2) & 1) << 8) | (((i >> 1) & 1) << 16) | ((i & 1) << 24)
}

function layer(w, h, cols, rows) {
  const mem = new ArrayBuffer(HEAD + w * h), b = new Uint8Array(mem)
  tgaHead(b, w, h)
  return { mem, b, px: new Uint32Array(mem), stride: w >> 2, cols, rows, dirty: new Uint8Array(1024), cfg: -1, map: 0, signed: false, pal: -1, scan: false, left: false, tx: 0, ty: 0, stale: false, gap: 0, at: -1e9 }
}
// Os 384 blocos já em pixels. O mapa repete muito os mesmos, então cada um é convertido uma vez só
const art = new Uint32Array(384 * 16), fresh = new Uint8Array(384)
function expand(t) {
  for (var p = 0x8000 + (t << 4), d = t << 4, e = d + 16; d < e; d += 2, p += 2) {
    var a = M[p], b = M[p + 1]
    art[d] = LEFT[a] | (LEFT[b] << 1)
    art[d + 1] = RIGHT[a] | (RIGHT[b] << 1)
  }
  fresh[t] = 1
}
/** Desenha um bloco de 8x8 do mapa na imagem da camada. */
function cell(l, c) {
  var t = M[0x9800 + l.map + c]
  if (l.signed && t < 128) t += 256
  if (fresh[t] === 0) expand(t)
  var px = l.px, s = l.stride - 1, d = (HEAD >> 2) + (c >> 5) * l.stride * 8 + (c & 31) * 2
  if (many && AREA[l.map + c] !== 0) for (var k = AREA[l.map + c], p = t << 4, e = p + 16; p < e; d += s) { px[d++] = art[p++] | k; px[d] = art[p++] | k }
  else for (var p = t << 4, e = p + 16; p < e; d += s) { px[d++] = art[p++]; px[d] = art[p++] }
  l.dirty[c] = 0
  l.stale = true
}
function setup(l, map, signed, pal) {
  const cfg = map | (signed ? 1 : 0)
  if (cfg !== l.cfg) { l.cfg = cfg; l.map = map; l.signed = signed; l.dirty.fill(1); l.scan = l.left = true }
  if (pal !== l.pal) { l.pal = pal; setPal(l.b, pal, false); l.stale = true }
}
const clock = Date.now, imul = Math.imul // cópias locais: nomes do sistema custam caro dentro do pacote do zeus
/** Área (0 a 3) de um ponto da tela, no mapa que aparece ali, com a rolagem dele. */
const where = (x, y, map, sx, sy) => (tint.fixed === 1 ? tint.area[map - 0x9800 + (((y + sy) >> 3) & 31) * 32 + (((x + sx) >> 3) & 31)] : tint.area[((y >> 3) & 31) * 32 + ((x >> 3) & 31)])
const shown = (l, c) => ((c - l.tx) & 31) < l.cols && ((c >> 5) - l.ty & 31) < l.rows
// Blocos que o jogo redesenha sem parar (água, moedas). Em jogo que rola, cada passo desses obrigaria a gravar o cenário
// inteiro. Com o jogo atrasado eles esperam a próxima gravação, ou SLOW vezes o intervalo normal.
const SLOW = 4, beat = new Uint8Array(384), wait = new Uint8Array(384)
let waits = 0, waitAt = 0, beatAt = 0
/** Marca os lugares do mapa que usam o bloco t. */
function uses(l, t) {
  if (l.signed ? t < 128 : t > 255) return
  const map = 0x9800 + l.map
  for (let a = M.indexOf(t & 255, map); a >= 0 && a < map + 1024; a = M.indexOf(t & 255, a + 1)) { l.dirty[a - map] = 1; l.scan = l.left = true }
}
/** Blocos que o jogo trocou desde a última vez. later: só anota, sem desenhar. lazy: os animados podem esperar. */
function changes(l, later, lazy) {
  if (V.tileN > 48) { l.dirty.fill(1); l.scan = l.left = true }
  else for (let i = 0; i < V.tileN; i++) {
    const t = tileQ[i]
    if (lazy && beat[t] > 5) { if (wait[t] === 0) { wait[t] = 1; waits++ } } else uses(l, t)
  }
  const few = V.mapN < 40 && !later
  for (let i = 0; i < V.mapN; i++) {
    const a = mapQ[i]
    if ((a & 1024) !== l.map) continue
    if (few && shown(l, a & 1023)) cell(l, a & 1023)
    else { l.dirty[a & 1023] = 1; l.scan = l.left = true }
  }
}
/** Redesenha os blocos pendentes que estão à vista; os outros esperam aparecer. */
function repaint(l, tx, ty, cols, rows) {
  if (tx !== l.tx || ty !== l.ty || cols > l.cols || rows > l.rows) { l.tx = tx; l.ty = ty; if (l.left) l.scan = true }
  l.cols = cols; l.rows = rows
  if (!l.scan) return
  l.scan = false
  for (let r = 0; r < rows; r++) {
    const from = ((ty + r) & 31) * 32
    for (let c = l.dirty.indexOf(1, from); c >= 0 && c < from + 32; c = l.dirty.indexOf(1, c + 1)) if (((c - tx) & 31) < cols) cell(l, c)
  }
  l.left = l.dirty.indexOf(1) >= 0
}
/** Já que o cenário vai ser gravado, leva junto o que está para entrar na tela. */
function ahead(l) {
  if (l.left) for (let c = l.dirty.indexOf(1), n = 0; c >= 0 && n < 160; c = l.dirty.indexOf(1, c + 1)) {
    if (((c - l.tx + 5) & 31) < l.cols + 10 && ((c >> 5) - l.ty + 4 & 31) < l.rows + 8) { cell(l, c); n++ }
  }
  l.left = l.dirty.indexOf(1) >= 0
}

// ───── remendos ─────
// Em jogo que não rola, quase sempre muda um pedaço pequeno: uma animação, uma peça que encaixou.
// Regravar a tela inteira custa uns 80 ms no relógio, contando o sistema. O remendo é uma imagem
// pequena por cima do trecho que mudou. A que já foi gravada é reaproveitada, então animação que
// se repete não grava nada. Quando faltam remendos, a tela inteira é gravada e eles somem.
function createPatches(io, count) {
  const list = io.patches.map(([w, h], i) => ({ i, w, h, x: 0, y: 0, on: false, stale: false, key: -1, mem: null }))
  const sig = new Int32Array(384), known = new Uint8Array(384), cache = new Map()
  let lastPal = -1
  /** Resumo do desenho de um bloco, refeito só quando o jogo mexe nele. */
  function look(t) {
    if (known[t] === 0) { let h = 7; for (let p = 0x8000 + t * 16, e = p + 16; p < e; p++) h = (h * 31 + M[p]) | 0; sig[t] = h; known[t] = 1 }
    return sig[t]
  }
  /** Identifica a aparência do trecho: mesmos desenhos, mesma chave. */
  function keyOf(p, l) {
    let a = p.w, b = p.h
    for (let y = p.y, end = p.y + p.h; y < end; y++) for (let at = 0x9800 + l.map + y * 32 + p.x, e = at + p.w; at < e; at++) {
      const t = M[at], v = look(l.signed && t < 128 ? t + 256 : t) + (many ? AREA[at - 0x9800] : 0)
      a = (a * 31 + v) | 0; b = (b * 17 + (v >> 3) + (b >>> 13)) | 0
    }
    return (a >>> 0) * 1048576 + (b >>> 12)
  }
  function save(p, l) {
    const w = p.w * 8, h = p.h * 8
    if (p.mem === null) { p.mem = new ArrayBuffer(HEAD + w * h); tgaHead(new Uint8Array(p.mem), w, h) }
    const b = new Uint8Array(p.mem)
    setPal(b, l.pal, false)
    for (let y = p.y; y < p.y + p.h; y++) for (let c = y * 32 + p.x, e = c + p.w; c < e; c++) if (l.dirty[c] === 1) cell(l, c)
    for (let y = 0; y < h; y++) { const from = HEAD + (p.y * 8 + y) * 160 + p.x * 8; b.set(l.b.subarray(from, from + w), HEAD + y * w) }
    count.patches++
    return io.savePatch(p.mem)
  }
  /** Um remendo livre do menor tamanho que serve. Se esse tamanho acabou, é hora de gravar a tela inteira. */
  function free(w, h) {
    let fit = 0
    for (let i = 0; i < list.length; i++) {
      const p = list[i]
      if (p.w < w || p.h < h) continue
      if (fit !== 0 && p.w !== fit) return null
      if (!p.on) return p
      fit = p.w
    }
    return null
  }
  return {
    forget(t) { known[t] = 0 },
    recolor() { lastPal = -1 },
    clear() { for (let i = 0; i < list.length; i++) { list[i].stale = false; if (list[i].on) { list[i].on = false; io.patch(i, '', 0, 0) } } },
    /** Põe na tela o que mudou. 0: nada gravado. 1: gravou remendo. 2: não coube, grave a tela inteira. */
    update(l) {
      if (l.pal !== lastPal) { for (const v of cache.values()) io.dropPatch(v); cache.clear(); lastPal = l.pal }
      let x0 = 99, x1 = -1, y0 = 99, y1 = -1, wrote = 0
      for (let r = 0; r < 18; r++) for (let from = r * 32, c = l.dirty.indexOf(1, from); c >= 0 && c < from + 20; c = l.dirty.indexOf(1, c + 1)) {
        const x = c & 31
        let inside = false
        for (let i = 0; i < list.length; i++) { const p = list[i]; if (p.on && x >= p.x && x < p.x + p.w && r >= p.y && r < p.y + p.h) inside = p.stale = true }
        if (inside) continue
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (r < y0) y0 = r
        y1 = r
      }
      if (x1 >= 0) {
        const p = free(x1 - x0 + 1, y1 - y0 + 1)
        if (p === null) return 2
        p.on = p.stale = true; p.key = -1
        p.x = x0 + p.w > 20 ? 20 - p.w : x0; p.y = y0 + p.h > 18 ? 18 - p.h : y0
      }
      for (let i = 0; i < list.length; i++) {
        const p = list[i]
        if (!p.stale) continue
        p.stale = false
        const k = keyOf(p, l)
        if (k === p.key) continue
        p.key = k
        let src = cache.get(k)
        if (src === undefined) {
          src = save(p, l); wrote = 1; cache.set(k, src)
          if (cache.size > 28) for (const [q, v] of cache) if (!list.some((z) => z.on && z.key === q)) { cache.delete(q); io.dropPatch(v); break }
        }
        count.swaps++
        io.patch(i, src, p.x, p.y)
      }
      return wrote
    },
  }
}

// ───── faixas ─────
// Placar fixo com cenário rolando embaixo: o jogo troca a rolagem no meio da tela. O cenário
// fica com o trecho mais alto, e os outros vão para uma imagem por cima, transparente no resto.
const BAND = 9 // linha, altura, mapa, endereçamento, coluna, linha do mapa, sobra vertical, paleta, sobra horizontal
function createBands() {
  const w = 160, h = 144, mem = new ArrayBuffer(HEAD + w * h), b = new Uint8Array(mem), px = new Uint32Array(mem)
  tgaHead(b, w, h)
  let now = new Int32Array(BAND * 6), old = new Int32Array(BAND * 6), n = 0, was = 0
  const self = { mem, count: 0, due: false, gap: 0, at: -1e9, find, touched, draw }
  function draw(k) {
    const line = now[k], end = line + now[k + 1], map = now[k + 2], tx = now[k + 4], ty = now[k + 5], fx = now[k + 8]
    for (let y = line - now[k + 6], r = 0; y < end; y += 8, r++)
      for (let c = 0; c < (fx ? 21 : 20); c++) {
        const t = M[map + (((ty + r) & 31) << 5) + ((tx + c) & 31)], p = now[k + 3] && t < 128 ? 0x9000 + (t << 4) : 0x8000 + (t << 4)
        for (let i = y < line ? line - y : 0; i < 8 && y + i < end; i++) {
          const lo = M[p + i * 2], hi = M[p + i * 2 + 1]
          if (fx === 0) { const d = (HEAD >> 2) + (y + i) * 40 + c * 2; const g = many ? where(c * 8, y + i, map, tx * 8, ty * 8 - line + now[k + 6]) * 0x04040404 : 0; px[d] = LEFT[lo] | (LEFT[hi] << 1) | g; px[d + 1] = RIGHT[lo] | (RIGHT[hi] << 1) | g }
          else for (let j = 0, x = c * 8 - fx, d = HEAD + (y + i) * 160 + x; j < 8; j++, x++, d++) if (x >= 0 && x < 160) b[d] = ((lo >> (7 - j)) & 1) | (((hi >> (7 - j)) & 1) << 1) | (many ? where(x, y + i, map, tx * 8 + fx, ty * 8 - line + now[k + 6]) << 2 : 0)
        }
      }
  }
  /** Lista as faixas do quadro, fora a principal. Verdadeiro se alguma mudou de lugar. */
  function find(main) {
    n = 0
    if (V.segN > 1 && V.segN < 8) for (let i = 0; i < V.segN && n < 6; i++) {
      const s = i * 7, line = seg[s], h = (i + 1 < V.segN ? seg[s + 7] : 144) - line
      if (s === main || h < 4) continue
      const k = n++ * BAND, lcdc = seg[s + 1], y = line + seg[s + 2]
      now[k] = line; now[k + 1] = h; now[k + 2] = lcdc & 8 ? 0x9c00 : 0x9800; now[k + 3] = lcdc & 16 ? 0 : 1
      now[k + 4] = seg[s + 3] >> 3; now[k + 5] = (y >> 3) & 31; now[k + 6] = y & 7; now[k + 7] = lcdc & 1 ? seg[s + 4] : 0; now[k + 8] = seg[s + 3] & 7
    }
    self.count = n
    let same = n === was
    for (let i = 0; same && i < n * BAND; i++) if (now[i] !== old[i]) same = false
    if (same) return false
    for (let i = 0; i < n * BAND; i++) old[i] = now[i]
    was = n
    return true
  }
  /** O jogo mexeu em algum bloco que aparece nas faixas? */
  function touched() {
    for (let q = 0; q < n; q++) {
      const k = q * BAND, map = now[k + 2], rows = (now[k + 1] + now[k + 6] + 7) >> 3
      for (let i = 0; i < V.mapN; i++) { const a = mapQ[i]; if (0x9800 + (a & 1024) === map && (((a & 1023) >> 5) - now[k + 5] & 31) < rows) return true }
      if (V.tileN > 48) return true
      for (let i = 0; i < V.tileN; i++) {
        const t = tileQ[i]
        if (now[k + 3] ? t < 128 : t > 255) continue
        for (let r = 0; r < rows; r++) { const a = map + ((now[k + 5] + r & 31) << 5), f = M.indexOf(t & 255, a); if (f >= 0 && f < a + 32) return true }
      }
    }
    return false
  }
  self.paint = () => {
    b.fill(16, HEAD) // cor 16 = transparente
    setPal(b, now[7], false)
    for (let q = 0; q < n; q++) draw(q * BAND)
  }
  return self
}

export function createVideo(io, core) {
  M = core.M; V = core.V; mapD = core.mapD; mapQ = core.mapQ; seg = core.seg; tileD = core.tileD; tileQ = core.tileQ; tint = core.tint
  SHADES = io.shades || FOUR
  OBJ0 = io.objects ? io.objects[0] : SHADES; OBJ1 = io.objects ? io.objects[1] : SHADES
  const two = OBJ0 !== OBJ1
  SCENE = io.scene || null; many = false; only = 0; AREA.fill(0)
  let seen = -1, down = 0 // última mudança de cores já aplicada; em que altura da tela estava a janela, em blocos
  beat.fill(0); wait.fill(0); fresh.fill(0); waits = beatAt = 0
  let bg = layer(160, 144, 20, 18), flat = true
  let win = null, winOn = false, bands = null, bandsOn = false
  let bar = null // janela baixa, como a barra de pontos: imagem de 3 blocos de altura, bem mais barata de gravar
  // O jogo costuma redesenhar o personagem no mesmo lugar da memória a cada passo: reconhecendo pelo desenho, e não pelo lugar, o
  // passo que já apareceu usa a imagem que já está gravada. Cada bloco vira dois números de 32 bits, sem guardar nada por desenho
  // já visto: a tabela que havia aqui só crescia, e jogo de luta tem milhares de desenhos.
  const lookA = new Int32Array(256), lookB = new Int32Array(256), seenTile = new Uint8Array(256)
  function look(t) {
    var a = 0x2545f491, b = 0x6c8e9cf5, p = 0x8000 + t * 16, e = p + 16, v = 0
    for (; p < e; p++) { v = M[p] + 1; a = imul(a ^ v, 0x01000193); b = imul(b ^ v, 0x5bd1e995); b ^= b >>> 15 }
    lookA[t] = a ^ (a >>> 16); lookB[t] = b; seenTile[t] = 1
  }
  /** Aparência da peça num número só, de 52 bits: um ou dois blocos e as opções dela (menos de 65536). */
  function face(tile, tall, opts) {
    if (seenTile[tile] === 0) look(tile)
    if (tall && seenTile[tile + 1] === 0) look(tile + 1)
    var a = imul(lookA[tile] ^ opts, 0x2c1b3c6d), b = imul(lookB[tile] + opts, 0x297a2d39)
    a ^= a >>> 15; b ^= b >>> 13
    if (tall) { a = imul(a ^ lookA[tile + 1], 0x5bd1e995); b = imul(b ^ lookB[tile + 1], 0x01000193); a ^= a >>> 15; b ^= b >>> 13 }
    return (a >>> 0) * 1048576 + (b >>> 12)
  }
  const cache = new Map() // aparência da peça -> endereço da imagem ('' = invisível)
  // A peça s tem os widgets s*each, s*each+1…; cur[s] é o da vez. Só ele pode estar visível
  const each = io.spare || SPARE, LOT = 40 * each, key = new Float64Array(LOT).fill(-1), px = new Int16Array(LOT).fill(-999), py = new Int16Array(LOT).fill(-999), age = new Int32Array(LOT)
  const cur = new Uint8Array(40), on = new Uint8Array(40), empty = new Uint8Array(LOT)
  for (let s = 0; s < 40; s++) cur[s] = s * each
  let turn = 0, behind = 0, spot = 0 // há peça atrás do cenário; e a rolagem na última vez que elas foram vistas
  // swaps: imagens abertas; flips: figuras prontas que só apareceram
  // busy, flip e calm: tempo do sistema nas passadas com imagem aberta, só com figura pronta e sem nada disso
  const count = { lost: 0, why: null, bg: 0, sprites: 0, patches: 0, swaps: 0, flips: 0, busy: 0, busyN: 0, flip: 0, flipN: 0, calm: 0, calmN: 0 }
  let swapped = 0, flipped = 0
  const patches = createPatches(io, count)
  // Gravar imagem é caro, e o sistema ainda gasta para abri-la depois. Cada camada espera um múltiplo
  // desse tempo todo até a próxima gravação: 5 vezes se o jogo está atrasado, 2 se está em dia.
  let every = 80, times = 5, wrote = null, spent = 0
  let hurry = false, since = 0 // o jogo mexeu no mapa; quando a mudança pendente começou
  const pace = (cost) => (every === 0 ? 0 : cost * times > every ? cost * times : every)
  const mark = (l, cost) => { l.gap = pace(cost); if (cost > 0) { wrote = l; spent = cost } }

  /** O jogo trocou as cores da cena: só a paleta das imagens, ou também as áreas. */
  function recolor() {
    seen = tint.n
    let one = true
    for (let c = 1; c < (tint.fixed === 1 ? 2048 : 1024); c++) if (tint.area[c] !== tint.area[0]) { one = false; break }
    for (let i = 0; i < 8; i++) pals[i] = tint.ids[i]
    only = pals[tint.area[0]]
    many = !one
    areas(0, 0, 0); areas(1024, 0, 0); down = 0
    for (const l of [bg, win, bar]) if (l !== null) l.pal = -1
    patches.recolor()
    if (bands !== null) bands.due = true
    V.oam = 1
  }
  /** Área de cada lugar de um mapa. tx e ty: onde ele começa na tela, em blocos. Só o que mudou é redesenhado. */
  function areas(map, tx, ty) {
    for (let c = 0; c < 1024; c++) {
      const v = !many ? 0 : tint.area[tint.fixed === 1 ? map + c : (((c >> 5) + ty) & 31) * 32 + ((c + tx) & 31)] * 0x04040404
      if (AREA[map + c] === v) continue
      AREA[map + c] = v
      if (bg.map === map) { bg.dirty[c] = 1; bg.scan = bg.left = true }
      if (win !== null && win.map === map) { win.dirty[c] = 1; win.scan = win.left = true }
      if (bar !== null && bar.map === map) { bar.dirty[c] = 1; bar.scan = bar.left = true }
    }
  }

  const rooms = [null, null] // onde a peça é montada antes de gravar: sempre o mesmo lugar, um por altura
  function sprite(k, tile, at, pal, tall, set) {
    let src = cache.get(k)
    if (typeof src === 'string') return src
    // A peça já sai no tamanho da tela: ampliada pelo relógio, ela custa mais e o transparente falha
    const rows = tall ? 16 : 8, S = io.scale, w = 8 * S, h = rows * S, wide = (w + 15) & ~15, len = HEAD + h * wide, b = rooms[tall ? 1 : 0] || (rooms[tall ? 1 : 0] = new Uint8Array(len))
    let any = 0
    for (let y = 0, d = HEAD, last = -1; y < h; y++, d += wide) {
      const r = (y / S) | 0
      if (r === last) { b.copyWithin(d, d - wide, d); continue }
      last = r
      const p = 0x8000 + tile * 16 + (at & 64 ? rows - 1 - r : r) * 2, lo = M[p], hi = M[p + 1]
      any |= lo | hi
      for (let x = 0; x < w; x++) { const c = (x / S) | 0, q = at & 32 ? c : 7 - c; b[d + x] = ((lo >> q) & 1) | (((hi >> q) & 1) << 1) }
    }
    src = ''
    if (any) { tgaHead(b, wide, h); setPal(b, pal, true, set); src = io.saveSprite(b.buffer, len); count.sprites++ }
    cache.set(k, src)
    if (cache.size > 200) for (const q of cache.keys()) if (q !== k && key.indexOf(q) < 0) { src = cache.get(q); cache.delete(q); if (src) io.dropSprite(src); break }
    src = cache.get(k)
    return src
  }

  /** A peça marcada para ficar atrás do cenário está toda sobre blocos cheios? Então o aparelho não a mostraria. */
  function covered(x, y, h, lcdc) {
    if ((lcdc & 1) === 0) return false
    var map = lcdc & 8 ? 0x9c00 : 0x9800, r = y >> 3, r1 = (y + h - 1) >> 3, c1 = (x + 7) >> 3, c = 0, p = 0, e = 0
    for (; r <= r1; r++) for (c = x >> 3; c <= c1; c++) {
      p = M[map + ((r & 31) << 5) + (c & 31)]
      p = (lcdc & 16 || p > 127 ? 0x8000 : 0x9000) + (p << 4)
      for (e = p + 16; p < e; p += 2) if ((M[p] | M[p + 1]) !== 255) return false
    }
    return true
  }

  /** Leva para a tela o estado atual do jogo. now em ms; least = intervalo mínimo entre cenários; late = o jogo está atrasado. */
  function present(now, least, late) {
    every = least; times = late === false ? 2 : 5
    swapped = count.swaps + count.bg; flipped = count.flips
    // O trecho mais alto da tela é o cenário; os outros viram faixas
    let k = 0
    if (V.segN > 1) { let best = 0; for (let i = 0; i < V.segN; i++) { const h = (i + 1 < V.segN ? seg[(i + 1) * 7] : 144) - seg[i * 7]; if (h > best) { best = h; k = i * 7 } } }
    const lcdc = seg[k + 1], scy = seg[k + 2], scx = seg[k + 3], wy = seg[k + 5], wx = seg[k + 6] - 7
    if ((lcdc & 128) === 0) return // tela desligada (o jogo está trocando de fase): fica a imagem anterior
    const signed = (lcdc & 16) === 0, pal = lcdc & 1 ? seg[k + 4] : 0
    if (SCENE !== null && seen !== tint.n) recolor()
    if (flat && (scx | scy) !== 0) { flat = false; bg = null; bg = layer(256, 256, 20, 18); patches.clear() } // o jogo rola: mapa inteiro
    setup(bg, lcdc & 8 ? 1024 : 0, signed, pal)
    const useWin = (lcdc & 33) === 33 && wy < 144 && wx < 160
    const low3 = wy > 119
    if (useWin) {
      if (low3 && bar === null) bar = layer(160, 24, 20, 3)
      if (!low3 && win === null) win = layer(160, 144, 20, 18)
      setup(low3 ? bar : win, lcdc & 64 ? 1024 : 0, signed, pal)
      // áreas presas à tela: se a janela desce, os lugares dela mudam de área
      if (many && tint.fixed === 0 && ((lcdc >> 6) & 1) !== ((lcdc >> 3) & 1) && down !== (wy + 4) >> 3) { down = (wy + 4) >> 3; areas(lcdc & 64 ? 1024 : 0, 0, down) }
    }
    if (V.segN > 1 && bands === null) bands = createBands()
    if (bands !== null) {
      const moved = bands.find(k)
      if (bands.count && (moved || ((V.mapN || V.tileN) && bands.touched()))) bands.due = true
    }
    // Animação troca vários desenhos em quadros seguidos: espera a leva acabar e mostra tudo de uma vez
    const settled = V.tileN === 0
    if (V.mapN || V.tileN) {
      for (let i = 0; i < V.tileN; i++) fresh[tileQ[i]] = 0
      if (since === 0) since = now
      if (V.mapN) hurry = true
      if (now - beatAt > 4000) { beatAt = now; for (let i = 0; i < 384; i++) beat[i] >>= 1 }
      for (let i = 0; i < V.tileN; i++) if (beat[tileQ[i]] < 200) beat[tileQ[i]]++
      if (waits === 0) waitAt = now
      changes(bg, flat, !flat && times === 5)
      if (win !== null) changes(win)
      if (bar !== null) changes(bar)
      for (let i = 0; i < V.mapN; i++) mapD[mapQ[i]] = 0
      for (let i = 0; i < V.tileN; i++) { const t = tileQ[i]; tileD[t] = 0; patches.forget(t); if (t < 256) { seenTile[t] = 0; V.oam = 1 } }
      V.mapN = V.tileN = 0
    }
    if (flat) {
      if ((bg.scan || bg.stale) && now - bg.at >= bg.gap && (settled || hurry || bg.stale || every === 0 || now - since > 100)) {
        const t = clock(), did = bg.stale ? 2 : patches.update(bg)
        if (did === 2) { bg.scan = true; repaint(bg, 0, 0, 20, 18); count.bg++; io.saveBg(bg.mem, true); patches.clear() }
        bg.scan = bg.stale = hurry = false; bg.at = now; since = 0
        mark(bg, did ? clock() - t + 1 : 0)
      }
    } else {
      const free = now - bg.at >= bg.gap
      if (waits > 0 && free && (bg.stale || times !== 5 || now - waitAt > bg.gap * SLOW)) { waits = 0; for (let t = 0; t < 384; t++) if (wait[t] === 1) { wait[t] = 0; uses(bg, t) } }
      repaint(bg, scx >> 3, scy >> 3, scx & 7 ? 21 : 20, scy & 7 ? 19 : 18)
      if (bg.stale && free) { const t = clock(); ahead(bg); bg.stale = false; bg.at = now; count.bg++; io.saveBg(bg.mem, false); mark(bg, clock() - t + 1) }
      io.scroll(scx, scy)
    }
    if (bands !== null) {
      if (bands.count && bands.due && now - bands.at >= bands.gap) { const t = clock(); bands.due = false; bands.at = now; bands.paint(); count.bg++; io.saveBands(bands.mem); mark(bands, clock() - t + 1) }
      if ((bands.count > 0) !== bandsOn) { bandsOn = bands.count > 0; io.bands(bandsOn) }
    }
    if (useWin) {
      const l = low3 ? bar : win
      repaint(l, 0, 0, 20, l.b.length > 9999 ? 18 : 3)
      if (l.stale && now - l.at >= l.gap) { const t = clock(); l.stale = false; l.at = now; count.bg++; io.saveWin(l.mem, low3); mark(l, clock() - t + 1) }
      io.window(true, wx, wy, low3); winOn = true
    } else if (winOn) { io.window(false, 0, 0, false); winOn = false }

    if (V.oam === 0 && lcdc === present.lcdc && (behind === 0 || scx + scy * 256 === spot)) return
    V.oam = 0; present.lcdc = lcdc; behind = 0; spot = scx + scy * 256
    const tall = (lcdc & 4) !== 0, low = tall ? 0 : 8
    turn++
    for (let s = 0, o = 0xfe00; s < 40; s++, o += 4) {
      const y = M[o], x = M[o + 1]
      if (y <= low || y > 159 || x === 0 || x > 167 || (lcdc & 2) === 0) { if (on[s] === 1) { on[s] = 0; io.show(cur[s], false) } continue }
      const at = M[o + 3]
      if (at > 127) behind = 1
      if (at > 127 && V.segN === 1 && !(useWin && y > wy && x > wx) && covered(x - 8 + scx, y - 16 + scy, tall ? 16 : 8, lcdc)) { if (on[s] === 1) { on[s] = 0; io.show(cur[s], false) } continue }
      const tile = tall ? M[o + 2] & 254 : M[o + 2], p = M[at & 16 ? 0xff49 : 0xff48] & 252
      // Yellow: a própria peça diz a paleta. Red e Blue: a da área onde está o meio dela
      const tone = SCENE === null ? 0 : tint.fixed === 1 ? pals[4 + (at & 3)] : !many ? only : pals[useWin && y - (tall ? 8 : 12) >= wy && x - 4 >= wx ? where(x - 4, y - (tall ? 8 : 12), lcdc & 64 ? 0x9c00 : 0x9800, -wx, -wy) : where(x - 4, y - (tall ? 8 : 12), lcdc & 8 ? 0x9c00 : 0x9800, scx, scy)]
      const q = face(tile, tall, ((at & 0x60) >> 5) + p + (tall ? 256 : 0) + (two && at & 16 ? 512 : 0) + tone * 1024)
      let w = cur[s]
      if (q !== key[w]) {
        // Já está aberta em outro widget desta peça? Senão, usa o que está parado há mais tempo
        const from = s * each, end = from + each, was = w
        let old = -1
        for (w = from; w < end && key[w] !== q; w++) if (w !== was && (old < 0 || age[w] < age[old])) old = w
        if (w === end) {
          w = old < 0 ? was : old
          let src = ''
          // Uma imagem que não gravou não pode levar as outras peças junto: esta fica como estava, e o próximo quadro tenta de novo
          try { src = sprite(q, tile, at, p, tall, SCENE !== null ? SCENE.subarray(tone * 12, tone * 12 + 12) : at & 16 ? OBJ1 : OBJ0) } catch (e) { count.lost++; count.why = e; V.oam = 1; continue }
          key[w] = q; empty[w] = src ? 0 : 1
          if (src) { count.swaps++; io.source(w, src) }
        } else if (on[s] === 1) count.flips++
        if (on[s] === 1) { on[s] = 0; io.show(was, false) }
        cur[s] = w
      }
      age[w] = turn
      if (empty[w] === 1) continue
      if (x !== px[w] || y !== py[w]) { px[w] = x; py[w] = y; io.move(w, x - 8, y - 16) }
      if (on[s] === 0) { on[s] = 1; io.show(w, true) }
    }
  }
  present.lcdc = -1
  /** ms que o sistema levou depois do último present: abrir a imagem nova também conta. */
  const after = (ms) => {
    if (wrote !== null) { wrote.gap = pace(spent + ms); wrote = null }
    if (count.swaps + count.bg !== swapped) { count.busy += ms; count.busyN++ } else if (count.flips !== flipped) { count.flip += ms; count.flipN++ } else { count.calm += ms; count.calmN++ }
  }
  return { present, after, count, rolls: () => !flat }
}
