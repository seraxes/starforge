/**
 * Snapshot of the profile editor controls.
 * The editor keeps this in state so a successful save cannot reset the
 * fields to the values from the first render.
 */

import type { ImageFrame } from '@/modules/media/api'

import type { ProfileFieldKey, ProfileLink, VisibilityScope } from './fields'
import type { ProfileEditorModel } from './form'

export type ProfileEditorDraft = {
  displayName: string
  handle: string
  headline: string
  bio: string
  birthDate: string
  gender: string
  country: string
  city: string
  website: string
  phone: string
  locale: string
  timezone: string
  avatarMediaId: string
  coverMediaId: string
  avatarFrame: ImageFrame
  coverFrame: ImageFrame
  links: ProfileLink[]
  latitude: string
  longitude: string
  visibility: Partial<Record<ProfileFieldKey, VisibilityScope>>
}

export function profileEditorDraftFromModel(model: ProfileEditorModel): ProfileEditorDraft {
  const values = model.values
  const visibility: Partial<Record<ProfileFieldKey, VisibilityScope>> = {}
  for (const key of Object.keys(model.fields) as ProfileFieldKey[]) {
    const field = model.fields[key]
    if (field?.configurable) visibility[key] = field.visibility
  }
  return {
    displayName: values.displayName,
    handle: values.handle,
    headline: values.headline,
    bio: values.bio,
    birthDate: values.birthDate,
    gender: values.gender,
    country: values.country,
    city: values.city,
    website: values.website,
    phone: values.phone,
    locale: values.locale,
    timezone: values.timezone,
    avatarMediaId: values.avatarMediaId,
    coverMediaId: values.coverMediaId,
    avatarFrame: values.avatarFrame,
    coverFrame: values.coverFrame,
    links: values.links,
    latitude: values.latitude == null ? '' : String(values.latitude),
    longitude: values.longitude == null ? '' : String(values.longitude),
    visibility,
  }
}
