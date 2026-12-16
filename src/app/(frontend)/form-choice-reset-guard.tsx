'use client'

import { useLayoutEffect } from 'react'

import { installFormChoiceResetGuard } from './form-choice-reset'

/**
 * React resets a form after every Server Action. Install the choice-control
 * guard on submit, before that reset, for every form in the app.
 */
export function FormChoiceResetGuard() {
  useLayoutEffect(() => {
    const onSubmit = (event: Event) => {
      const form = event.target
      if (form instanceof HTMLFormElement) installFormChoiceResetGuard(form)
    }
    document.addEventListener('submit', onSubmit, true)
    return () => document.removeEventListener('submit', onSubmit, true)
  }, [])
  return null
}
