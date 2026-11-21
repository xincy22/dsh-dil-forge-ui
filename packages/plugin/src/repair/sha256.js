/**
 * DIL — SHA-256, in one file, for both halves of the plugin.
 *
 * The repair chain keys its dedupe on `sha256(block content + error code set)`,
 * and the same key has to be produced on the Host (Node, which has node:crypto)
 * and in the fence layer (a browser bundle, which does not). A single pure
 * implementation is the only way both sides can agree on one key, so it lives
 * here and both import it.
 *
 * It hashes UTF-8 text only: the repair key never needs binary input, and a
 * binary path would drag in an encoding surface this module does not own.
 *
 * @module dil-plugin/repair/sha256
 */

/** Round constants: the first 32 bits of the fractional parts of cube roots of primes. */
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
])

/** The initial hash state: the first 32 bits of the fractional parts of square roots of primes. */
const H0 = new Uint32Array([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
])

/** Rotate a 32-bit word right. */
function rotr(value, bits) {
  return ((value >>> bits) | (value << (32 - bits))) >>> 0
}

/** UTF-8 bytes for a string; lone surrogates become U+FFFD the way TextEncoder does. */
function utf8(text) {
  const bytes = []
  for (let index = 0; index < text.length; index += 1) {
    let code = text.charCodeAt(index)
    if (code >= 0xd800 && code <= 0xdbff && index + 1 < text.length) {
      const next = text.charCodeAt(index + 1)
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00)
        index += 1
      }
    }
    if (code >= 0xd800 && code <= 0xdfff) code = 0xfffd
    if (code < 0x80) { bytes.push(code); continue }
    if (code < 0x800) {
      bytes.push(0xc0 | (code >>> 6), 0x80 | (code & 0x3f))
      continue
    }
    if (code < 0x10000) {
      bytes.push(0xe0 | (code >>> 12), 0x80 | ((code >>> 6) & 0x3f), 0x80 | (code & 0x3f))
      continue
    }
    bytes.push(
      0xf0 | (code >>> 18),
      0x80 | ((code >>> 12) & 0x3f),
      0x80 | ((code >>> 6) & 0x3f),
      0x80 | (code & 0x3f),
    )
  }
  return Uint8Array.from(bytes)
}

/** Pad one message to a whole number of 512-bit blocks and append its bit length. */
function pad(message) {
  const length = message.length
  const withMarker = length + 1
  const blocks = Math.ceil((withMarker + 8) / 64)
  const padded = new Uint8Array(blocks * 64)
  padded.set(message)
  padded[length] = 0x80
  const bits = length * 8
  const view = new DataView(padded.buffer)
  view.setUint32(padded.length - 8, Math.floor(bits / 0x100000000), false)
  view.setUint32(padded.length - 4, bits >>> 0, false)
  return padded
}

/** Compress one 512-bit block into the working state. */
function compress(state, block, offset, w) {
  const view = new DataView(block.buffer, block.byteOffset, block.byteLength)
  for (let index = 0; index < 16; index += 1) w[index] = view.getUint32(offset + index * 4, false)
  for (let index = 16; index < 64; index += 1) {
    const before15 = w[index - 15]
    const before2 = w[index - 2]
    const s0 = (rotr(before15, 7) ^ rotr(before15, 18) ^ (before15 >>> 3)) >>> 0
    const s1 = (rotr(before2, 17) ^ rotr(before2, 19) ^ (before2 >>> 10)) >>> 0
    w[index] = (w[index - 16] + s0 + w[index - 7] + s1) >>> 0
  }
  let a = state[0]
  let b = state[1]
  let c = state[2]
  let d = state[3]
  let e = state[4]
  let f = state[5]
  let g = state[6]
  let h = state[7]
  for (let index = 0; index < 64; index += 1) {
    const s1 = (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) >>> 0
    const choice = ((e & f) ^ (~e & g)) >>> 0
    const temp1 = (h + s1 + choice + K[index] + w[index]) >>> 0
    const s0 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) >>> 0
    const majority = ((a & b) ^ (a & c) ^ (b & c)) >>> 0
    const temp2 = (s0 + majority) >>> 0
    h = g
    g = f
    f = e
    e = (d + temp1) >>> 0
    d = c
    c = b
    b = a
    a = (temp1 + temp2) >>> 0
  }
  state[0] = (state[0] + a) >>> 0
  state[1] = (state[1] + b) >>> 0
  state[2] = (state[2] + c) >>> 0
  state[3] = (state[3] + d) >>> 0
  state[4] = (state[4] + e) >>> 0
  state[5] = (state[5] + f) >>> 0
  state[6] = (state[6] + g) >>> 0
  state[7] = (state[7] + h) >>> 0
}

/**
 * SHA-256 of one string, as lowercase hex.
 * @param {string} text - the text to hash; any value is stringified the way String() does.
 * @returns {string} 64 hex characters.
 */
export function sha256(text) {
  const bytes = utf8(String(text === undefined || text === null ? '' : text))
  const padded = pad(bytes)
  const state = new Uint32Array(H0)
  const w = new Uint32Array(64)
  for (let offset = 0; offset < padded.length; offset += 64) compress(state, padded, offset, w)
  let hex = ''
  for (let index = 0; index < state.length; index += 1) hex += state[index].toString(16).padStart(8, '0')
  return hex
}
