/** Minimal PNG encoder (8-bit RGB, filter 0). No dependencies. */
import zlib from 'node:zlib'

const TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
    t[n] = c >>> 0
  }
  return t
})()

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(td), 0)
  return Buffer.concat([len, td, crc])
}

/** @param {number} width @param {number} height @param {Buffer} rgb width*height*3 bytes */
export function encodePng(width, height, rgb) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8   // bit depth
  ihdr[9] = 2   // color type: RGB
  ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0
  const raw = Buffer.alloc((width * 3 + 1) * height)
  for (let y = 0; y < height; y++) {
    raw[y * (width * 3 + 1)] = 0
    rgb.copy(raw, y * (width * 3 + 1) + 1, y * width * 3, (y + 1) * width * 3)
  }
  const idat = zlib.deflateSync(raw, { level: 6 })
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))])
}

/** Convert an uncompressed 24/32-bit BMP buffer (as written by SolidWorks SaveBMP) to RGB pixels. */
export function bmpToRgb(buf) {
  if (buf.toString('ascii', 0, 2) !== 'BM') throw new Error('not a BMP')
  const off = buf.readUInt32LE(10)
  const w = buf.readInt32LE(18)
  const h = buf.readInt32LE(22)
  const bits = buf.readUInt16LE(28)
  const comp = buf.readUInt32LE(30)
  if (comp !== 0 && comp !== 3) throw new Error('unsupported BMP compression ' + comp)
  const bytes = bits / 8
  const stride = Math.floor((bits * w + 31) / 32) * 4
  const height = Math.abs(h)
  const rgb = Buffer.alloc(w * height * 3)
  for (let y = 0; y < height; y++) {
    const sy = h > 0 ? height - 1 - y : y
    for (let x = 0; x < w; x++) {
      const p = off + sy * stride + x * bytes
      const o = (y * w + x) * 3
      rgb[o] = buf[p + 2]; rgb[o + 1] = buf[p + 1]; rgb[o + 2] = buf[p]
    }
  }
  return { width: w, height, rgb }
}
