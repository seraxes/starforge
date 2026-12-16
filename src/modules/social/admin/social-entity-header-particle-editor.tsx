'use client'

import React, { lazy, Suspense } from 'react'
import type { ComponentType } from 'react'

import type { ParticleEditorProps } from '@/core/modules/particles/editor-props'

const ENTITY_HEADER_EDITOR = 'SocialEntityHeaderParticleEditor'

/**
 * Page and group header cog. Loaded by name so a core update still builds
 * when the pinned Social package does not export this editor yet.
 */
const SocialEntityHeaderParticleEditorLazy = lazy(async () => {
  const mod = (await import(
    '@seraxes/module-social/admin/social-particle-editors'
  )) as unknown as Record<string, ComponentType<ParticleEditorProps> | undefined>
  const Editor: ComponentType<ParticleEditorProps> =
    mod[ENTITY_HEADER_EDITOR] ??
    function MissingSocialEntityHeaderEditor(_props: ParticleEditorProps) {
      return null
    }
  return { default: Editor }
})

export function SocialEntityHeaderParticleEditor(props: ParticleEditorProps) {
  return (
    <Suspense fallback={null}>
      <SocialEntityHeaderParticleEditorLazy {...props} />
    </Suspense>
  )
}
