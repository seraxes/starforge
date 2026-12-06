import React from 'react'

import { PublicProfile, type Persona } from '@/modules/profiles/api.server'

type Props = {
  locale: string
  persona: Persona
  memberSince: Date
}

/**
 * Member personal info: Details, about, and links for the route member.
 * Used by the `social-intro` particle inside `#sf-member-intro`.
 */
export async function SocialMemberIntroBlock({
  locale,
  persona,
  memberSince,
}: Props) {
  return (
    <div id="sf-member-intro" className="sf-social-member-intro">
      <PublicProfile
        persona={persona}
        locale={locale}
        memberSince={memberSince}
        section="details"
      />
    </div>
  )
}
