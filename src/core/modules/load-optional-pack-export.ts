/**
 * Load an optional pack module without a static import.
 * Core Update keeps the pinned pack version, so a missing export must not
 * fail `next build`.
 */
export async function loadOptionalPackModule<T>(spec: string): Promise<T | null> {
  const id = spec.trim()
  if (!id) return null
  try {
    const importer = new Function('spec', 'return import(spec)') as (
      moduleSpec: string,
    ) => Promise<T>
    return await importer(id)
  } catch {
    return null
  }
}
