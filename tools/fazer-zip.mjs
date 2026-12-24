// Monta arquivos .zip para os testes. files: [[nome, bytes, opções]]; opções: { guardar, senha, cortar, extra }.
import { crc32, deflateRawSync } from 'node:zlib'
export function zip(files, note = '') {
  const parts = [], central = []
  let at = 0
  for (const [name, data, o = {}] of files) {
    const n = Buffer.from(name), z = o.guardar ? Buffer.from(data) : deflateRawSync(data, o.zlib), h = Buffer.alloc(30), c = Buffer.alloc(46), extra = Buffer.alloc(o.extra || 0)
    h.writeUInt32LE(0x04034b50); h.writeUInt16LE(20, 4); h.writeUInt16LE((o.senha ? 1 : 0) | 0x800, 6); h.writeUInt16LE(o.guardar ? 0 : 8, 8)
    h.writeUInt32LE(crc32(data) >>> 0, 14); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26); h.writeUInt16LE(extra.length, 28)
    c.writeUInt32LE(0x02014b50); h.copy(c, 6, 4, 28); c.writeUInt32LE(at, 42)
    if (o.cortar) z.fill(0x55, z.length >> 1)
    parts.push(h, n, extra, z); central.push(c, n); at += 30 + n.length + extra.length + z.length
  }
  const dir = Buffer.concat(central), end = Buffer.alloc(22), tail = Buffer.from(note)
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16); end.writeUInt16LE(tail.length, 20)
  return Buffer.concat([...parts, dir, end, tail])
}
