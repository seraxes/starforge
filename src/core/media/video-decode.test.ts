import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  VIDEO_DELIVERY_MIME,
  VIDEO_MAX_HEIGHT,
  ffmpegDeliveryArgs,
  ffmpegPosterArgs,
  parseFfprobeVideo,
  videoScaleFilter,
} from './video-decode'

describe('video decode flags', () => {
  it('keeps H.264 MP4 delivery, scale-down to 1080, and a poster frame', () => {
    assert.equal(VIDEO_DELIVERY_MIME, 'video/mp4')
    assert.equal(VIDEO_MAX_HEIGHT, 1080)
    assert.equal(videoScaleFilter(), "scale=-2:'min(1080,ih)'")
    const delivery = ffmpegDeliveryArgs('in.mov', 'out.mp4')
    assert.equal(delivery.includes('libx264'), true)
    assert.equal(delivery.includes('aac'), true)
    assert.equal(delivery.includes('out.mp4'), true)
    const poster = ffmpegPosterArgs('out.mp4', 'poster.png')
    assert.equal(poster.includes('1'), true)
    assert.equal(poster.includes('poster.png'), true)
  })

  it('reads duration and size from ffprobe JSON and refuses a missing video stream', () => {
    assert.deepEqual(
      parseFfprobeVideo({
        format: { duration: '1.25' },
        streams: [{ codec_type: 'video', width: 320, height: 240 }],
      }),
      { durationSec: 1.25, durationMs: 1250, width: 320, height: 240 },
    )
    assert.equal(parseFfprobeVideo({ format: { duration: '1.25' }, streams: [] }), null)
    assert.equal(parseFfprobeVideo(null), null)
  })
})
