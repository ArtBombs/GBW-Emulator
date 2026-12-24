// Montador mínimo do processador do Game Boy (SM83), só com o que a demo usa.
const R8 = ['b', 'c', 'd', 'e', 'h', 'l', '(hl)', 'a']
const RR = ['bc', 'de', 'hl', 'sp'], RP = ['bc', 'de', 'hl', 'af'], CC = ['nz', 'z', 'nc', 'c']
const ALU = ['add', 'adc', 'sub', 'sbc', 'and', 'xor', 'or', 'cp']
const ROT = ['rlc', 'rrc', 'rl', 'rr', 'sla', 'sra', 'swap', 'srl']
const FIXED = { nop: 0, halt: 0x76, di: 0xf3, ei: 0xfb, ret: 0xc9, reti: 0xd9, daa: 0x27, cpl: 0x2f, scf: 0x37, ccf: 0x3f, rlca: 7, rrca: 15, rla: 0x17, rra: 0x1f,
  'ld (hl+),a': 0x22, 'ld (hl-),a': 0x32, 'ld a,(hl+)': 0x2a, 'ld a,(hl-)': 0x3a, 'ld (de),a': 0x12, 'ld (bc),a': 2, 'ld a,(de)': 0x1a, 'ld a,(bc)': 0x0a, 'jp hl': 0xe9, 'ld sp,hl': 0xf9 }

export function assemble(text, size = 0x8000) {
  const out = new Uint8Array(size), labels = {}, lines = text.split('\n').map((l) => l.replace(/;.*$/, '').trim()).filter(Boolean)
  let pc = 0, pass = 0
  const val = (s) => {
    const r = s.replace(/\$([0-9a-f]+)/gi, '0x$1').replace(/[a-z_][a-z0-9_]*/gi, (w) => {
      if (/^x[0-9a-f]+$/i.test(w)) return w
      if (w in labels) return labels[w]
      if (pass === 0) return 0
      throw Error('símbolo desconhecido: ' + w)
    })
    return Function('return (' + r + ')|0')()
  }
  const b = (...v) => { for (const x of v) out[pc++] = x & 255 }
  const w = (v) => b(v, v >> 8)
  const rel = (s) => { const d = val(s) - (pc + 1); if (pass && (d < -128 || d > 127)) throw Error('jr longe demais: ' + s); b(d) }
  for (pass = 0; pass < 2; pass++) {
    pc = 0
    for (const raw of lines) {
      let m
      if ((m = raw.match(/^(\w+):$/))) { labels[m[1]] = pc; continue }
      if ((m = raw.match(/^(\w+)\s*=\s*(.+)$/))) { labels[m[1]] = val(m[2]); continue }
      const s = raw.replace(/\s*,\s*/g, ',').replace(/\s+/g, ' ')
      const lo = s.toLowerCase()
      if (lo in FIXED) { b(FIXED[lo]); continue }
      const [op, ...rest] = s.split(' '), a = rest.join(' ').split(','), o = op.toLowerCase()
      const x = a[0] ?? '', y = a[1], xl = x.toLowerCase(), yl = (y ?? '').toLowerCase()
      const r = R8.indexOf(xl), q = R8.indexOf(yl), ind = (t) => t.replace(/^\(|\)$/g, '')
      if (o === 'org') pc = val(x)
      else if (o === 'db') a.forEach((v) => b(val(v)))
      else if (o === 'ds') pc += val(x)
      else if (o === 'ld') {
        if (r >= 0 && q >= 0) b(0x40 | (r << 3) | q)
        else if (RR.includes(xl)) { b(1 | (RR.indexOf(xl) << 4)); w(val(y)) }
        else if (r >= 0 && !yl.startsWith('(')) b(6 | (r << 3), val(y))
        else if (xl === 'a') { b(0xfa); w(val(ind(y))) }
        else if (yl === 'a') { b(0xea); w(val(ind(x))) }
        else throw Error(raw)
      } else if (o === 'ldh') xl === 'a' ? b(0xf0, val(ind(y))) : b(0xe0, val(ind(x)))
      else if (o === 'inc' || o === 'dec') { const d = o === 'dec' ? 1 : 0; r >= 0 ? b(4 | d | (r << 3)) : b((d ? 11 : 3) | (RR.indexOf(xl) << 4)) }
      else if (o === 'add' && xl === 'hl') b(9 | (RR.indexOf(yl) << 4))
      else if (ALU.includes(o)) { const k = ALU.indexOf(o), t = y ?? x, i = R8.indexOf(t.toLowerCase()); i >= 0 ? b(0x80 | (k << 3) | i) : b(0xc6 | (k << 3), val(t)) }
      else if (o === 'jr') y ? (b(0x20 | (CC.indexOf(xl) << 3)), rel(y)) : (b(0x18), rel(x))
      else if (o === 'jp') { y ? b(0xc2 | (CC.indexOf(xl) << 3)) : b(0xc3); w(val(y ?? x)) }
      else if (o === 'call') { y ? b(0xc4 | (CC.indexOf(xl) << 3)) : b(0xcd); w(val(y ?? x)) }
      else if (o === 'retc') b(0xc0 | (CC.indexOf(xl) << 3))
      else if (o === 'push' || o === 'pop') b((o === 'push' ? 0xc5 : 0xc1) | (RP.indexOf(xl) << 4))
      else if (['bit', 'res', 'set'].includes(o)) b(0xcb, (['bit', 'res', 'set'].indexOf(o) + 1) << 6 | (val(x) << 3) | q)
      else if (ROT.includes(o)) b(0xcb, (ROT.indexOf(o) << 3) | r)
      else throw Error('instrução desconhecida: ' + raw)
    }
  }
  return { bytes: out, labels }
}
