'use client'

import React, { useEffect, useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslations } from 'next-intl'

import {
  GROUP_RANK_ACL_FLAGS,
  GROUP_RANK_CAP,
  addGroupRankDraft,
  applyAssignableRanks,
  type GroupRankAclDraft,
  type GroupRankAclFlagKey,
} from '../group-rank-acl'

export function GroupRankAclMatrix({
  ranks,
  onChange,
  disabled = false,
}: {
  ranks: GroupRankAclDraft[]
  onChange: (ranks: GroupRankAclDraft[]) => void
  disabled?: boolean
}) {
  const t = useTranslations('product:social')
  const [popupRankId, setPopupRankId] = useState<string | null>(null)
  const [capError, setCapError] = useState<string | null>(null)
  const popupRank = ranks.find((rank) => rank.id === popupRankId) ?? null

  const patchRank = (rankId: string, patch: Partial<GroupRankAclDraft>) => {
    onChange(ranks.map((rank) => (rank.id === rankId ? { ...rank, ...patch } : rank)))
  }

  const addRank = () => {
    const added = addGroupRankDraft(ranks, `new:${crypto.randomUUID()}`)
    if (!added.ok) {
      setCapError(t('groupRankCapReached'))
      return
    }
    setCapError(null)
    onChange(added.ranks)
  }

  return (
    <div className="sf-social-rank-acl">
      <div className="sf-social-rank-acl-scroll">
        <table className="sf-social-rank-acl-matrix">
          <thead>
            <tr>
              <th scope="col">{t('groupWizardRankNameLabel')}</th>
              <th scope="col">{t('groupWizardRankFlagSetRank')}</th>
              {GROUP_RANK_ACL_FLAGS.map(([key, labelKey]) => (
                <th key={key} scope="col">
                  {t(labelKey)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ranks.map((rank) => (
              <tr key={rank.id}>
                <th scope="row">
                  <label className="settings-field">
                    <span className="sf-social-rank-acl-sr">{t('groupWizardRankNameLabel')}</span>
                    <input
                      type="text"
                      maxLength={80}
                      value={rank.name}
                      disabled={disabled}
                      onChange={(event) => patchRank(rank.id, { name: event.target.value })}
                    />
                  </label>
                </th>
                <td>
                  <button
                    type="button"
                    className={
                      rank.canSetRank
                        ? 'sf-social-rank-acl-check sf-social-rank-acl-check--on'
                        : 'sf-social-rank-acl-check'
                    }
                    aria-pressed={rank.canSetRank}
                    aria-haspopup="dialog"
                    aria-label={t('groupToolsAssignableRanks')}
                    disabled={disabled}
                    onClick={() => setPopupRankId(rank.id)}
                  >
                    {rank.canSetRank ? '✓' : ''}
                  </button>
                </td>
                {GROUP_RANK_ACL_FLAGS.map(([key, labelKey]) => (
                  <td key={key}>
                    <input
                      type="checkbox"
                      checked={Boolean(rank[key])}
                      disabled={disabled}
                      aria-label={t(labelKey)}
                      onChange={(event) =>
                        patchRank(rank.id, {
                          [key]: event.target.checked,
                        } as Pick<GroupRankAclDraft, GroupRankAclFlagKey>)
                      }
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="sf-social-rank-acl-add">
        <button
          type="button"
          className="sf-social-btn"
          disabled={disabled || ranks.length >= GROUP_RANK_CAP}
          onClick={addRank}
        >
          {t('groupToolsRankAdd')}
        </button>
      </div>
      {capError ? (
        <p className="sf-social-inline-error" role="alert">
          {capError}
        </p>
      ) : null}
      {popupRank ? (
        <AssignableRanksDialog
          key={popupRank.id}
          rank={popupRank}
          ranks={ranks}
          disabled={disabled}
          onCancel={() => setPopupRankId(null)}
          onApply={(ids) => {
            onChange(
              ranks.map((rank) =>
                rank.id === popupRank.id ? applyAssignableRanks(rank, ids) : rank,
              ),
            )
            setPopupRankId(null)
          }}
        />
      ) : null}
    </div>
  )
}

function AssignableRanksDialog({
  rank,
  ranks,
  disabled,
  onCancel,
  onApply,
}: {
  rank: GroupRankAclDraft
  ranks: GroupRankAclDraft[]
  disabled: boolean
  onCancel: () => void
  onApply: (ids: string[]) => void
}) {
  const t = useTranslations('product:social')
  const titleId = useId()
  const [selected, setSelected] = useState<string[]>(rank.assignableRankIds)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onCancel()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onCancel])

  if (typeof document === 'undefined') return null

  return createPortal(
    <div
      className="sf-social-rank-acl-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel()
      }}
    >
      <div
        className="sf-social-rank-acl-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className="sf-social-rank-acl-dialog-head">
          <h3 id={titleId}>{t('groupToolsAssignableRanks')}</h3>
          <p>{rank.name.trim() || t('groupWizardRankNameLabel')}</p>
        </header>
        <div className="sf-social-rank-acl-dialog-list">
          {ranks.map((row) => {
            const checked = selected.includes(row.id)
            return (
              <label key={row.id} className="settings-field settings-flag">
                <span>{row.name.trim() || t('groupWizardRankNameLabel')}</span>
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={disabled}
                  onChange={(event) => {
                    setSelected((current) =>
                      event.target.checked
                        ? [...current, row.id]
                        : current.filter((id) => id !== row.id),
                    )
                  }}
                />
              </label>
            )
          })}
        </div>
        <div className="sf-social-rank-acl-dialog-actions">
          <button type="button" className="sf-social-btn" onClick={onCancel}>
            {t('groupRankSetRankCancel')}
          </button>
          <button
            type="button"
            className="sf-social-btn sf-social-btn-primary"
            disabled={disabled}
            onClick={() => onApply(selected)}
          >
            {t('groupRankSetRankApply')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
