/**
 * React 19 calls `form.reset()` after a Server Action. Reset restores
 * mount-time `defaultChecked` / `defaultSelected`, including on controlled
 * checkboxes and selects (React does not refresh those defaults when
 * `checked` / `value` change). The control then shows the old choice until
 * a hard reload, even though the save already landed.
 *
 * Choice controls (checkbox, radio, select) are snapshotted and written back
 * after the native reset. Text, hidden fields, and file inputs still reset so
 * create forms can clear.
 */

export type CheckControl = {
  type: 'checkbox' | 'radio'
  checked: boolean
  defaultChecked: boolean
}

export type SelectOptionControl = {
  selected: boolean
  defaultSelected: boolean
}

export type SelectControl = {
  type: 'select'
  options: SelectOptionControl[]
}

export type TextControl = {
  type: 'text'
  value: string
  defaultValue: string
}

export type ChoiceResetControl = CheckControl | SelectControl | TextControl

type ChoiceSnapshot =
  | { type: 'checkbox' | 'radio'; checked: boolean }
  | { type: 'select'; selected: boolean[] }
  | { type: 'text' }

function snapshotChoices(controls: readonly ChoiceResetControl[]): ChoiceSnapshot[] {
  return controls.map((control) => {
    if (control.type === 'select') {
      return { type: 'select', selected: control.options.map((option) => option.selected) }
    }
    if (control.type === 'checkbox' || control.type === 'radio') {
      return { type: control.type, checked: control.checked }
    }
    return { type: 'text' }
  })
}

function restoreChoices(controls: readonly ChoiceResetControl[], saved: readonly ChoiceSnapshot[]): void {
  // False first, then true. A single-select or radio group drops the previous
  // selection when the chosen control is turned on, so the chosen one must be last.
  const turnOn: Array<() => void> = []
  for (let index = 0; index < controls.length; index++) {
    const control = controls[index]
    const snap = saved[index]
    if (!control || !snap) continue
    if (
      (control.type === 'checkbox' || control.type === 'radio') &&
      snap.type === control.type
    ) {
      if (snap.checked) turnOn.push(() => {
        control.checked = true
      })
      else control.checked = false
      continue
    }
    if (control.type === 'select' && snap.type === 'select') {
      for (let optionIndex = 0; optionIndex < control.options.length; optionIndex++) {
        const option = control.options[optionIndex]
        if (!option) continue
        if (snap.selected[optionIndex]) {
          turnOn.push(() => {
            option.selected = true
          })
        } else {
          option.selected = false
        }
      }
    }
  }
  for (const apply of turnOn) apply()
}

/** Run the browser reset, then put checkbox / radio / select values back. */
export function resetKeepingSubmittedChoices(
  controls: readonly ChoiceResetControl[],
  nativeReset: () => void,
): void {
  const saved = snapshotChoices(controls)
  nativeReset()
  restoreChoices(controls, saved)
}

function controlsFromForm(form: HTMLFormElement): ChoiceResetControl[] {
  const controls: ChoiceResetControl[] = []
  const elements = form.elements
  for (let index = 0; index < elements.length; index++) {
    const el = elements[index]
    if (!el) continue
    if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) {
      const input = el
      const type = input.type === 'radio' ? 'radio' : 'checkbox'
      controls.push({
        type,
        get checked() {
          return input.checked
        },
        set checked(value: boolean) {
          input.checked = value
        },
        get defaultChecked() {
          return input.defaultChecked
        },
        set defaultChecked(value: boolean) {
          input.defaultChecked = value
        },
      })
      continue
    }
    if (el instanceof HTMLSelectElement) {
      const select = el
      controls.push({
        type: 'select',
        options: Array.from(select.options, (option) => ({
          get selected() {
            return option.selected
          },
          set selected(value: boolean) {
            option.selected = value
          },
          get defaultSelected() {
            return option.defaultSelected
          },
          set defaultSelected(value: boolean) {
            option.defaultSelected = value
          },
        })),
      })
    }
  }
  return controls
}

const guardedForms = new WeakSet<HTMLFormElement>()

/** Instance-level wrap so React's post-action `form.reset()` keeps choice values. */
export function installFormChoiceResetGuard(form: HTMLFormElement): void {
  if (guardedForms.has(form)) return
  guardedForms.add(form)
  const nativeReset = HTMLFormElement.prototype.reset
  form.reset = function resetKeepingSubmittedChoicesOnForm() {
    resetKeepingSubmittedChoices(controlsFromForm(form), () => {
      nativeReset.call(form)
    })
  }
}
