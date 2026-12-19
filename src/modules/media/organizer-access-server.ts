/**
 * Session-bound organizer library gates. Events registers the organizer /
 * standing-team facts at boot so Media does not import Events.
 */

import 'server-only'

import type { AccessViewer } from '@/core/acl/types'
import { getAccessViewer, viewerMayAccessAdminResource } from '@/core/acl/access'

import {
  decideViewerMayManageOrganizerFolders,
  decideViewerMayOpenOrganizerLibrary,
  decideViewerMayUploadToOrganizerLibrary,
} from './organizer-library'

export type OrganizerMediaLibraryFacts = {
  isOwnerOrganizer: boolean
  isStandingManager: boolean
}

export type OrganizerMediaLibraryGate = {
  factsFor: (
    viewer: AccessViewer,
    ownerUserId: string,
  ) => Promise<OrganizerMediaLibraryFacts>
}

const GATE_KEY = '__sfOrganizerMediaLibraryGate'

function gateSlot(): { current: OrganizerMediaLibraryGate | null } {
  const g = globalThis as typeof globalThis & {
    [GATE_KEY]?: { current: OrganizerMediaLibraryGate | null }
  }
  if (!g[GATE_KEY]) g[GATE_KEY] = { current: null }
  return g[GATE_KEY]
}

export function registerOrganizerMediaLibraryGate(
  gate: OrganizerMediaLibraryGate,
): void {
  gateSlot().current = gate
}

async function viewerIsMediaLibraryStaff(viewer: AccessViewer): Promise<boolean> {
  if (viewer.isAppAdmin) return true
  try {
    if (await viewerMayAccessAdminResource(viewer, 'admin.media', 'edit')) {
      return true
    }
    if (await viewerMayAccessAdminResource(viewer, 'admin.events', 'edit')) {
      return true
    }
  } catch {
    return false
  }
  return false
}

async function factsFor(
  viewer: AccessViewer,
  ownerUserId: string,
): Promise<OrganizerMediaLibraryFacts> {
  const gate = gateSlot().current
  if (!gate) return { isOwnerOrganizer: false, isStandingManager: false }
  try {
    return await gate.factsFor(viewer, ownerUserId)
  } catch {
    return { isOwnerOrganizer: false, isStandingManager: false }
  }
}

export async function resolveOrganizerLibraryOwner(input: {
  viewer: AccessViewer
  requestedOwnerUserId?: string
}): Promise<string> {
  const requested = String(input.requestedOwnerUserId ?? '').trim()
  const viewerUserId = String(input.viewer.userId ?? '').trim()
  if (requested) return requested
  return viewerUserId
}

export async function viewerMayOpenOrganizerLibrary(
  ownerUserId: string,
  viewer?: AccessViewer,
): Promise<boolean> {
  const current = viewer ?? (await getAccessViewer())
  const owner = ownerUserId.trim()
  if (!owner) return false
  const isStaff = await viewerIsMediaLibraryStaff(current)
  const facts = await factsFor(current, owner)
  return decideViewerMayOpenOrganizerLibrary({
    isStaff,
    viewerUserId: current.userId,
    ownerUserId: owner,
    isOwnerOrganizer: facts.isOwnerOrganizer,
    isStandingManager: facts.isStandingManager,
  })
}

export async function viewerMayManageOrganizerFolders(
  ownerUserId: string,
  viewer?: AccessViewer,
): Promise<boolean> {
  const current = viewer ?? (await getAccessViewer())
  const owner = ownerUserId.trim()
  if (!owner) return false
  const isStaff = await viewerIsMediaLibraryStaff(current)
  const facts = await factsFor(current, owner)
  return decideViewerMayManageOrganizerFolders({
    isStaff,
    viewerUserId: current.userId,
    ownerUserId: owner,
    isOwnerOrganizer: facts.isOwnerOrganizer,
  })
}

export async function viewerMayUploadToOrganizerLibrary(
  ownerUserId: string,
  viewer?: AccessViewer,
): Promise<boolean> {
  const current = viewer ?? (await getAccessViewer())
  const owner = ownerUserId.trim()
  if (!owner) return false
  const isStaff = await viewerIsMediaLibraryStaff(current)
  const facts = await factsFor(current, owner)
  return decideViewerMayUploadToOrganizerLibrary({
    isStaff,
    viewerUserId: current.userId,
    ownerUserId: owner,
    isOwnerOrganizer: facts.isOwnerOrganizer,
    isStandingManager: facts.isStandingManager,
  })
}

export async function viewerIsOrganizerLibraryStaff(
  viewer?: AccessViewer,
): Promise<boolean> {
  const current = viewer ?? (await getAccessViewer())
  return viewerIsMediaLibraryStaff(current)
}
