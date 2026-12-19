'use client'

import React, { useEffect, useRef, useState } from 'react'

import { withLocalePrefix } from '@/core/i18n/path'

import {
  createWizardState,
  goBack,
  goNext,
  goTo,
  hydrateWizardFromStepId,
  reconcileWizardSteps,
  setWizardValues,
  settleWizardLeave,
  skipOptionalStep,
  wizardLeaveErrorMessage,
  wizardStepStatus,
} from './state'
import type { WizardLeaveSettlement } from './state'
import {
  wizardDraftHref,
  wizardNewHref,
  type WizardKind,
} from './paths'
import {
  browserWizardStorage,
  overlayFilledWizardValues,
  readWizardSession,
  writeWizardSession,
} from './persist'
import type {
  WizardPreviewProps,
  WizardState,
  WizardStepDefinition,
} from './types'

const DESKTOP_MQ = '(min-width: 768px)'

export type WizardShellProps<TValues extends Record<string, unknown>> = {
  steps: WizardStepDefinition<TValues>[]
  /** Rebuild the step list from current values (category). */
  buildSteps?: (values: TValues) => WizardStepDefinition<TValues>[]
  /** Step id from the URL (refresh restore). */
  stepId: string | null
  /** Dummy id gate for this slice — real owner/staff check lands later. */
  draftId?: string | null
  locale: string
  initialValues?: Partial<TValues>
  Preview?: React.ComponentType<WizardPreviewProps<TValues>>
  /** Page or group — path helpers and session key follow this. */
  kind?: WizardKind
  /** Optional labels (slice 8 will move these into message packs). */
  labels?: {
    back?: string
    next?: string
    skip?: string
    progress?: string
  }
}

function useIsDesktop(): boolean {
  const [desktop, setDesktop] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia(DESKTOP_MQ)
    const apply = () => setDesktop(mq.matches)
    apply()
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [])
  return desktop
}

export function WizardShell<TValues extends Record<string, unknown>>({
  steps: stepsProp,
  buildSteps,
  stepId,
  draftId = null,
  locale,
  initialValues,
  Preview,
  kind = 'page',
  labels,
}: WizardShellProps<TValues>) {
  const desktop = useIsDesktop()
  const pagerRef = useRef<HTMLDivElement | null>(null)
  const syncingScroll = useRef(false)
  const leaveLock = useRef(false)
  const draftIdRef = useRef(draftId ?? null)
  const [activeDraftId, setActiveDraftId] = useState<string | null>(draftId ?? null)
  const [leaveError, setLeaveError] = useState<string | null>(null)
  const [leavePending, setLeavePending] = useState(false)
  const [previewExpanded, setPreviewExpanded] = useState(false)

  const [state, setState] = useState<WizardState<TValues>>(() => {
    const stored = readWizardSession<TValues>(browserWizardStorage(), draftId, kind)
    const seeded = overlayFilledWizardValues(
      { ...(initialValues ?? {}) } as TValues,
      stored,
      kind,
    )
    const initialSteps = buildSteps
      ? buildSteps(seeded as TValues)
      : stepsProp
    return hydrateWizardFromStepId(initialSteps, stepId, seeded)
  })
  const stateRef = useRef(state)
  const steps = buildSteps ? buildSteps(state.values) : stepsProp

  const current = steps[state.currentIndex]
  const backLabel = labels?.back ?? 'Back'
  const nextLabel = labels?.next ?? 'Next'
  const skipLabel = labels?.skip ?? 'Skip'
  const progressLabel = labels?.progress ?? 'Progress'

  const hrefForStep = (id: string, idForDraft: string | null) => {
    const path = idForDraft
      ? wizardDraftHref(kind, idForDraft, id)
      : wizardNewHref(kind, id)
    return withLocalePrefix(path, locale)
  }

  const runLeave = async (
    leftStepId: string,
    values: TValues,
    currentDraftId: string | null,
  ): Promise<string | null> => {
    const step = steps.find((row) => row.id === leftStepId)
    if (!step?.onLeave) return currentDraftId
    const result = await step.onLeave({
      values,
      stepId: leftStepId,
      draftId: currentDraftId,
    })
    const nextId =
      result && typeof result === 'object' && typeof result.draftId === 'string'
        ? result.draftId.trim() || null
        : currentDraftId
    return nextId ?? currentDraftId
  }

  const syncUrl = (next: WizardState<TValues>, idForDraft: string | null) => {
    const step = steps[next.currentIndex]
    if (!step || typeof window === 'undefined') return
    // router.replace remounts the page and drops values before a draft exists.
    const href = hrefForStep(step.id, idForDraft)
    if (window.location.pathname === href) return
    window.history.replaceState(window.history.state, '', href)
  }

  const commitLeave = (settled: WizardLeaveSettlement<TValues>) => {
    if (settled.draftId !== undefined && settled.draftId !== draftIdRef.current) {
      draftIdRef.current = settled.draftId
      setActiveDraftId(settled.draftId)
    }
    if (settled.replaceError) setLeaveError(settled.error)
    setState(settled.state)
    stateRef.current = settled.state
    writeWizardSession(
      browserWizardStorage(),
      draftIdRef.current,
      settled.state.values,
      kind,
    )
    if (settled.syncUrl) syncUrl(settled.state, draftIdRef.current)
  }

  useEffect(() => {
    writeWizardSession(
      browserWizardStorage(),
      activeDraftId,
      stateRef.current.values,
      kind,
    )
  }, [activeDraftId, kind, state])

  useEffect(() => {
    if (!buildSteps) return
    const nextSteps = buildSteps(stateRef.current.values)
    const previousSteps = stepsProp
    const same =
      previousSteps.length === nextSteps.length &&
      previousSteps.every((step, index) => step.id === nextSteps[index]?.id)
    const currentIds = Object.keys(stateRef.current.statuses)
    const statusSame =
      currentIds.length === nextSteps.length &&
      nextSteps.every((step) => currentIds.includes(step.id))
    if (same && statusSame) return
    const reconciled = reconcileWizardSteps(
      previousSteps,
      nextSteps,
      stateRef.current,
    )
    setState(reconciled)
    stateRef.current = reconciled
  }, [buildSteps, state.values, stepsProp])

  if (desktop && previewExpanded) {
    setPreviewExpanded(false)
  }

  useEffect(() => {
    if (!previewExpanded) return
    document.querySelector<HTMLButtonElement>('.sf-social-wizard-preview-close')?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPreviewExpanded(false)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.querySelector<HTMLButtonElement>('.sf-social-wizard-preview-open')?.focus()
    }
  }, [previewExpanded])

  useEffect(() => {
    if (desktop || !pagerRef.current) return
    const node = pagerRef.current
    const target = node.children[state.currentIndex] as HTMLElement | undefined
    if (!target) return
    syncingScroll.current = true
    target.scrollIntoView({ block: 'start', behavior: 'auto' })
    const timer = window.setTimeout(() => {
      syncingScroll.current = false
    }, 80)
    return () => window.clearTimeout(timer)
  }, [desktop, state.currentIndex])

  const applyState = (next: WizardState<TValues>, leftStepId: string | null) => {
    if (leaveLock.current) return
    const previous = stateRef.current
    if (!leftStepId) {
      commitLeave(
        settleWizardLeave(
          previous,
          { state: next, leftStepId },
          { ok: true, draftId: null },
          steps,
        ),
      )
      return
    }

    // Stay on this step until onLeave resolves so a failed create can show its error.
    leaveLock.current = true
    setLeavePending(true)
    setLeaveError(null)
    void (async () => {
      try {
        const id = await runLeave(leftStepId, next.values, draftIdRef.current)
        commitLeave(
          settleWizardLeave(previous, { state: next, leftStepId }, {
            ok: true,
            draftId: id,
          }, steps),
        )
      } catch (error) {
        commitLeave(
          settleWizardLeave(previous, { state: next, leftStepId }, {
            ok: false,
            error: wizardLeaveErrorMessage(error),
          }, steps),
        )
      } finally {
        leaveLock.current = false
        setLeavePending(false)
      }
    })()
  }

  const handleGoTo = (index: number) => {
    const next = goTo(steps, state, index)
    if (next.currentIndex === state.currentIndex) return
    applyState(next, null)
  }

  const handleBack = () => {
    const next = goBack(steps, state)
    if (next.currentIndex === state.currentIndex) return
    applyState(next, null)
  }

  const handleNext = () => {
    const result = goNext(steps, state)
    applyState(result.state, result.leftStepId)
  }

  const handleSkip = () => {
    const result = skipOptionalStep(steps, state)
    applyState(result.state, result.leftStepId)
  }

  const handleSetValues = (patch: Partial<TValues>): TValues => {
    // Patch the latest state. The photo picker sets the media id and the
    // frame in one turn; a render snapshot would drop the id on the second call.
    if (leaveLock.current) return stateRef.current.values
    const result = setWizardValues(steps, stateRef.current, patch)
    applyState(result.state, result.leftStepId)
    return result.state.values
  }

  const onPagerScroll = () => {
    if (desktop || syncingScroll.current || !pagerRef.current) return
    const node = pagerRef.current
    const height = node.clientHeight || 1
    const index = Math.round(node.scrollTop / height)
    if (index === state.currentIndex) return
    handleGoTo(index)
  }

  if (!current) {
    return (
      <div className="sf-social-wizard">
        <p className="sf-social-inline-error" role="alert">
          Wizard has no steps.
        </p>
      </div>
    )
  }

  const progressPct =
    steps.length <= 1
      ? 100
      : Math.round((state.currentIndex / (steps.length - 1)) * 100)

  const StepBody = current.component
  const canSkip = Boolean(current.optional)
  const isLast = state.currentIndex >= steps.length - 1
  const previewProps = {
    values: state.values,
    currentStepId: current.id,
    draftId: activeDraftId,
  }
  const coverWizard = previewExpanded && !desktop

  return (
    <div
      className={
        desktop
          ? 'sf-social-wizard sf-social-wizard--desktop'
          : 'sf-social-wizard sf-social-wizard--mobile'
      }
    >
      <div
        className="sf-social-wizard-body"
        {...(coverWizard ? { inert: true } : {})}
      >
      <header className="sf-social-wizard-progress" aria-label={progressLabel}>
        <div
          className="sf-social-wizard-progress-bar"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progressPct}
        >
          <span
            className="sf-social-wizard-progress-fill"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <p className="sf-social-wizard-progress-label">
          {current.title}
          <span className="sf-social-wizard-progress-count">
            {state.currentIndex + 1} / {steps.length}
          </span>
        </p>
      </header>

      {desktop ? (
        <div className="sf-social-wizard-desktop-layout">
          <div className="sf-social-wizard-card">
            <h1 className="sf-social-wizard-title">{current.title}</h1>
            <StepBody
              values={state.values}
              status={wizardStepStatus(state.statuses, current.id)}
              draftId={activeDraftId}
              setValues={handleSetValues}
            />
            {leaveError ? (
              <p className="sf-social-inline-error" role="alert">
                {leaveError}
              </p>
            ) : null}
            <div className="sf-social-wizard-actions">
              <button
                type="button"
                className="sf-social-btn sf-social-btn-ghost"
                onClick={handleBack}
                disabled={leavePending}
              >
                {backLabel}
              </button>
              {canSkip ? (
                <button
                  type="button"
                  className="sf-social-btn"
                  onClick={handleSkip}
                  disabled={leavePending}
                >
                  {skipLabel}
                </button>
              ) : null}
              {!isLast ? (
                <button
                  type="button"
                  className="sf-social-btn sf-social-btn-primary"
                  onClick={handleNext}
                  disabled={leavePending}
                >
                  {nextLabel}
                </button>
              ) : null}
            </div>
          </div>
          {Preview ? <Preview {...previewProps} presentation="desktop" /> : null}
        </div>
      ) : (
        <>
          {Preview ? (
            <Preview
              {...previewProps}
              presentation="peek"
              onExpandPreview={() => setPreviewExpanded(true)}
            />
          ) : null}
          <div
            ref={pagerRef}
            className="sf-social-wizard-pager"
            onScroll={onPagerScroll}
          >
            {steps.map((step, index) => {
              const Body = step.component
              const active = index === state.currentIndex
              return (
                <section
                  key={step.id}
                  className="sf-social-wizard-snap"
                  data-step={step.id}
                  aria-hidden={!active}
                >
                  <h1 className="sf-social-wizard-title">{step.title}</h1>
                  {active ? (
                    <Body
                      values={state.values}
                      status={wizardStepStatus(state.statuses, step.id)}
                      draftId={activeDraftId}
                      setValues={handleSetValues}
                    />
                  ) : (
                    <div className="sf-social-wizard-step-body sf-social-wizard-step-body--inert" />
                  )}
                  {active && leaveError ? (
                    <p className="sf-social-inline-error sf-social-wizard-leave-error" role="alert">
                      {leaveError}
                    </p>
                  ) : null}
                </section>
              )
            })}
          </div>
          <div className="sf-social-wizard-actions sf-social-wizard-actions--sticky">
            <button
              type="button"
              className="sf-social-btn sf-social-btn-ghost"
              onClick={handleBack}
              disabled={leavePending}
            >
              {backLabel}
            </button>
            {canSkip ? (
              <button
                type="button"
                className="sf-social-btn"
                onClick={handleSkip}
                disabled={leavePending}
              >
                {skipLabel}
              </button>
            ) : null}
            {!isLast ? (
              <button
                type="button"
                className="sf-social-btn sf-social-btn-primary"
                onClick={handleNext}
                disabled={leavePending}
              >
                {nextLabel}
              </button>
            ) : null}
          </div>
        </>
      )}
      </div>
      {coverWizard && Preview ? (
        <div className="sf-social-wizard-preview-overlay">
          <Preview
            {...previewProps}
            presentation="expanded"
            onClosePreview={() => setPreviewExpanded(false)}
          />
        </div>
      ) : null}
    </div>
  )
}

/** Reset helper for tests / callers that need a fresh machine. */
export function buildInitialWizardState<TValues extends Record<string, unknown>>(
  steps: WizardStepDefinition<TValues>[],
  initialValues?: Partial<TValues>,
) {
  return createWizardState(steps, initialValues)
}
