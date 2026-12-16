import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { Window } from 'happy-dom'

import {
  installFormChoiceResetGuard,
  resetKeepingSubmittedChoices,
  type ChoiceResetControl,
} from './form-choice-reset'

/** Mirrors HTMLFormElement.reset for the controls this helper models. */
function nativeReset(controls: ChoiceResetControl[]): void {
  for (const control of controls) {
    if (control.type === 'checkbox' || control.type === 'radio') {
      control.checked = control.defaultChecked
      continue
    }
    if (control.type === 'select') {
      const anyDefault = control.options.some((option) => option.defaultSelected)
      control.options.forEach((option, index) => {
        option.selected = anyDefault ? option.defaultSelected : index === 0
      })
      continue
    }
    if (control.type === 'text') {
      control.value = control.defaultValue
    }
  }
}

describe('resetKeepingSubmittedChoices', () => {
  it('keeps a toggled checkbox, radio, and select after reset (success path)', () => {
    const controls: ChoiceResetControl[] = [
      { type: 'checkbox', checked: true, defaultChecked: false },
      { type: 'radio', checked: false, defaultChecked: true },
      { type: 'radio', checked: true, defaultChecked: false },
      {
        type: 'select',
        options: [
          { selected: false, defaultSelected: true },
          { selected: true, defaultSelected: false },
        ],
      },
    ]

    resetKeepingSubmittedChoices(controls, () => nativeReset(controls))

    assert.equal(controls[0]?.type === 'checkbox' && controls[0].checked, true)
    assert.equal(controls[1]?.type === 'radio' && controls[1].checked, false)
    assert.equal(controls[2]?.type === 'radio' && controls[2].checked, true)
    assert.equal(controls[3]?.type === 'select' && controls[3].options[0]?.selected, false)
    assert.equal(controls[3]?.type === 'select' && controls[3].options[1]?.selected, true)
  })

  it('still clears text and tolerates an empty control list (failure path)', () => {
    const text: ChoiceResetControl = { type: 'text', value: 'Account', defaultValue: '' }
    let nativeCalls = 0

    resetKeepingSubmittedChoices([text], () => {
      nativeCalls += 1
      nativeReset([text])
    })
    resetKeepingSubmittedChoices([], () => {
      nativeCalls += 1
    })

    assert.equal(text.value, '')
    assert.equal(nativeCalls, 2)
  })

  it('keeps a real checkbox and select across form.reset and still clears text', async () => {
    const window = new Window()
    const globals = globalThis as unknown as Record<string, unknown>
    const previous = {
      HTMLFormElement: globals.HTMLFormElement,
      HTMLInputElement: globals.HTMLInputElement,
      HTMLSelectElement: globals.HTMLSelectElement,
    }
    globals.HTMLFormElement = window.HTMLFormElement
    globals.HTMLInputElement = window.HTMLInputElement
    globals.HTMLSelectElement = window.HTMLSelectElement

    try {
      const form = window.document.createElement('form')
      const checkbox = window.document.createElement('input')
      checkbox.type = 'checkbox'
      const text = window.document.createElement('input')
      text.type = 'text'
      const select = window.document.createElement('select')
      const free6 = window.document.createElement('option')
      free6.value = '6-free'
      const free7 = window.document.createElement('option')
      free7.value = '7-free'
      select.append(free6, free7)
      form.append(checkbox, text, select)
      window.document.body.appendChild(form)

      checkbox.checked = true
      text.value = 'typed'
      ;(free6 as unknown as { defaultSelected: boolean }).defaultSelected = true
      free7.selected = true
      form.reset()
      assert.equal(checkbox.checked, false)

      checkbox.checked = true
      text.value = 'typed'
      free7.selected = true
      installFormChoiceResetGuard(form as unknown as HTMLFormElement)
      form.reset()

      assert.equal(checkbox.checked, true)
      assert.equal(select.value, '7-free')
      assert.equal(text.value, '')
    } finally {
      for (const name of ['HTMLFormElement', 'HTMLInputElement', 'HTMLSelectElement'] as const) {
        if (previous[name] === undefined) delete globals[name]
        else globals[name] = previous[name]
      }
      await window.happyDOM.close()
    }
  })
})
