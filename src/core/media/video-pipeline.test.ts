import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { normalizeMediaPipelineRules } from './pipeline'
import {
  DEFAULT_VIDEO_PIPELINE_RULES,
  VIDEO_MIB,
  normalizeVideoPipelineRules,
  videoUploadByteCap,
  videoUploadDurationCap,
  videoUploadMiBToBytes,
} from './video-pipeline'

describe('VideoPipelineRules', () => {
  it('keeps the standing admin and member caps', () => {
    assert.equal(DEFAULT_VIDEO_PIPELINE_RULES.adminMaxUploadBytes, 100 * VIDEO_MIB)
    assert.equal(DEFAULT_VIDEO_PIPELINE_RULES.adminMaxDurationSec, 180)
    assert.equal(DEFAULT_VIDEO_PIPELINE_RULES.memberMaxUploadBytes, 50 * VIDEO_MIB)
    assert.equal(DEFAULT_VIDEO_PIPELINE_RULES.memberMaxDurationSec, 60)
    assert.equal(DEFAULT_VIDEO_PIPELINE_RULES.maxHeight, 1080)
    assert.equal(DEFAULT_VIDEO_PIPELINE_RULES.crf, 23)
    assert.equal(DEFAULT_VIDEO_PIPELINE_RULES.videoBitrateKbps, 0)
    assert.equal(DEFAULT_VIDEO_PIPELINE_RULES.audioBitrateKbps, 128)
    assert.equal(videoUploadByteCap('admin'), 100 * VIDEO_MIB)
    assert.equal(videoUploadDurationCap('member'), 60)
  })

  it('fills missing caps from defaults and clamps posted values', () => {
    assert.deepEqual(normalizeVideoPipelineRules(null), DEFAULT_VIDEO_PIPELINE_RULES)
    const clamped = normalizeVideoPipelineRules({
      adminMaxUploadBytes: 0,
      adminMaxDurationSec: 99999,
      memberMaxUploadBytes: 12.4 * VIDEO_MIB,
      memberMaxDurationSec: 0,
      maxHeight: 12,
      crf: 99,
      videoBitrateKbps: -4,
      audioBitrateKbps: 8,
    })
    assert.equal(clamped.adminMaxUploadBytes, 1 * VIDEO_MIB)
    assert.equal(clamped.adminMaxDurationSec, 3600)
    assert.equal(clamped.memberMaxUploadBytes, 12 * VIDEO_MIB)
    assert.equal(clamped.memberMaxDurationSec, 1)
    assert.equal(clamped.maxHeight, 240)
    assert.equal(clamped.crf, 36)
    assert.equal(clamped.videoBitrateKbps, 0)
    assert.equal(clamped.audioBitrateKbps, 64)
    assert.equal(videoUploadMiBToBytes('80', 100 * VIDEO_MIB), 80 * VIDEO_MIB)
  })

  it('stores video caps on the existing Media Settings document', () => {
    const missing = normalizeMediaPipelineRules({ maxWidth: 1280 })
    assert.deepEqual(missing.video, DEFAULT_VIDEO_PIPELINE_RULES)
    assert.equal(missing.maxWidth, 1280)
    const saved = normalizeMediaPipelineRules({
      maxWidth: 1280,
      video: {
        adminMaxUploadBytes: 80 * VIDEO_MIB,
        adminMaxDurationSec: 90,
        memberMaxUploadBytes: 20 * VIDEO_MIB,
        memberMaxDurationSec: 30,
        maxHeight: 720,
        crf: 28,
        videoBitrateKbps: 1500,
        audioBitrateKbps: 96,
      },
    })
    assert.equal(saved.video.adminMaxUploadBytes, 80 * VIDEO_MIB)
    assert.equal(saved.video.adminMaxDurationSec, 90)
    assert.equal(saved.video.memberMaxUploadBytes, 20 * VIDEO_MIB)
    assert.equal(saved.video.memberMaxDurationSec, 30)
    assert.equal(saved.video.maxHeight, 720)
    assert.equal(saved.video.crf, 28)
    assert.equal(saved.video.videoBitrateKbps, 1500)
    assert.equal(saved.video.audioBitrateKbps, 96)
    assert.equal(saved.maxWidth, 1280)
  })
})
