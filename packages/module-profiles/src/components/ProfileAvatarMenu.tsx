'use client'

import React, { useEffect, useId, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'

/**
 * Own-profile avatar: click opens a small menu (Edit photo).
 * Edit stays on this page. Viewers without edit rights just see the children.
 */
export function ProfileAvatarMenu({
  onEdit,
  children,
}: {
  onEdit: () => void
  children: React.ReactNode
}) {
  const t = useTranslations('product:profiles')
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const menuId = useId()

  useEffect(() => {
    if (!open) return
    function onPointerDown(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <div
      ref={rootRef}
      className={open ? 'sf-profile-avatar-menu is-open' : 'sf-profile-avatar-menu'}
    >
      <button
        type="button"
        className="sf-profile-avatar-menu-trigger"
        aria-label={t('avatarMenuAria')}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((prev) => !prev)}
      >
        {children}
      </button>
      {open ? (
        <ul id={menuId} className="sf-profile-avatar-menu-list" role="menu">
          <li role="none">
            <button
              type="button"
              role="menuitem"
              className="sf-profile-avatar-menu-item"
              onClick={() => {
                setOpen(false)
                onEdit()
              }}
            >
              {t('editAvatar')}
            </button>
          </li>
        </ul>
      ) : null}
    </div>
  )
}
