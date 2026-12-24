// Gera "Dunas", o jogo de nave original que vem no app: node tools/gen-dunas.mjs
// Nada aqui vem de jogo comercial. O cabeçalho não traz o logotipo da Nintendo,
// então a ROM não inicia em um Game Boy real, só em emuladores que não o exigem.
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { assemble } from './asm.mjs'

// ---------- gráficos ----------
const W = 256
const bg = Array.from({ length: 144 }, () => new Uint8Array(W))
const BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]
const dither = (x, y, v) => { const f = Math.floor(v), r = v - f; return Math.max(0, Math.min(3, f + (r * 16 > BAYER[y & 3][x & 3] ? 1 : 0))) }
const wave = (x, parts) => parts.reduce((s, [k, a, p]) => s + a * Math.sin((2 * Math.PI * k * x) / W + p), 0)
// céu com lua e estrelas (linhas 16 a 95 rolam devagar)
for (let y = 16; y < 96; y++) for (let x = 0; x < W; x++) bg[y][x] = 0
const stars = [[12, 24], [37, 41], [66, 27], [91, 52], [118, 22], [141, 38], [207, 28], [229, 49], [248, 34], [20, 60], [160, 58], [104, 36], [192, 60]]
for (const [x, y] of stars) { bg[y][x] = 2; if (x % 3 === 0) { bg[y][x + 1] = bg[y][x - 1] = bg[y + 1][x] = bg[y - 1][x] = 1 } }
for (let y = -13; y <= 13; y++) for (let x = -13; x <= 13; x++) { const d = Math.hypot(x, y); if (d <= 12.5) { const e = Math.hypot(x + 5, y - 3) / 14; bg[42 + y][176 + x] = d > 11.5 ? 2 : dither(x + 32, y + 32, 0.15 + e * 0.95) } }
for (let x = 0; x < W; x++) {
  const top = Math.round(74 + wave(x, [[3, 7, 0.4], [7, 4, 1.9], [13, 2, 0.7]]))
  const s = wave(x + 1, [[3, 7, 0.4], [7, 4, 1.9]]) - wave(x, [[3, 7, 0.4], [7, 4, 1.9]])
  for (let y = top; y < 96; y++) bg[y][x] = y === top ? 2 : dither(x & 3, y, (s > 0 ? 1.5 : 1.0))
}
// dunas próximas (linhas 96 a 143 rolam rápido)
for (let x = 0; x < W; x++) {
  const a = Math.round(106 + wave(x, [[2, 5, 1.1], [5, 2, 0.2]])), c = Math.round(124 + wave(x, [[1, 6, 2.6], [4, 3, 0.9]]))
  for (let y = 96; y < 144; y++) {
    if (y < a) bg[y][x] = dither(x & 3, y, 1.45)
    else if (y === a) bg[y][x] = 0
    else if (y < c) bg[y][x] = dither(x & 3, y, y - a < 9 ? 1.0 : 1.5)
    else if (y === c) bg[y][x] = 1
    else bg[y][x] = dither(x & 3, y, y - c < 8 ? 2.2 : 2.6)
  }
}
// placar
const FONT = { D: '#### #   ##   ##   ##   ##   ##### ', U: '#   ##   ##   ##   ##   ##   # ### ', A: ' ### #   ##   #######   ##   ##   #', S: ' #####    #     ###     #    ##### ', R: '#### #   ##   ##### # #  #  # #   #', E: '######    #    #### #    #    #####', T: '#####  #    #    #    #    #    #  ', O: ' ### #   ##   ##   ##   ##   # ### ', B: '#### #   ##   ##### #   ##   ##### ', N: '#   ###  ## # ##  ###   ##   ##   #', C: ' ### #   ##    #    #    #   # ### ', H: '#   ##   ##   #######   ##   ##   #',
  0: ' ### #   ##  ### # ###  ##   # ### ', 1: '  #   ##    #    #    #    #   ### ', 2: ' ### #   #    #   #   #   #   #####', 3: ' ### #   #    #  ##     ##   # ### ', 4: '   #   ##  # # #  # #####   #    # ', 5: '######    ####     #    ##   # ### ', 6: ' ### #    #    #### #   ##   # ### ', 7: '#####    #   #   #    #    #    #  ', 8: ' ### #   ##   # ### #   ##   # ### ', 9: ' ### #   ##   # ####    #    # ### ' }
const glyph = (ch) => { const t = Array.from({ length: 8 }, () => new Uint8Array(8).fill(3)); const g = FONT[ch]; if (g) for (let i = 0; i < 35; i++) if (g[i] === '#') t[((i / 5) | 0) + 1][(i % 5) + 1] = 0; return t }

const tiles = [], index = new Map()
const add = (t) => { const k = t.map((r) => [...r].join('')).join('/'); if (!index.has(k)) { index.set(k, tiles.length); tiles.push(t) } return index.get(k) }
const digit0 = tiles.length
for (let d = 0; d < 10; d++) add(glyph(String(d)))
const blank = add(glyph(' '))
const edge = add(Array.from({ length: 8 }, (_, y) => new Uint8Array(8).fill(y < 5 ? 3 : y === 5 ? 1 : 0)))
const map = new Uint8Array(32 * 18)
const text = 'DUNAS     '
for (let x = 0; x < 32; x++) { map[x] = x >= 1 && x <= 10 ? add(glyph(text[x - 1])) : blank; map[32 + x] = edge }
for (let ty = 2; ty < 18; ty++) for (let tx = 0; tx < 32; tx++) map[ty * 32 + tx] = add(Array.from({ length: 8 }, (_, y) => bg[ty * 8 + y].slice(tx * 8, tx * 8 + 8)))
if (tiles.length > 256) throw Error('blocos demais: ' + tiles.length)
const enc = (t) => t.flatMap((r) => { let lo = 0, hi = 0; for (let i = 0; i < 8; i++) { lo |= (r[i] & 1) << (7 - i); hi |= (r[i] >> 1) << (7 - i) } return [lo, hi] })

export { bg }
export const ROCK = ['................', '.....33333......', '...332111233....', '..32111112223...', '..31112211223...', '.3211233111223..', '.3111231111223..', '.3111111112223..', '.32111113221223.', '..3211133211223.', '..3221111112233.', '..322221122233..', '...3322222233...', '.....333333.....', '................', '................']
const art = (rows) => { const o = []; for (const c of [0, 8]) for (const r of [0, 8]) o.push(...enc(Array.from({ length: 8 }, (_, y) => [...rows[r + y].padEnd(16, '.').slice(c, c + 8)].map((p) => '.123'.indexOf(p))))); return o }
const ship = art(['................', '................', '.33.............', '.3233...........', '.32233..........', '..322133333.....', '..3221111223333.', '333221111122113.', '3.3222222222333.', '..32223333333...', '..3223..........', '.32233..........', '.3233...........', '.33.............', '................', '................'])
const rock = art(ROCK)
const shot = art(['................', '................', '................', '................', '................', '................', '33333333........', '31111113........', '33333333........', '................', '................', '................', '................', '................', '................', '................']).slice(0, 32)
const sprites = [...ship, ...rock, ...shot]

// ---------- programa ----------
const db = (a) => { let s = ''; for (let i = 0; i < a.length; i += 16) s += 'db ' + [...a.slice(i, i + 16)].join(',') + '\n'; return s }
const code = `
flag = $90
keys = $91
nearx = $94
shipx = $96
shipy = $97
shotx = $98
shoty = $99
seed = $9a
hit = $9b
pts0 = $9f
pts1 = $a0
org $40
jp vbl
org $48
jp stat
org $100
nop
jp start
org $150
start:
di
ld sp,$fffe
xor a
ldh ($40),a
ld hl,tilesbg
ld de,$9000
ld bc,${Math.min(tiles.length, 128) * 16}
call copy
ld de,$8800
ld bc,${Math.max(0, tiles.length - 128) * 16 || 16}
call copy
ld hl,tilesobj
ld de,$8000
ld bc,${sprites.length}
call copy
ld hl,mapa
ld de,$9800
ld bc,576
call copy
ld hl,dmasrc
ld de,$ff80
ld bc,10
call copy
ld hl,$c000
ld bc,$200
clr:
xor a
ld (hl+),a
dec bc
ld a,b
or c
jr nz,clr
ld hl,rocks0
ld de,$c100
ld bc,20
call copy
xor a
ldh (flag),a
ldh (nearx),a
ldh (shotx),a
ldh (hit),a
ldh (pts0),a
ldh (pts1),a
ld a,30
ldh (shipx),a
ld a,70
ldh (shipy),a
ld a,$5d
ldh (seed),a
ld a,$e4
ldh ($47),a
ldh ($48),a
ld a,16
ldh ($45),a
ld a,$40
ldh ($41),a
xor a
ldh ($0f),a
ld a,3
ldh ($ff),a
ld a,$87
ldh ($40),a
ei
main:
halt
nop
ldh a,(flag)
and a
jr z,main
xor a
ldh (flag),a
call joy
call mover
call tiro
call pedras
call oam
jr main

copy:
ld a,(hl+)
ld (de),a
inc de
dec bc
ld a,b
or c
jr nz,copy
ret

vbl:
push af
push bc
push hl
call $ff80
xor a
ldh ($43),a
ldh a,(nearx)
inc a
ldh (nearx),a
ld hl,$980f
ldh a,(pts1)
call dois
ldh a,(pts0)
call dois
ld a,1
ldh (flag),a
pop hl
pop bc
pop af
reti
dois:
ld b,a
swap a
and 15
ld (hl+),a
ld a,b
and 15
ld (hl+),a
ret

stat:
push af
ldh a,(nearx)
ldh ($43),a
pop af
reti

joy:
ld a,$20
ldh (0),a
ldh a,(0)
ldh a,(0)
cpl
and 15
ld b,a
ld a,$10
ldh (0),a
ldh a,(0)
ldh a,(0)
cpl
and 15
swap a
or b
ldh (keys),a
ld a,$30
ldh (0),a
ret

mover:
ldh a,(keys)
ld b,a
ldh a,(shipx)
bit 0,b
jr z,m1
cp 144
jr nc,m1
add 2
m1:
bit 1,b
jr z,m2
cp 12
jr c,m2
sub 2
m2:
ldh (shipx),a
ldh a,(shipy)
bit 3,b
jr z,m3
cp 136
jr nc,m3
add 2
m3:
bit 2,b
jr z,m4
cp 36
jr c,m4
sub 2
m4:
ldh (shipy),a
ret

tiro:
ldh a,(shotx)
and a
jr nz,t1
ldh a,(keys)
and $30
retc z
ldh a,(shipy)
ldh (shoty),a
ldh a,(shipx)
add 14
ldh (shotx),a
ret
t1:
add 5
cp 172
jr c,t2
xor a
t2:
ldh (shotx),a
ret

rand:
ldh a,(seed)
srl a
jr nc,r1
xor $b8
r1:
ldh (seed),a
ret

pedras:
ld hl,$c100
ld c,5
p1:
ld a,(hl)
inc hl
inc hl
sub (hl)
dec hl
dec hl
ld (hl),a
cp 200
jr nc,novo
ldh a,(shotx)
and a
jr z,nave
sub (hl)
add 10
cp 20
jr nc,nave
inc hl
ldh a,(shoty)
sub (hl)
dec hl
add 10
cp 20
jr nc,nave
xor a
ldh (shotx),a
ldh a,(pts0)
add 1
daa
ldh (pts0),a
ldh a,(pts1)
adc 0
daa
ldh (pts1),a
jr novo
nave:
ldh a,(shipx)
sub (hl)
add 11
cp 22
jr nc,p2
inc hl
ldh a,(shipy)
sub (hl)
dec hl
add 9
cp 18
jr nc,p2
ld a,24
ldh (hit),a
novo:
ld a,184
ld (hl),a
call rand
and 63
add 44
inc hl
ld (hl),a
call rand
and 1
inc a
inc hl
ld (hl),a
dec hl
dec hl
p2:
inc hl
inc hl
inc hl
inc hl
dec c
jr nz,p1
ldh a,(hit)
and a
ld b,$e4
jr z,p3
dec a
ldh (hit),a
bit 2,a
jr z,p3
ld b,$1b
p3:
ld a,b
ldh ($48),a
ret

oam:
ld de,$c000
ldh a,(shipy)
ld b,a
ldh a,(shipx)
ld c,a
ld l,0
call par
ld hl,$c100
ld a,5
o1:
push af
push hl
ld a,(hl+)
ld c,a
ld b,(hl)
ld l,4
call par
pop hl
inc hl
inc hl
inc hl
inc hl
pop af
dec a
jr nz,o1
ldh a,(shoty)
ld (de),a
inc de
ldh a,(shotx)
ld (de),a
inc de
ld a,8
ld (de),a
inc de
xor a
ld (de),a
ret
par:
ld h,2
q1:
ld a,b
ld (de),a
inc de
ld a,c
ld (de),a
inc de
add 8
ld c,a
ld a,l
ld (de),a
inc de
add 2
ld l,a
xor a
ld (de),a
inc de
dec h
jr nz,q1
ret

dmasrc:
ld a,$c0
ldh ($46),a
ld a,40
dw1:
dec a
jr nz,dw1
ret
rocks0:
db 90,60,1,0, 130,96,2,0, 170,50,1,0, 60,110,1,0, 184,80,2,0
org $1000
tilesbg:
${db(tiles.flatMap(enc))}
org $2400
tilesobj:
${db(sprites)}
mapa:
${db(map)}
`
export function build() {
  const { bytes } = assemble(code)
  bytes.set([...'DUNAS'].map((c) => c.charCodeAt(0)), 0x134)
  bytes[0x147] = 0
  let x = 0; for (let i = 0x134; i <= 0x14c; i++) x = (x - bytes[i] - 1) & 255
  bytes[0x14d] = x
  return bytes
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const rom = build()
  writeFileSync(new URL('../assets/raw/dunas.bin', import.meta.url), rom)
  console.log('assets/raw/dunas.bin:', rom.length, 'bytes,', tiles.length, 'blocos')
}
