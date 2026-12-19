'use client'

import React, { useActionState, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'

import { MemberMediaPicker } from '@/modules/media/api'

import {
  createPublicMembershipLevelAction,
  createPublicMembershipRuleAction,
  deletePublicMembershipBookAction,
  deletePublicMembershipLevelAction,
  deletePublicMembershipRuleAction,
  updatePublicMembershipBookAction,
  type EventsPublicActionState,
} from '../public-actions'
import {
  MEMBERSHIP_RULE_KINDS,
  membershipRuleKindLabel,
  type MembershipCountBand,
  type MembershipLevelRecord,
  type MembershipRuleKind,
  type MembershipRuleRecord,
} from '../membership-books'

export type PublicMembershipBookFormRow = {
  id: string
  title: string
  published: boolean
}

export type PublicMembershipScopeOption = {
  id: string
  label: string
}

type Props = {
  book: PublicMembershipBookFormRow
  rules: MembershipRuleRecord[]
  levels: MembershipLevelRecord[]
  organizerUserId: string
  categories: PublicMembershipScopeOption[]
  fields: PublicMembershipScopeOption[]
  avenues: PublicMembershipScopeOption[]
  listHref: string
}

const initial: EventsPublicActionState = {}

function Feedback({ state }: { state: EventsPublicActionState }) {
  if (state.error) {
    return (
      <p className="sf-events-manage-error" role="alert">
        {state.error}
      </p>
    )
  }
  if (state.ok && state.message) {
    return (
      <p className="sf-events-manage-ok" role="status">
        {state.message}
      </p>
    )
  }
  return null
}

function formatRuleDiscount(rule: MembershipRuleRecord): string {
  if (rule.kind === 'game_count' || rule.kind === 'avenue_visits') {
    return rule.bands
      .map((band) =>
        band.mode === 'percent'
          ? `${band.threshold}+ → ${band.value}%`
          : `${band.threshold}+ → ${band.value}`,
      )
      .join(', ')
  }
  return rule.mode === 'percent' ? `${rule.value}%` : String(rule.value)
}

export function PublicMembershipBookForm({
  book,
  rules,
  levels,
  organizerUserId,
  categories,
  fields,
  avenues,
  listHref,
}: Props) {
  const router = useRouter()
  const [title, setTitle] = useState(book.title)
  const [published, setPublished] = useState(book.published)
  const [kind, setKind] = useState<MembershipRuleKind>('all')
  const [mode, setMode] = useState<'amount' | 'percent'>('amount')
  const [value, setValue] = useState('')
  const [scopeIds, setScopeIds] = useState<string[]>([])
  const [bands, setBands] = useState<MembershipCountBand[]>([
    { threshold: 1, mode: 'amount', value: 0 },
  ])
  const [levelThreshold, setLevelThreshold] = useState('1')
  const [badgeTitle, setBadgeTitle] = useState('')
  const [badgeMediaId, setBadgeMediaId] = useState('')

  const [saveState, saveAction, savePending] = useActionState(
    updatePublicMembershipBookAction,
    initial,
  )
  const [deleteState, deleteAction, deletePending] = useActionState(
    deletePublicMembershipBookAction,
    initial,
  )
  const [ruleState, ruleAction, rulePending] = useActionState(
    createPublicMembershipRuleAction,
    initial,
  )
  const [ruleDeleteState, ruleDeleteAction, ruleDeletePending] = useActionState(
    deletePublicMembershipRuleAction,
    initial,
  )
  const [levelState, levelAction, levelPending] = useActionState(
    createPublicMembershipLevelAction,
    initial,
  )
  const [levelDeleteState, levelDeleteAction, levelDeletePending] = useActionState(
    deletePublicMembershipLevelAction,
    initial,
  )

  useEffect(() => {
    if (saveState.ok || ruleState.ok || ruleDeleteState.ok || levelState.ok || levelDeleteState.ok) {
      router.refresh()
    }
    if (deleteState.ok) {
      router.push(listHref)
      router.refresh()
    }
  }, [
    saveState,
    ruleState,
    ruleDeleteState,
    levelState,
    levelDeleteState,
    deleteState,
    router,
    listHref,
  ])

  const scopeOptions = useMemo(() => {
    if (kind === 'categories') return categories
    if (kind === 'fields') return fields
    if (kind === 'avenues' || kind === 'avenue_visits') return avenues
    return []
  }, [kind, categories, fields, avenues])

  const countKind = kind === 'game_count' || kind === 'avenue_visits'
  const busy =
    savePending ||
    deletePending ||
    rulePending ||
    ruleDeletePending ||
    levelPending ||
    levelDeletePending

  function toggleScope(id: string) {
    setScopeIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    )
  }

  return (
    <div className="sf-events-manage-form">
      <form action={saveAction} className="sf-events-manage-basic">
        <input type="hidden" name="id" value={book.id} />
        <label className="settings-field">
          <span>Title</span>
          <input
            name="title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
          />
        </label>
        <label className="settings-field settings-flag">
          <input
            type="checkbox"
            name="published"
            value="1"
            checked={published}
            onChange={(e) => setPublished(e.target.checked)}
          />
          <span>Published</span>
        </label>
        <Feedback state={saveState} />
        <div className="sf-events-manage-actions">
          <button
            type="submit"
            className="sf-public-btn sf-public-btn-primary"
            disabled={busy}
          >
            Save
          </button>
        </div>
      </form>

      <section className="sf-events-manage-basic">
        <h2>Rules</h2>
        <p className="settings-hint">
          One book discount applies: the best matching rule for the buyer and event.
          Books do not stack. Payments coupons still apply later at checkout.
        </p>
        {rules.length === 0 ? (
          <p className="settings-hint">No rules yet.</p>
        ) : (
          <div className="sf-events-manage-table-wrap">
            <table className="sf-events-manage-table">
              <thead>
                <tr>
                  <th scope="col">Kind</th>
                  <th scope="col">Discount</th>
                  <th scope="col">Delete</th>
                </tr>
              </thead>
              <tbody>
                {rules.map((rule) => (
                  <tr key={rule.id}>
                    <td>{membershipRuleKindLabel(rule.kind)}</td>
                    <td>{formatRuleDiscount(rule)}</td>
                    <td>
                      <form action={ruleDeleteAction}>
                        <input type="hidden" name="id" value={rule.id} />
                        <button
                          type="submit"
                          className="sf-public-btn sf-public-btn-ghost"
                          disabled={busy}
                        >
                          Delete
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Feedback state={ruleDeleteState} />
      </section>

      <form action={ruleAction} className="sf-events-manage-basic">
        <h2>Add rule</h2>
        <input type="hidden" name="bookId" value={book.id} />
        <input type="hidden" name="scopeIdsJson" value={JSON.stringify(scopeIds)} />
        <input
          type="hidden"
          name="bandsJson"
          value={JSON.stringify(
            bands.filter((band) => band.threshold >= 0 && band.value > 0),
          )}
        />
        <label className="settings-field">
          <span>Kind</span>
          <select
            name="kind"
            value={kind}
            onChange={(e) => {
              setKind(e.target.value as MembershipRuleKind)
              setScopeIds([])
            }}
          >
            {MEMBERSHIP_RULE_KINDS.map((item) => (
              <option key={item} value={item}>
                {membershipRuleKindLabel(item)}
              </option>
            ))}
          </select>
        </label>
        {scopeOptions.length > 0 ? (
          <fieldset className="sf-events-manage-basic">
            <legend>Scope</legend>
            {scopeOptions.map((option) => (
              <label key={option.id} className="settings-field settings-flag">
                <input
                  type="checkbox"
                  name="scopeIds"
                  value={option.id}
                  checked={scopeIds.includes(option.id)}
                  onChange={() => toggleScope(option.id)}
                />
                <span>{option.label}</span>
              </label>
            ))}
          </fieldset>
        ) : null}
        {countKind ? (
          <div className="sf-events-manage-book-bands">
            {bands.map((band, index) => (
              <div key={index} className="sf-events-manage-book-band">
                <label className="settings-field">
                  <span>After count</span>
                  <input
                    type="number"
                    min={0}
                    value={band.threshold}
                    onChange={(e) => {
                      const threshold = Number(e.target.value)
                      setBands((current) =>
                        current.map((row, i) =>
                          i === index
                            ? {
                                ...row,
                                threshold: Number.isFinite(threshold)
                                  ? Math.max(0, Math.floor(threshold))
                                  : 0,
                              }
                            : row,
                        ),
                      )
                    }}
                  />
                </label>
                <label className="settings-field">
                  <span>Mode</span>
                  <select
                    value={band.mode}
                    onChange={(e) => {
                      const nextMode = e.target.value === 'percent' ? 'percent' : 'amount'
                      setBands((current) =>
                        current.map((row, i) =>
                          i === index ? { ...row, mode: nextMode } : row,
                        ),
                      )
                    }}
                  >
                    <option value="amount">Amount</option>
                    <option value="percent">Percent</option>
                  </select>
                </label>
                <label className="settings-field">
                  <span>Off</span>
                  <input
                    type="number"
                    min={0}
                    value={band.value || ''}
                    onChange={(e) => {
                      const nextValue = Number(e.target.value)
                      setBands((current) =>
                        current.map((row, i) =>
                          i === index
                            ? {
                                ...row,
                                value: Number.isFinite(nextValue)
                                  ? Math.max(0, Math.trunc(nextValue))
                                  : 0,
                              }
                            : row,
                        ),
                      )
                    }}
                  />
                </label>
              </div>
            ))}
            <button
              type="button"
              className="sf-public-btn sf-public-btn-ghost"
              onClick={() =>
                setBands((current) => [
                  ...current,
                  { threshold: 1, mode: 'amount', value: 0 },
                ])
              }
            >
              Add band
            </button>
          </div>
        ) : (
          <>
            <label className="settings-field">
              <span>Mode</span>
              <select
                name="mode"
                value={mode}
                onChange={(e) =>
                  setMode(e.target.value === 'percent' ? 'percent' : 'amount')
                }
              >
                <option value="amount">Amount</option>
                <option value="percent">Percent</option>
              </select>
            </label>
            <label className="settings-field">
              <span>Off</span>
              <input
                name="value"
                type="number"
                min={0}
                value={value}
                onChange={(e) => setValue(e.target.value)}
              />
            </label>
          </>
        )}
        <Feedback state={ruleState} />
        <div className="sf-events-manage-actions">
          <button
            type="submit"
            className="sf-public-btn sf-public-btn-primary"
            disabled={busy}
          >
            Add rule
          </button>
        </div>
      </form>

      <section className="sf-events-manage-basic">
        <h2>Levels</h2>
        <p className="settings-hint">
          A level threshold is counted games. When progress crosses the threshold,
          the member earns that badge once.
        </p>
        {levels.length === 0 ? (
          <p className="settings-hint">No levels yet.</p>
        ) : (
          <div className="sf-events-manage-table-wrap">
            <table className="sf-events-manage-table">
              <thead>
                <tr>
                  <th scope="col">Threshold</th>
                  <th scope="col">Badge</th>
                  <th scope="col">Image</th>
                  <th scope="col">Delete</th>
                </tr>
              </thead>
              <tbody>
                {levels.map((level) => (
                  <tr key={level.id}>
                    <td>{level.threshold}</td>
                    <td>{level.badgeTitle}</td>
                    <td>
                      {level.badgeMediaId ? (
                        // eslint-disable-next-line @next/next/no-img-element -- Media library redirect
                        <img
                          className="sf-events-membership-badge-img"
                          src={`/api/media/${encodeURIComponent(level.badgeMediaId)}`}
                          alt={level.badgeTitle}
                          width={32}
                          height={32}
                        />
                      ) : (
                        '—'
                      )}
                    </td>
                    <td>
                      <form action={levelDeleteAction}>
                        <input type="hidden" name="id" value={level.id} />
                        <button
                          type="submit"
                          className="sf-public-btn sf-public-btn-ghost"
                          disabled={busy}
                        >
                          Delete
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Feedback state={levelDeleteState} />
      </section>

      <form action={levelAction} className="sf-events-manage-basic">
        <h2>Add level</h2>
        <input type="hidden" name="bookId" value={book.id} />
        <input type="hidden" name="badgeMediaId" value={badgeMediaId} />
        <label className="settings-field">
          <span>After games</span>
          <input
            name="threshold"
            type="number"
            min={1}
            value={levelThreshold}
            onChange={(e) => setLevelThreshold(e.target.value)}
            required
          />
        </label>
        <label className="settings-field">
          <span>Badge title</span>
          <input
            name="badgeTitle"
            value={badgeTitle}
            onChange={(e) => setBadgeTitle(e.target.value)}
            required
          />
        </label>
        <MemberMediaPicker
          label="Badge image"
          value={badgeMediaId}
          onChange={setBadgeMediaId}
          context="event-membership-badge"
          chrome="public"
          shape="square"
          disabled={busy}
          libraryOwnerUserId={organizerUserId}
          hint="Optional. Pick an image from the organizer library."
        />
        <Feedback state={levelState} />
        <div className="sf-events-manage-actions">
          <button
            type="submit"
            className="sf-public-btn sf-public-btn-primary"
            disabled={busy}
          >
            Add level
          </button>
        </div>
      </form>

      <form action={deleteAction} className="sf-events-manage-basic">
        <input type="hidden" name="id" value={book.id} />
        <Feedback state={deleteState} />
        <div className="sf-events-manage-actions">
          <button
            type="submit"
            className="sf-public-btn sf-public-btn-ghost"
            disabled={busy}
          >
            Delete book
          </button>
        </div>
      </form>
    </div>
  )
}
