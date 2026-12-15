'use client'

import React, { lazy, Suspense } from 'react'
import type { ComponentType } from 'react'

import type { ParticleEditorProps } from '@/core/modules/particles/editor-props'

const SEARCH_EDITOR = 'SocialSearchParticleEditor'

/**
 * Social search cog. Loaded by name so a core update still builds when the
 * pinned Social package does not export this editor yet.
 */
const SocialSearchParticleEditorLazy = lazy(async () => {
  const mod = (await import(
    '@seraxes/module-social/admin/social-particle-editors'
  )) as unknown as Record<string, ComponentType<ParticleEditorProps> | undefined>
  const Editor: ComponentType<ParticleEditorProps> =
    mod[SEARCH_EDITOR] ??
    function MissingSocialSearchEditor(_props: ParticleEditorProps) {
      return null
    }
  return { default: Editor }
})

export function SocialSearchParticleEditor(props: ParticleEditorProps) {
  return (
    <Suspense fallback={null}>
      <SocialSearchParticleEditorLazy {...props} />
    </Suspense>
  )
}
