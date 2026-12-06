import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  isAlreadyPublished,
  isOptionalModulePackage,
} from './lib/publish-module-packages.mts'

describe('publish optional module packages', () => {
  it('publishes optional @seraxes modules and skips consent', () => {
    assert.equal(isOptionalModulePackage('module-audit', '@seraxes/module-audit'), true)
    assert.equal(isOptionalModulePackage('module-consent', '@seraxes/module-consent'), false)
    assert.equal(isOptionalModulePackage('module-social', '@other/module-social'), false)
    assert.equal(isOptionalModulePackage('not-a-module', '@seraxes/module-audit'), false)
  })

  it('treats an already-published version as success', () => {
    assert.equal(
      isAlreadyPublished('npm error 403 Cannot publish over the previously published versions'),
      true,
    )
    assert.equal(isAlreadyPublished('npm error code E404 not found'), false)
  })
})
