import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { mapsClientDoorSource } from './write-client-door'

describe('maps client door', () => {
  it('pass: missing package re-exports the local stub', () => {
    const source = mapsClientDoorSource(false)
    assert.match(source, /from '\.\/optional-client-stub'/)
    assert.equal(source.includes('@seraxes/module-maps'), false)
  })

  it('pass: installed package re-exports the Maps client door', () => {
    const source = mapsClientDoorSource(true)
    assert.match(source, /from '@seraxes\/module-maps\/api'/)
  })
})
