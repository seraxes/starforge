/**
 * Thin Core wrapper around system ffmpeg / ffprobe.
 * Binary: PATH, or FFMPEG_PATH / FFPROBE_PATH. No npm postinstall download.
 */

import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'

import { ffprobeJsonArgs, parseFfprobeVideo, type FfprobeVideo } from './video-decode'

const SPAWN_TIMEOUT_MS = 10 * 60 * 1000

export type FfmpegBins = {
  ffmpeg: string
  ffprobe: string
}

/** Media Settings copy for the system ffmpeg / ffprobe probe. */
export type FfmpegReadyLabel = 'ready' | 'missing'

function exeName(base: string): string {
  return process.platform === 'win32' ? `${base}.exe` : base
}

function trimEnv(env: NodeJS.ProcessEnv, key: string): string {
  return (env[key] ?? '').trim()
}

function siblingProbe(ffmpegPath: string): string {
  const dir = path.dirname(ffmpegPath)
  const base = path.basename(ffmpegPath)
  if (/ffmpeg(\.exe)?$/i.test(base)) {
    return path.join(dir, base.replace(/ffmpeg/i, 'ffprobe'))
  }
  return path.join(dir, exeName('ffprobe'))
}

function resolveConfiguredBin(raw: string, base: 'ffmpeg' | 'ffprobe'): string {
  if (!raw) return exeName(base)
  const lower = raw.toLowerCase()
  if (lower.endsWith(exeName(base)) || lower.endsWith(base)) return raw
  return path.join(raw, exeName(base))
}

/** Resolve ffmpeg and ffprobe paths from env. Does not prove the files exist. */
export function resolveFfmpegBins(env: NodeJS.ProcessEnv = process.env): FfmpegBins {
  const ffmpegConfigured = trimEnv(env, 'FFMPEG_PATH')
  const ffprobeConfigured = trimEnv(env, 'FFPROBE_PATH')
  const ffmpeg = resolveConfiguredBin(ffmpegConfigured, 'ffmpeg')
  const ffprobe = ffprobeConfigured
    ? resolveConfiguredBin(ffprobeConfigured, 'ffprobe')
    : ffmpegConfigured
      ? siblingProbe(ffmpeg)
      : exeName('ffprobe')
  return { ffmpeg, ffprobe }
}

function runBin(
  bin: string,
  args: string[],
  opts?: { timeoutMs?: number },
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    const timer = setTimeout(() => {
      child.kill()
      reject(new Error(`${path.basename(bin)} timed out.`))
    }, opts?.timeoutMs ?? SPAWN_TIMEOUT_MS)
    child.stdout?.on('data', (chunk: Buffer | string) => {
      stdout += String(chunk)
    })
    child.stderr?.on('data', (chunk: Buffer | string) => {
      stderr += String(chunk)
    })
    child.on('error', (err) => {
      clearTimeout(timer)
      reject(err)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (code === 0) {
        resolve({ stdout, stderr })
        return
      }
      reject(new Error(`${path.basename(bin)} exited ${code ?? 'unknown'}.`))
    })
  })
}

function configuredBinMissing(bin: string): boolean {
  if (!bin.includes('/') && !bin.includes('\\') && !path.isAbsolute(bin)) return false
  return !existsSync(bin)
}

/** Settings label: `ready` when both binaries answer, otherwise `missing`. */
export function ffmpegReadyLabel(ready: boolean): FfmpegReadyLabel {
  return ready ? 'ready' : 'missing'
}

/** True when both ffmpeg and ffprobe answer `-version`. */
export async function ffmpegReady(env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
  const bins = resolveFfmpegBins(env)
  if (configuredBinMissing(bins.ffmpeg) || configuredBinMissing(bins.ffprobe)) return false
  try {
    await runBin(bins.ffmpeg, ['-version'], { timeoutMs: 15_000 })
    await runBin(bins.ffprobe, ['-version'], { timeoutMs: 15_000 })
    return true
  } catch {
    return false
  }
}

export async function runFfmpeg(
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  const bins = resolveFfmpegBins(env)
  await runBin(bins.ffmpeg, args)
}

export async function probeVideoFile(
  inputPath: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<FfprobeVideo | null> {
  const bins = resolveFfmpegBins(env)
  try {
    const { stdout } = await runBin(bins.ffprobe, ffprobeJsonArgs(inputPath), {
      timeoutMs: 30_000,
    })
    return parseFfprobeVideo(JSON.parse(stdout) as unknown)
  } catch {
    return null
  }
}
