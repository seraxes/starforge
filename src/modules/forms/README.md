# product:forms

Layer: base (manifest boot tag — not retagged)

Class: advanced — `requires` Media ([2026-11-26-base-vs-advanced](../../../docs/project-context/docs/decisions/2026-11-26-base-vs-advanced.md))

Status: shipped

## Owns

Form **engine** (types, expr, logic, evaluate, store, admin actions, presets) in this folder. Field schema stays form data; the form builder is the layout canvas. Postgres tables `sf_forms`, `sf_form_submissions`, `sf_form_settings` (same names and columns in `schema.ts`). Admin UI in `admin/` (list, builder, settings, submissions). Built-in presets: contact, survey, event-registration, voting, ticket, profile, subscription-registration, onboarding-training-points, blank — create-from-preset in Forms admin (categories: Events, Subscriptions, Profiles, Onboarding, General, Support). Protected built-in definition ids are not deletable. Success mail goes through Email Manager `emitEmailTrigger` only — never `getMailer()` fallback. Companion particle pack: `src/modules/form/` (`id: form`, requires `product:forms`). The Forms list only lists and links; it does not seed Events, Profiles, Subscriptions, Onboarding, or Ads definitions (owners seed via `ensureFormDefinitionSeed`). Protected ids include `ads-advertiser`.

## Consumes

- **`product:media`** (hard `requires`) — uploads / picker for file fields
- **`product:email-manager`** (`optionalRequires`) — form-submitted / success triggers; soft-skip when off
- Host shims from `admin.routes` so `/admin/forms`, `/admin/forms/settings`, `/admin/forms/[formId]`, and `/admin/forms/submissions` stay the same URLs

## Public door

`@/modules/forms/api` (client-safe) — evaluate, presets, `registerFormPreset`, and pure helpers:

`addFormPresetListener`, `clearFormPresetRegistrations`, `getRegisteredFormPreset`, `listRegisteredFormPresets`, `registerFormPreset`, `runFormPresetOnSubmitted`, `DEFAULT_CONTACT_FORM_ID`, `DEFAULT_EVENT_REGISTRATION_FORM_ID`, `DEFAULT_PROFILE_FORM_ID`, `DEFAULT_SUBSCRIPTION_REGISTRATION_FORM_ID`, `DEFAULT_ONBOARDING_TRAINING_POINTS_FORM_ID`, `DEFAULT_ADS_ADVERTISER_FORM_ID`, `FORM_PRESETS`, `defaultMessagesForPreset`, `fieldsForPreset`, `getFormPresetMeta`, `isFormPresetId`, `isProtectedFormDefinitionId`, `listFormPresetMetas`, `listFormPresetsByCategory`, `presetSeedFields`, `emptyFormDefinitionDocument`, `formHasCaptchaField`, `serializeFormDefinitionDocument`, `createRowDraft`, `ensureFormSectionsEmptyRows`, `computeLiveValues`, `evaluateAndValidateFields`, `describeDateTimeConstraints`, `htmlInputTypeForField`, `isDateTimeFieldType`, `fieldsToJsonSchema`.

`@/modules/forms/api.server` — definition load/save and submission writes (`server-only`):

`listFormDefinitions`, `listLatestFormSubmissionForUser`, `updateLatestFormSubmissionForUser`, `getFormSubmissionForUser`, `createFormSubmissionForUser`, `loadLayoutFormCatalog`, `loadFormDefinition`, `ensureFormDefinitionSeed`, `saveFormDefinitionDocument`, `createFormDefinition`, `submitFormAction`.

Events, Profiles, Payments, and Onboarding import those doors only. `'use client'` surfaces use `api` only. Catalog / nav views / admin area metadata: `manifest.ts`.

## Admin surfaces

- `/admin/forms`, `/admin/forms/settings`, `/admin/forms/[formId]` (optional `?embed=1` hides the admin shell and Forms section nav for host dialogs such as Onboarding Edit; save still uses `saveFormDefinitionAction`), `/admin/forms/submissions`
- ACL area: `forms`
- Dashboard: `forms.submissions`

## Boot and jobs

None. Consumer packs seed their definitions from their own boot (Events / Profiles / Subscriptions / Onboarding / Ads).

## Known gaps

- List does not seed Events / Profiles / Subscriptions / Onboarding / Ads definitions — owners call `ensureFormDefinitionSeed`
- Quiz mode is not built. A later Forms slice adds correct answers and a pass mark on a definition. Onboarding will store the attempt and the qualification. Onboarding does not grow a question builder.
- `updateLatestFormSubmissionForUser` updates the newest submission in place (file replace keeps prior Media ids on `${name}__history`). Onboarding person-card / driver-home editors call this door; this pack does not ship those UIs.
- `createFormSubmissionForUser` inserts a submission for a known Core user id (callers create the user first; the client must not supply the id). Empty user, empty definition, or unknown definition writes nothing.
- `getFormSubmissionForUser` returns one submission by id only when the user id matches. Another user, empty ids, or a missing row → null. Support reads shift-change answers through this door; packs do not import the Forms store.
- Captcha / upload security covered by verify scripts outside `test:unit`

## Tests

`src/modules/forms/expr.test.ts`, `logic.test.ts`, `evaluate.test.ts`, `date-constraints.test.ts`, `presets.test.ts`, `rows.test.ts`, `schema.test.ts`, `embed-mode.test.ts` (`embed=1` hides the admin shell; missing flag keeps the normal builder), `submission-lookup.test.ts` (newest submission for a user + definition; by-id owner match; other users hidden), `submission-update.test.ts` (in-place latest update; file history; other users refused), `src/modules/forms/dashboard/forms-stats-format.test.ts`
