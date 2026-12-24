/**
 * Next's JsConfigPathsPlugin skips tsconfig `paths` when the importer lives
 * under `node_modules`. Registry `@seraxes/module-*` packs are real folders
 * there and import host `@/` paths. Local `file:` junctions realpath into
 * `packages/`, so a git-tree webpack build never saw the skip.
 *
 * A webpack `resolve.alias` of `@` → `src` still applies for those importers.
 */

import path from 'node:path'

export type WebpackResolveAlias = Record<string, string | false | string[]>

export type WebpackConfigWithResolve = {
  resolve?: {
    alias?: WebpackResolveAlias | Array<{ name: string; alias: string | false | string[] }>
  }
}

export function hostSrcAliasPath(rootDir: string): string {
  return path.resolve(rootDir, 'src')
}

export function applyWebpackHostSrcAlias<T extends WebpackConfigWithResolve>(
  webpackConfig: T,
  rootDir: string,
): T {
  const src = hostSrcAliasPath(rootDir)
  webpackConfig.resolve ??= {}
  const current = webpackConfig.resolve.alias
  if (Array.isArray(current)) {
    webpackConfig.resolve.alias = [...current, { name: '@', alias: src }]
    return webpackConfig
  }
  webpackConfig.resolve.alias = {
    ...(current ?? {}),
    '@': src,
  }
  return webpackConfig
}
