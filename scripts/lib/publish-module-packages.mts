/**
 * Which optional module folders get published to GitHub Packages.
 * Consent stays inside @seraxes/core and is not published on its own.
 */

export const MODULE_PACKAGE_SCOPE = '@seraxes/module-'

export function isOptionalModulePackage(dirName: string, packageName: string): boolean {
  if (dirName === 'module-consent') return false
  if (!dirName.startsWith('module-')) return false
  return packageName.startsWith(MODULE_PACKAGE_SCOPE)
}

/** npm exits when that exact version is already on the registry. Treat as success. */
export function isAlreadyPublished(output: string): boolean {
  const text = output.toLowerCase()
  return (
    text.includes('cannot publish over') ||
    text.includes('previously published') ||
    text.includes('epublishconflict') ||
    text.includes('you cannot publish over the previously published versions')
  )
}
