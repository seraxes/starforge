import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { createConsoleMusicProvider } from './console'
import { getMusicProvider, listMusicProviders } from './catalog'
import { createEpidemicMusicProvider } from './epidemic'
import { musicPartnerUserId, normalizeMusicSearchQuery } from './query'
import {
  consoleMusicReady,
  listReadyMusicProviderIds,
  musicCatalogReady,
} from './resolve'
import { createSoundstripeMusicProvider } from './soundstripe'
import type { MusicFetch } from './types'

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('MusicCatalogPort resolve', () => {
  it('success: console is ready outside production when no vendor key is set', () => {
    const env = { NODE_ENV: 'development' } as NodeJS.ProcessEnv
    assert.equal(consoleMusicReady(env), true)
    assert.equal(musicCatalogReady(env), true)
    assert.deepEqual(listReadyMusicProviderIds(env), ['console'])
    const providers = listMusicProviders({ env })
    assert.equal(providers.length, 1)
    assert.equal(providers[0]?.id, 'console')
  })

  it('failure: production without a vendor key is not ready', () => {
    const env = { NODE_ENV: 'production' } as NodeJS.ProcessEnv
    assert.equal(consoleMusicReady(env), false)
    assert.equal(musicCatalogReady(env), false)
    assert.deepEqual(listReadyMusicProviderIds(env), [])
    assert.equal(getMusicProvider('console', { env }), null)
  })

  it('success: both vendor keys make both adapters ready', () => {
    const env = {
      NODE_ENV: 'production',
      SOUNDSTRIPE_API_KEY: 'ss-test',
      EPIDEMIC_SOUND_API_KEY: 'es-test',
    } as NodeJS.ProcessEnv
    assert.deepEqual(listReadyMusicProviderIds(env), ['soundstripe', 'epidemic'])
    assert.equal(consoleMusicReady(env), false)
  })
})

describe('Console music adapter', () => {
  it('success: search returns a matching local track', async () => {
    const env = { NODE_ENV: 'development' } as NodeJS.ProcessEnv
    const provider = createConsoleMusicProvider(env)
    const result = await provider.search({ q: 'night' })
    assert.equal(result.ok, true)
    if (!result.ok) return
    assert.equal(result.tracks.length, 1)
    assert.equal(result.tracks[0]?.trackId, 'console-night-drive')
  })

  it('failure: empty query is refused', async () => {
    const env = { NODE_ENV: 'development' } as NodeJS.ProcessEnv
    const provider = createConsoleMusicProvider(env)
    const result = await provider.search({ q: '' })
    assert.equal(result.ok, false)
  })
})

describe('MusicCatalogPort query', () => {
  it('failure: empty search query is refused', () => {
    const result = normalizeMusicSearchQuery('   ')
    assert.equal(result.ok, false)
  })

  it('failure: partner user id drops an email', () => {
    assert.equal(musicPartnerUserId('member@example.com'), 'anon')
    assert.equal(musicPartnerUserId('user-42'), 'user-42')
  })
})

describe('Soundstripe adapter', () => {
  const env = {
    NODE_ENV: 'test',
    SOUNDSTRIPE_API_KEY: 'ss-test',
  } as NodeJS.ProcessEnv

  it('success: search maps JSON:API songs to catalog tracks', async () => {
    const fetchImpl: MusicFetch = async (url) => {
      assert.match(String(url), /api\.soundstripe\.com\/v1\/songs/)
      return jsonResponse(200, {
        data: [
          {
            id: '12622',
            type: 'songs',
            attributes: { title: 'The Dread' },
            relationships: {
              artists: { data: [{ id: '1', type: 'artists' }] },
              audio_files: { data: [{ id: '9', type: 'audio_files' }] },
            },
          },
        ],
        included: [
          { id: '1', type: 'artists', attributes: { name: 'North Field' } },
          {
            id: '9',
            type: 'audio_files',
            attributes: {
              duration: 20.2,
              versions: {
                mp3: 'https://cdn.example/dread.mp3',
                wav: 'https://cdn.example/dread.wav',
              },
            },
          },
        ],
      })
    }
    const provider = createSoundstripeMusicProvider({ env, fetchImpl })
    const result = await provider.search({ q: 'dread', limit: 5 })
    assert.equal(result.ok, true)
    if (!result.ok) return
    assert.equal(result.tracks.length, 1)
    assert.equal(result.tracks[0]?.trackId, '12622')
    assert.equal(result.tracks[0]?.title, 'The Dread')
    assert.equal(result.tracks[0]?.artist, 'North Field')
    assert.equal(result.tracks[0]?.durationSec, 20.2)
  })

  it('success: preview returns the MP3 URL and omits WAV', async () => {
    const fetchImpl: MusicFetch = async () =>
      jsonResponse(200, {
        data: {
          id: '12622',
          type: 'songs',
          attributes: { title: 'The Dread' },
          relationships: {
            artists: { data: [{ id: '1', type: 'artists' }] },
            audio_files: { data: [{ id: '9', type: 'audio_files' }] },
          },
        },
        included: [
          { id: '1', type: 'artists', attributes: { name: 'North Field' } },
          {
            id: '9',
            type: 'audio_files',
            attributes: {
              duration: 20.2,
              versions: {
                mp3: 'https://cdn.example/dread.mp3',
                wav: 'https://cdn.example/dread.wav',
              },
            },
          },
        ],
      })
    const provider = createSoundstripeMusicProvider({ env, fetchImpl })
    const result = await provider.preview('12622')
    assert.equal(result.ok, true)
    if (!result.ok) return
    assert.equal(result.preview.kind, 'mp3')
    assert.equal(result.preview.url, 'https://cdn.example/dread.mp3')
    assert.equal(result.preview.url.includes('.wav'), false)
  })

  it('failure: a 401 search writes no tracks', async () => {
    const fetchImpl: MusicFetch = async () => jsonResponse(401, { error: 'no' })
    const provider = createSoundstripeMusicProvider({ env, fetchImpl })
    const result = await provider.search({ q: 'dread' })
    assert.equal(result.ok, false)
  })
})

describe('Epidemic Sound adapter', () => {
  const env = {
    NODE_ENV: 'test',
    EPIDEMIC_SOUND_API_KEY: 'es-test',
  } as NodeJS.ProcessEnv

  it('success: search maps tracks and sends a partner user id', async () => {
    const fetchImpl: MusicFetch = async (url, init) => {
      assert.match(String(url), /api\.epidemicsound\.com\/v0\/tracks\/search/)
      const headers = new Headers(init?.headers)
      assert.equal(headers.get('x-partner-user-id'), 'user-42')
      assert.equal(headers.get('Authorization'), 'Bearer es-test')
      return jsonResponse(200, {
        tracks: [
          {
            id: '3f8a1e60-c398-4cec-83bf-4ed5efd3b851',
            title: 'Solaris',
            mainArtists: ['Marc Torch'],
            length: 178,
            isPreviewOnly: false,
          },
        ],
      })
    }
    const provider = createEpidemicMusicProvider({ env, fetchImpl })
    const result = await provider.search({ q: 'solaris', userId: 'user-42' })
    assert.equal(result.ok, true)
    if (!result.ok) return
    assert.equal(result.tracks[0]?.title, 'Solaris')
    assert.equal(result.tracks[0]?.artist, 'Marc Torch')
    assert.equal(result.tracks[0]?.durationSec, 178)
  })

  it('success: getTrack reads metadata by track id', async () => {
    const fetchImpl: MusicFetch = async (url) => {
      assert.match(String(url), /\/tracks\/metadata\?trackId=abc/)
      return jsonResponse(200, [
        {
          id: 'abc',
          title: 'Solaris',
          mainArtists: ['Marc Torch'],
          length: 178,
          isPreviewOnly: false,
        },
      ])
    }
    const provider = createEpidemicMusicProvider({ env, fetchImpl })
    const result = await provider.getTrack('abc', 'user-42')
    assert.equal(result.ok, true)
    if (!result.ok) return
    assert.equal(result.track.title, 'Solaris')
  })

  it('success: preview uses the HLS stream URL', async () => {
    const fetchImpl: MusicFetch = async (url) => {
      assert.match(String(url), /\/tracks\/abc\/stream$/)
      assert.equal(String(url).includes('/download'), false)
      return jsonResponse(200, {
        url: 'https://hls.example/master.m3u8',
        expires: '2026-12-22T11:01:48Z',
      })
    }
    const provider = createEpidemicMusicProvider({ env, fetchImpl })
    const result = await provider.preview('abc', 'user-42')
    assert.equal(result.ok, true)
    if (!result.ok) return
    assert.equal(result.preview.kind, 'hls')
    assert.equal(result.preview.url, 'https://hls.example/master.m3u8')
  })

  it('failure: missing Epidemic key is not ready', async () => {
    const provider = createEpidemicMusicProvider({
      env: { NODE_ENV: 'test' } as NodeJS.ProcessEnv,
    })
    assert.equal(provider.info().ready, false)
    const result = await provider.search({ q: 'solaris' })
    assert.equal(result.ok, false)
  })
})
