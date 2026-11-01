import { describe, expect, it } from 'vitest'
import { decodeBase64 } from '../base64'

describe('prepared SDF byte decoding', () => {
  it.each([0, 1, 2, 3, 256, 65537])('preserves all byte values at length %i', (length) => {
    const bytes = Uint8Array.from({ length }, (_, i) => i % 256)
    expect(decodeBase64(Buffer.from(bytes).toString('base64'))).toEqual(bytes)
  })

  it('rejects malformed base64 rather than silently changing the glyph data', () => {
    expect(() => decodeBase64('not base64!')).toThrow()
  })
})
