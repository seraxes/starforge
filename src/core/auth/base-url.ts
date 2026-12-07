/**
 * Public site origin for redirects and Better Auth.
 * `next start -H 127.0.0.1` makes `request.url` `https://localhost:3000`, so
 * redirects must use the configured site URL instead.
 */

export type AuthBaseURLConfig = {
  allowedHosts: string[]
  fallback: string
}

export function configuredPublicOrigin(env: NodeJS.ProcessEnv = process.env): string | null {
  const raw = (env.BETTER_AUTH_URL || env.NEXT_PUBLIC_APP_URL || '').trim()
  if (!raw) return null
  try {
    return new URL(raw).origin
  } catch {
    return null
  }
}

export function redirectOnPublicOrigin(path: string, requestUrl: string, env: NodeJS.ProcessEnv = process.env): URL {
  const origin = configuredPublicOrigin(env) ?? new URL(requestUrl).origin
  return new URL(path, origin.endsWith('/') ? origin : `${origin}/`)
}

export function authBaseURLConfig(env: NodeJS.ProcessEnv = process.env): AuthBaseURLConfig {
  const fallback = configuredPublicOrigin(env) ?? 'http://localhost:3000'
  let hostname = 'localhost'
  try {
    hostname = new URL(fallback).hostname
  } catch {
    hostname = 'localhost'
  }
  const loopback = hostname === 'localhost' || hostname === '127.0.0.1'
  if (loopback) {
    return { allowedHosts: ['localhost:*', '127.0.0.1:*'], fallback }
  }
  const bare = hostname.replace(/^www\./, '')
  return {
    allowedHosts: [hostname, bare, `www.${bare}`],
    fallback,
  }
}
