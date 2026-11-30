import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { isLottieJson, LOTTIE_JSON_MAX_BYTES } from './lottie-file'

const sample = JSON.stringify({
  v: '5.7.4',
  fr: 30,
  ip: 0,
  op: 30,
  w: 64,
  h: 64,
  layers: [{ ty: 4, nm: 'shape' }],
})

describe('Lottie JSON uploads', () => {
  it('accepts a Lottie animation document (success path)', () => {
    assert.equal(isLottieJson(sample), true)
    assert.equal(isLottieJson(Buffer.from(sample)), true)
  })

  it('refuses plain JSON, a missing version, and an oversized file (failure path)', () => {
    assert.equal(isLottieJson('{"hello":"world"}'), false)
    assert.equal(isLottieJson('{"v":"","layers":[]}'), false)
    assert.equal(isLottieJson('not json'), false)
    assert.equal(isLottieJson(`{"v":"5","layers":[]}${' '.repeat(LOTTIE_JSON_MAX_BYTES)}`), false)
  })
})
