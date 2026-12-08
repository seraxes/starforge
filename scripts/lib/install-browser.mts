/**
 * Browser installer gate + install form + gated run (B2–B4).
 *
 * One-time gate password stays in process memory. Requests without a session
 * see only the gate page (admin shell). Correct password sets an in-memory
 * session cookie, then the install form (field model from install-form) is
 * shown. A valid gated submit starts the install runner and returns a progress
 * page in the same response. That page lists each command as it runs (polls
 * /install-progress, and refreshes if scripting is off). Invalid answers stay
 * admin-inline-error with no runner call. A failed run keeps the log and
 * shows admin-inline-error. A finished run shows admin-inline-ok.
 */

import { randomBytes, timingSafeEqual } from 'node:crypto'
import { existsSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

import {
  DEFAULT_PACK_MODULE_IDS,
  planWizardSelection,
} from './install-configure.mts'
import {
  DEFAULT_NPM_AUTH_FILE_PATH,
  INSTALL_FORM_FIELD_ID,
  assertInstallFormOwnerPassword,
  assertSiteUrl,
  buildInstallFormFields,
  type InstallFormField,
} from './install-form.mts'
import type { InstallResult } from './install-core.mts'
import {
  redactInstallProgressText,
  type InstallBrowserProgressEvent,
  type InstallBrowserRunInput,
  type InstallBrowserRunResult,
  type InstallBrowserRunner,
} from './install-browser-run.mts'

/** Cookie name for the in-memory install gate session. */
export const INSTALL_GATE_COOKIE = 'sf_install_gate'

/** Form field name for the gate password (not an install-form field id). */
export const INSTALL_GATE_PASSWORD_FIELD = 'gate-password'

/** Layout sheet the admin shell, mosaic, and fields use (linked before chrome). */
export const INSTALL_BROWSER_LAYOUT_CSS = 'src/app/(frontend)/styles.css'

/** Linked admin chrome stylesheet (relative to the unpacked tree root). */
export const INSTALL_BROWSER_CHROME_CSS =
  'src/core/admin-theme/themes/starforge-gantry/core-chrome.css'

export const INSTALL_BROWSER_BIND_HOST = '127.0.0.1'
export const INSTALL_BROWSER_BIND_PORT = 3000

/** Session-gated JSON document the open install page polls. */
export const INSTALL_BROWSER_PROGRESS_PATH = '/install-progress'

/** Success copy when validation alone succeeds (runner not injected / tests). */
export const INSTALL_FORM_ACCEPTED_DETAIL = 'Answers accepted.'

/** Form lede — Save runs the same install as install.sh. */
export const INSTALL_FORM_LEDE =
  'Same answers as the terminal installer. Save runs the install.'

const REQUIRED_TEXT_FIELD_IDS = [
  INSTALL_FORM_FIELD_ID.databaseUrl,
  INSTALL_FORM_FIELD_ID.redisUrl,
  INSTALL_FORM_FIELD_ID.ownerEmail,
  INSTALL_FORM_FIELD_ID.ownerName,
] as const

const AFFIRMATIVE_VALUES = new Set(['on', 'true', '1', 'yes'])

export type InstallBrowserHttpRequest = {
  method: string
  url: string
  headers: Record<string, string | string[] | undefined>
  body?: string
}

export type InstallBrowserHttpResponse = {
  status: number
  headers: Record<string, string>
  body: string
  /**
   * When true, the starter closes this process after sending the response so
   * starforge.service can take port 3000.
   */
  installFinished?: boolean
}

export type InstallBrowserGate = {
  /** One-time password — process memory only. */
  readonly gatePassword: string
  /** Session tokens issued after a correct password. */
  readonly sessions: Set<string>
  /** Unpacked tree root (for serving admin chrome CSS). */
  readonly rootDir: string
  /**
   * Whether `/etc/starforge/npm-token` is present.
   * When omitted at create time, resolved from DEFAULT_NPM_AUTH_FILE_PATH.
   */
  readonly npmAuthFileExists: boolean
  /** One in-memory install at a time. The open page reads this. */
  readonly job: { current: InstallBrowserJob | null }
}

export type InstallBrowserProgressStep = {
  id: string
  label: string
  state: 'running' | 'done' | 'failed'
}

export type InstallBrowserProgressDocument = {
  phase: 'idle' | 'running' | 'ok' | 'error'
  steps: InstallBrowserProgressStep[]
  detail: string
}

export type InstallBrowserJob = {
  phase: 'running' | 'ok' | 'error'
  steps: InstallBrowserProgressStep[]
  detail: string
  values: InstallBrowserFormValues
  secrets: string[]
}

export type InstallBrowserFormValues = Record<string, string>

export type InstallBrowserFormValidation = InstallResult & {
  values: InstallBrowserFormValues
  optionalSelected: string[]
  selected?: string[]
}

export function generateInstallGatePassword(byteLength = 18): string {
  return randomBytes(byteLength).toString('base64url')
}

export function createInstallBrowserGate(opts: {
  rootDir: string
  gatePassword?: string
  /** Override filesystem probe (tests). Default: existsSync(DEFAULT_NPM_AUTH_FILE_PATH). */
  npmAuthFileExists?: boolean
}): InstallBrowserGate {
  const gatePassword = opts.gatePassword ?? generateInstallGatePassword()
  const npmAuthFileExists =
    opts.npmAuthFileExists ?? existsSync(DEFAULT_NPM_AUTH_FILE_PATH)
  return {
    gatePassword,
    sessions: new Set<string>(),
    rootDir: path.resolve(opts.rootDir),
    npmAuthFileExists,
    job: { current: null },
  }
}

function headerValue(
  headers: Record<string, string | string[] | undefined>,
  name: string,
): string {
  const raw = headers[name] ?? headers[name.toLowerCase()]
  if (Array.isArray(raw)) return raw.join('; ')
  return typeof raw === 'string' ? raw : ''
}

export function parseCookieHeader(cookieHeader: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const part of cookieHeader.split(';')) {
    const trimmed = part.trim()
    if (!trimmed) continue
    const eq = trimmed.indexOf('=')
    if (eq <= 0) continue
    const key = trimmed.slice(0, eq).trim()
    const value = trimmed.slice(eq + 1).trim()
    out[key] = decodeURIComponent(value)
  }
  return out
}

function sessionFromRequest(
  gate: InstallBrowserGate,
  request: InstallBrowserHttpRequest,
): string | null {
  const cookies = parseCookieHeader(headerValue(request.headers, 'cookie'))
  const token = cookies[INSTALL_GATE_COOKIE] ?? ''
  if (!token || !gate.sessions.has(token)) return null
  return token
}

function safeEqualString(expected: string, actual: string): boolean {
  const a = Buffer.from(expected, 'utf8')
  const b = Buffer.from(actual, 'utf8')
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

function parseFormBody(body: string, contentType: string): Record<string, string> {
  const out: Record<string, string> = {}
  if (!contentType.includes('application/x-www-form-urlencoded')) {
    return out
  }
  for (const part of body.split('&')) {
    if (!part) continue
    const eq = part.indexOf('=')
    const rawKey = eq >= 0 ? part.slice(0, eq) : part
    const rawValue = eq >= 0 ? part.slice(eq + 1) : ''
    const key = decodeURIComponent(rawKey.replace(/\+/g, ' '))
    const value = decodeURIComponent(rawValue.replace(/\+/g, ' '))
    out[key] = value
  }
  return out
}

function requestPath(url: string): string {
  try {
    return new URL(url, 'http://127.0.0.1').pathname
  } catch {
    const q = url.indexOf('?')
    return q >= 0 ? url.slice(0, q) : url
  }
}

function htmlEscape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function isAffirmative(value: string): boolean {
  return AFFIRMATIVE_VALUES.has(value.trim().toLowerCase())
}

function moduleIdFromFieldId(fieldId: string): string | null {
  if (!fieldId.startsWith('module:')) return null
  return fieldId.slice('module:'.length)
}

/**
 * Collect optional picks and any posted attempt to drop a default-pack id.
 * Checked optional ids are the only optional selection.
 */
export function collectInstallFormModuleSelection(
  fields: readonly InstallFormField[],
  posted: InstallBrowserFormValues,
): { optionalSelected: string[]; attemptedDropDefault: string[] } {
  const byId = new Map(fields.map((field) => [field.id, field]))
  const optionalSelected: string[] = []
  const attemptedDropDefault: string[] = []
  const defaultPack = new Set<string>(DEFAULT_PACK_MODULE_IDS)

  for (const [key, rawValue] of Object.entries(posted)) {
    const moduleId = moduleIdFromFieldId(key)
    if (!moduleId) continue
    const field = byId.get(key)
    const affirmative = isAffirmative(rawValue)

    if (field?.kind === 'locked' || (!field && defaultPack.has(moduleId))) {
      if (!affirmative) {
        attemptedDropDefault.push(moduleId)
      }
      continue
    }

    if (affirmative) {
      optionalSelected.push(moduleId)
    }
  }

  return { optionalSelected, attemptedDropDefault }
}

/**
 * Validate posted install answers with the same rules as the terminal.
 * Does not run install.
 */
export function validateInstallBrowserForm(opts: {
  fields: readonly InstallFormField[]
  posted: InstallBrowserFormValues
}): InstallBrowserFormValidation {
  const values: InstallBrowserFormValues = { ...opts.posted }
  const fieldIds = new Set(opts.fields.map((field) => field.id))

  const site = assertSiteUrl(values[INSTALL_FORM_FIELD_ID.siteUrl] ?? '')
  if (!site.ok) {
    return {
      ok: false,
      detail: site.detail,
      values,
      optionalSelected: [],
    }
  }

  for (const id of REQUIRED_TEXT_FIELD_IDS) {
    if (!fieldIds.has(id)) continue
    if (!(values[id] ?? '').trim()) {
      const field = opts.fields.find((entry) => entry.id === id)
      return {
        ok: false,
        detail: `${field?.label ?? id} is required`,
        values,
        optionalSelected: [],
      }
    }
  }

  if (fieldIds.has(INSTALL_FORM_FIELD_ID.githubToken)) {
    if (!(values[INSTALL_FORM_FIELD_ID.githubToken] ?? '').trim()) {
      return {
        ok: false,
        detail: 'GitHub Packages token (NODE_AUTH_TOKEN) is required',
        values,
        optionalSelected: [],
      }
    }
  }

  const password = values[INSTALL_FORM_FIELD_ID.ownerPassword] ?? ''
  const confirm = values[INSTALL_FORM_FIELD_ID.confirmPassword] ?? ''
  const passwordCheck = assertInstallFormOwnerPassword(password, confirm)
  if (!passwordCheck.ok) {
    return {
      ok: false,
      detail: passwordCheck.detail,
      values,
      optionalSelected: [],
    }
  }

  const modules = collectInstallFormModuleSelection(opts.fields, values)
  const wizard = planWizardSelection({
    optionalSelected: modules.optionalSelected,
    attemptedDropDefault: modules.attemptedDropDefault,
  })
  if (!wizard.ok) {
    return {
      ok: false,
      detail: wizard.detail,
      values,
      optionalSelected: modules.optionalSelected,
      selected: wizard.selected,
    }
  }

  return {
    ok: true,
    detail: INSTALL_FORM_ACCEPTED_DETAIL,
    values,
    optionalSelected: modules.optionalSelected,
    selected: wizard.selected,
  }
}

function cssHref(relativePath: string): string {
  const urlPath = `/${relativePath.replace(/\\/g, '/')}`
  return urlPath
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/')
}

/** Same left rail the Core admin layout renders. No links into /admin. */
function renderAdminSidebar(currentLabel: string): string {
  return `<aside class="admin-sidebar" data-mobile-open="false">
<div class="admin-sidebar-top">
<div class="admin-sidebar-brand">
<div class="admin-sidebar-brand-row">
<div class="admin-sidebar-brand-main">
<p class="brand"><a class="admin-sidebar-logo">STARFORGE</a></p>
<p class="admin-sidebar-kicker">Admin</p>
</div>
</div>
</div>
</div>
<div class="admin-sidebar-who">
<div class="admin-sidebar-account">
<span class="admin-sidebar-avatar" aria-hidden="true"><span class="admin-sidebar-avatar-initials">IN</span></span>
<span class="admin-sidebar-account-text">
<span class="admin-sidebar-account-name">Installer</span>
<span class="admin-sidebar-account-meta">Setup</span>
</span>
</div>
</div>
<nav id="admin-sidebar-nav" class="admin-sidebar-nav" aria-label="Starforge admin">
<ul class="admin-sidebar-list">
<li class="admin-sidebar-item is-active"><span class="admin-sidebar-link is-current">${htmlEscape(currentLabel)}</span></li>
</ul>
</nav>
</aside>`
}

function renderSaveButton(): string {
  return `<button type="submit" class="gantry-toolbar-btn gantry-toolbar-btn-save">Save</button>`
}

function renderDocument(title: string, sectionHtml: string, headExtra = ''): string {
  const layoutHref = cssHref(INSTALL_BROWSER_LAYOUT_CSS)
  const chromeHref = cssHref(INSTALL_BROWSER_CHROME_CSS)
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${htmlEscape(title)}</title>
<link rel="stylesheet" href="${htmlEscape(layoutHref)}">
<link rel="stylesheet" href="${htmlEscape(chromeHref)}">
${headExtra}
</head>
<body>
<div class="admin-shell" data-sf-admin-theme="starforge-gantry">
${renderAdminSidebar(title)}
<div class="admin-body">
<div class="admin-main">
${sectionHtml}
</div>
</div>
</div>
</body>
</html>
`
}

export function renderInstallGatePage(opts: { error?: string } = {}): string {
  const errorBlock = opts.error
    ? `<p class="admin-inline-error" role="alert">${htmlEscape(opts.error)}</p>\n`
    : ''
  const inner = `<section class="admin-section admin-layouts-full">
<div class="sf-page-editor-head">
<h2>Install gate</h2>
</div>
<p class="lede admin-lede">Enter the one-time gate password printed in the terminal.</p>
${errorBlock}<form method="post" action="/" class="page-settings-form">
<div class="admin-settings-mosaic">
${renderPanel(
  'Gate',
  `<div class="settings-field">
<span>Gate password</span>
<input type="password" name="${INSTALL_GATE_PASSWORD_FIELD}" required autocomplete="off">
</div>`,
)}
</div>
<div class="page-settings-actions sf-page-editor-actions">
${renderSaveButton()}
</div>
</form>
</section>`
  return renderDocument('Install gate', inner)
}

function renderTextField(field: InstallFormField, value: string): string {
  const inputType = field.kind === 'password' || field.secret ? 'password' : 'text'
  const autocomplete = field.secret || field.kind === 'password' ? ' autocomplete="off"' : ''
  return `<div class="settings-field">
<span>${htmlEscape(field.label)}</span>
<input type="${inputType}" name="${htmlEscape(field.id)}" value="${htmlEscape(value)}"${autocomplete}>
</div>`
}

function renderCheckboxField(field: InstallFormField, checked: boolean): string {
  const checkedAttr = checked ? ' checked' : ''
  return `<div class="settings-field settings-flag">
<label>
<input type="checkbox" name="${htmlEscape(field.id)}" value="true"${checkedAttr}>
<span>${htmlEscape(field.label)}</span>
</label>
</div>`
}

function renderLockedField(field: InstallFormField): string {
  return `<div class="settings-field settings-flag">
<label>
<input type="checkbox" value="true" checked disabled>
<span>${htmlEscape(field.label)}</span>
</label>
</div>`
}

function renderPanel(title: string, body: string, wide = false): string {
  const wideClass = wide ? ' page-settings-panel-wide' : ''
  return `<div class="page-settings-panel${wideClass}">
<div class="page-settings-panel-head">
<h3>${htmlEscape(title)}</h3>
</div>
<div class="page-settings-panel-body">
${body}
</div>
</div>`
}

function fieldValue(
  values: InstallBrowserFormValues | undefined,
  id: string,
): string {
  return values?.[id] ?? ''
}

function fieldChecked(
  values: InstallBrowserFormValues | undefined,
  id: string,
): boolean {
  if (!values || !(id in values)) return false
  return isAffirmative(values[id] ?? '')
}

/**
 * Install form (B3). Built from buildInstallFormFields — no second module list.
 */
export function formatInstallProgressLine(step: {
  state: string
  label: string
}): string {
  const mark = step.state === 'done' ? 'done' : step.state === 'failed' ? 'failed' : 'running'
  return `${mark} - ${step.label}`
}

function renderProgressPercent(state: string): string {
  if (state === 'done') return '100%'
  if (state === 'running') return '1%'
  return ''
}

function renderProgressItem(step: InstallBrowserProgressStep): string {
  const line = formatInstallProgressLine(step)
  return `<li data-step-id="${htmlEscape(step.id)}" data-step-state="${htmlEscape(step.state)}"><span class="install-progress-label">${htmlEscape(line)}</span><span class="install-progress-pct">${htmlEscape(renderProgressPercent(step.state))}</span></li>`
}

function renderProgressList(
  steps: readonly InstallBrowserProgressStep[],
  errorDetail = '',
): string {
  const items = steps.map((step) => renderProgressItem(step)).join('\n')
  const error = errorDetail
    ? `<li class="install-progress-error" data-step-state="failed">${htmlEscape(errorDetail)}</li>`
    : ''
  return `<ul id="install-progress-log" aria-live="polite">
${items}
${error}
</ul>`
}

function renderProgressPanel(
  steps: readonly InstallBrowserProgressStep[],
  errorDetail = '',
): string {
  return renderPanel('Progress', renderProgressList(steps, errorDetail), true)
}

function renderProgressScript(): string {
  const pathJson = JSON.stringify(INSTALL_BROWSER_PROGRESS_PATH)
  return `<script>
(function () {
  var list = document.getElementById('install-progress-log');
  var status = document.getElementById('install-progress-status');
  if (!list || !status) return;
  function mark(state) {
    if (state === 'done') return 'done';
    if (state === 'failed') return 'failed';
    return 'running';
  }
  var startedAt = {};
  var pctTimer = 0;
  function percentFor(step) {
    if (step.state === 'done') return '100%';
    if (step.state !== 'running') return '';
    var id = step.id || step.label || 'running';
    if (!startedAt[id]) startedAt[id] = Date.now();
    var elapsed = Date.now() - startedAt[id];
    var pct = Math.floor(95 * (1 - Math.exp(-elapsed / 90000)));
    if (pct < 1) pct = 1;
    return pct + '%';
  }
  function fillStep(li, step) {
    li.setAttribute('data-step-id', step.id || '');
    li.setAttribute('data-step-state', step.state || 'running');
    var label = document.createElement('span');
    label.className = 'install-progress-label';
    label.textContent = mark(step.state) + ' - ' + (step.label || '');
    var pct = document.createElement('span');
    pct.className = 'install-progress-pct';
    pct.textContent = percentFor(step);
    li.appendChild(label);
    li.appendChild(pct);
  }
  function tickPercents() {
    var rows = list.querySelectorAll('li[data-step-state="running"]');
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      var pct = row.querySelector('.install-progress-pct');
      if (!pct) continue;
      var id = row.getAttribute('data-step-id') || 'running';
      pct.textContent = percentFor({ id: id, state: 'running', label: id });
    }
  }
  function render(data) {
    var steps = data.steps || [];
    list.replaceChildren();
    if (steps.length === 0) {
      list.replaceChildren();
      var waiting = document.createElement('li');
      fillStep(waiting, {
        id: 'waiting',
        state: 'running',
        label: 'waiting for the first command',
      });
      list.appendChild(waiting);
    }
    for (var i = 0; i < steps.length; i++) {
      var li = document.createElement('li');
      fillStep(li, steps[i]);
      list.appendChild(li);
    }
    if (data.phase === 'error' && data.detail) {
      var err = document.createElement('li');
      err.className = 'install-progress-error';
      err.setAttribute('data-step-state', 'failed');
      err.textContent = data.detail;
      list.appendChild(err);
    }
    list.scrollTop = list.scrollHeight;
    if (!pctTimer) pctTimer = window.setInterval(tickPercents, 400);
    if (data.phase === 'ok' || data.phase === 'error') {
      window.clearInterval(pctTimer);
      pctTimer = 0;
      status.replaceChildren();
      var note = document.createElement('p');
      note.className = data.phase === 'ok' ? 'admin-inline-ok' : 'admin-inline-error';
      note.setAttribute('role', data.phase === 'ok' ? 'status' : 'alert');
      note.textContent = data.detail || (data.phase === 'ok' ? 'Install finished.' : 'Install failed.');
      status.appendChild(note);
      return;
    }
    window.setTimeout(poll, 1000);
  }
  function poll() {
    fetch(${pathJson}, { credentials: 'same-origin', headers: { accept: 'application/json' } })
      .then(function (res) { return res.json(); })
      .then(render)
      .catch(function () { window.setTimeout(poll, 2000); });
  }
  window.setTimeout(poll, 250);
})();
</script>`
}

/**
 * Same admin shell as the form. Shown in the Save response while steps run.
 * Scripting updates the list in place. Without it, the page refreshes itself.
 */
const INSTALL_PROGRESS_CONSOLE_STYLE = `<style>
#install-progress-log {
  box-sizing: border-box;
  margin: 0;
  min-height: 18rem;
  max-height: 70vh;
  overflow: auto;
  padding: 1rem 1.1rem;
  list-style: none;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.95rem;
  line-height: 1.55;
  background: #0e1520;
  color: #e7eef8;
  border-radius: 0.4rem;
}
#install-progress-log li {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 1rem;
  position: relative;
  white-space: pre-wrap;
  padding: 0.12rem 0;
}
.install-progress-label { min-width: 0; }
.install-progress-pct {
  flex: none;
  font-variant-numeric: tabular-nums;
  opacity: 0.9;
}
#install-progress-log li[data-step-state="done"] { color: #9fd6b2; }
#install-progress-log li[data-step-state="failed"] { color: #ffb4b4; }
#install-progress-log li[data-step-state="running"] .install-progress-label {
  background-image: linear-gradient(
    100deg,
    #c9b56a 0%,
    #f3e3a4 35%,
    #fffef6 50%,
    #f3e3a4 65%,
    #c9b56a 100%
  );
  background-size: 220% 100%;
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  animation: install-progress-text 1.6s linear infinite;
}
@keyframes install-progress-text {
  0% { background-position: 100% 0; }
  100% { background-position: -100% 0; }
}
#install-progress-log li.install-progress-error {
  display: block;
  margin-top: 0.45rem;
  color: #ff8d8d;
  background: none;
  padding-left: 0;
}
#install-progress-log li.install-progress-error .install-progress-label {
  animation: none;
  color: #ff8d8d;
  background: none;
}
#install-progress-status { margin-top: 0.75rem; }
</style>`

export function renderInstallProgressPage(opts: {
  steps: readonly InstallBrowserProgressStep[]
  phase?: 'running' | 'ok' | 'error'
  detail?: string
}): string {
  const phase = opts.phase ?? 'running'
  const note =
    phase === 'ok'
      ? `<p class="admin-inline-ok" role="status">${htmlEscape(opts.detail || 'Install finished.')}</p>`
      : phase === 'error'
        ? `<p class="admin-inline-error" role="alert">${htmlEscape(opts.detail || 'Install failed.')}</p>`
        : ''
  const inner = `${INSTALL_PROGRESS_CONSOLE_STYLE}
<section class="admin-section admin-layouts-full" data-install-progress="${htmlEscape(phase)}">
<div class="sf-page-editor-head">
<h2>Starforge install</h2>
</div>
<p class="lede admin-lede">The log stays on this page. Finished commands stay above the one that is running.</p>
<div id="install-progress-status" aria-live="polite">${note}</div>
<div class="admin-settings-mosaic">
${renderProgressPanel(opts.steps, phase === 'error' ? opts.detail || 'Install failed.' : '')}
</div>
</section>
${renderProgressScript()}`
  return renderDocument('Starforge install', inner)
}

export function renderInstallFormPage(opts: {
  fields: readonly InstallFormField[]
  values?: InstallBrowserFormValues
  error?: string
  ok?: string
  steps?: readonly InstallBrowserProgressStep[]
}): string {
  const byId = new Map(opts.fields.map((field) => [field.id, field]))
  const requireField = (id: string): InstallFormField => {
    const field = byId.get(id)
    if (!field) throw new Error(`Install form field missing: ${id}`)
    return field
  }

  const siteBody = [
    renderTextField(
      requireField(INSTALL_FORM_FIELD_ID.siteUrl),
      fieldValue(opts.values, INSTALL_FORM_FIELD_ID.siteUrl),
    ),
    renderTextField(
      requireField(INSTALL_FORM_FIELD_ID.databaseUrl),
      fieldValue(opts.values, INSTALL_FORM_FIELD_ID.databaseUrl),
    ),
    renderTextField(
      requireField(INSTALL_FORM_FIELD_ID.redisUrl),
      fieldValue(opts.values, INSTALL_FORM_FIELD_ID.redisUrl),
    ),
  ]
  const tokenField = byId.get(INSTALL_FORM_FIELD_ID.githubToken)
  if (tokenField) {
    siteBody.push(
      renderTextField(
        tokenField,
        fieldValue(opts.values, INSTALL_FORM_FIELD_ID.githubToken),
      ),
    )
  }

  const ownerBody = [
    renderTextField(
      requireField(INSTALL_FORM_FIELD_ID.ownerEmail),
      fieldValue(opts.values, INSTALL_FORM_FIELD_ID.ownerEmail),
    ),
    renderTextField(
      requireField(INSTALL_FORM_FIELD_ID.ownerName),
      fieldValue(opts.values, INSTALL_FORM_FIELD_ID.ownerName),
    ),
    renderTextField(
      requireField(INSTALL_FORM_FIELD_ID.ownerPassword),
      fieldValue(opts.values, INSTALL_FORM_FIELD_ID.ownerPassword),
    ),
    renderTextField(
      requireField(INSTALL_FORM_FIELD_ID.confirmPassword),
      fieldValue(opts.values, INSTALL_FORM_FIELD_ID.confirmPassword),
    ),
  ].join('\n')

  const moduleRows = opts.fields
    .filter((field) => field.kind === 'locked' || field.kind === 'checkbox')
    .map((field) =>
      field.kind === 'locked'
        ? renderLockedField(field)
        : renderCheckboxField(field, fieldChecked(opts.values, field.id)),
    )
  const moduleBody = [
    `<p class="settings-hint">The default pack stays on. Optional modules are the rows you can check.</p>`,
    ...moduleRows,
  ].join('\n')

  const feedback = opts.error
    ? `<p class="admin-inline-error" role="alert">${htmlEscape(opts.error)}</p>\n`
    : opts.ok
      ? `<p class="admin-inline-ok" role="status">${htmlEscape(opts.ok)}</p>\n`
      : ''
  const progressBlock =
    opts.steps && opts.steps.length > 0
      ? `${renderProgressPanel(opts.steps)}\n`
      : ''

  const inner = `<section class="admin-section admin-layouts-full">
<form method="post" action="/" class="page-settings-form">
<div class="sf-page-editor-head">
<h2>Starforge install</h2>
<div class="page-settings-actions">
${renderSaveButton()}
</div>
</div>
<p class="lede admin-lede">${htmlEscape(INSTALL_FORM_LEDE)}</p>
${feedback}<div class="admin-settings-mosaic">
${progressBlock}${renderPanel('Site and database', siteBody.join('\n'))}
${renderPanel('Owner', ownerBody)}
${renderPanel('Optional modules', moduleBody, true)}
</div>
<div class="page-settings-actions sf-page-editor-actions">
${renderSaveButton()}
</div>
</form>
</section>`
  return renderDocument('Starforge install', inner)
}

function valuesForRedisplay(
  values: InstallBrowserFormValues,
  run: InstallBrowserRunResult,
): InstallBrowserFormValues {
  const next = { ...values }
  // Never put a generated password back into the password inputs.
  if (run.generatedOwnerPassword) {
    next[INSTALL_FORM_FIELD_ID.ownerPassword] = ''
    next[INSTALL_FORM_FIELD_ID.confirmPassword] = ''
  }
  // Never redisplay the GitHub token.
  if (INSTALL_FORM_FIELD_ID.githubToken in next) {
    next[INSTALL_FORM_FIELD_ID.githubToken] = ''
  }
  return next
}

function textResponse(
  status: number,
  body: string,
  extraHeaders: Record<string, string> = {},
): InstallBrowserHttpResponse {
  return {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      ...extraHeaders,
    },
    body,
  }
}

function resolveSafeFile(rootDir: string, urlPath: string): string | null {
  const decoded = decodeURIComponent(urlPath)
  if (!decoded.startsWith('/') || decoded.includes('\0')) return null
  const rel = decoded.replace(/^\/+/, '').replace(/\\/g, '/')
  if (!rel || rel.includes('..')) return null
  const absolute = path.resolve(rootDir, rel)
  const rootResolved = path.resolve(rootDir)
  if (absolute !== rootResolved && !absolute.startsWith(rootResolved + path.sep)) {
    return null
  }
  return absolute
}

function serveStaticFromRoot(
  gate: InstallBrowserGate,
  urlPath: string,
): InstallBrowserHttpResponse | null {
  const absolute = resolveSafeFile(gate.rootDir, urlPath)
  if (!absolute || !existsSync(absolute)) return null
  try {
    if (!statSync(absolute).isFile()) return null
  } catch {
    return null
  }
  const ext = path.extname(absolute).toLowerCase()
  if (ext !== '.css') return null
  const body = readFileSync(absolute, 'utf8')
  return {
    status: 200,
    headers: {
      'content-type': 'text/css; charset=utf-8',
      'cache-control': 'no-store',
    },
    body,
  }
}

function issueSession(gate: InstallBrowserGate): string {
  const token = randomBytes(24).toString('base64url')
  gate.sessions.add(token)
  return token
}

function sessionCookieHeader(token: string): string {
  return `${INSTALL_GATE_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Secure`
}

function formFieldsForGate(gate: InstallBrowserGate): InstallFormField[] {
  return buildInstallFormFields({ npmAuthFileExists: gate.npmAuthFileExists })
}

function respondWithInstallForm(
  gate: InstallBrowserGate,
  opts: {
    status?: number
    values?: InstallBrowserFormValues
    error?: string
    ok?: string
    steps?: readonly InstallBrowserProgressStep[]
    extraHeaders?: Record<string, string>
  } = {},
): InstallBrowserHttpResponse {
  return textResponse(
    opts.status ?? 200,
    renderInstallFormPage({
      fields: formFieldsForGate(gate),
      values: opts.values,
      error: opts.error,
      ok: opts.ok,
      steps: opts.steps,
    }),
    opts.extraHeaders,
  )
}

function secretsFromPosted(values: InstallBrowserFormValues): string[] {
  const secrets: string[] = []
  const add = (value: string | undefined) => {
    const trimmed = (value ?? '').trim()
    if (trimmed.length >= 6) secrets.push(trimmed)
  }
  add(values[INSTALL_FORM_FIELD_ID.githubToken])
  add(values[INSTALL_FORM_FIELD_ID.ownerPassword])
  add(values[INSTALL_FORM_FIELD_ID.confirmPassword])
  add(values[INSTALL_FORM_FIELD_ID.databaseUrl])
  const databaseUrl = values[INSTALL_FORM_FIELD_ID.databaseUrl] ?? ''
  const match = databaseUrl.match(/^[a-z][a-z0-9+.-]*:\/\/[^:/?#]+:([^@/]+)@/i)
  add(match?.[1])
  return secrets
}

function applyProgressEvent(job: InstallBrowserJob, event: InstallBrowserProgressEvent): void {
  const label = redactInstallProgressText(event.label, job.secrets)
  const existing = job.steps.find((step) => step.id === event.id)
  if (existing) {
    existing.label = label
    existing.state = event.state
    return
  }
  job.steps.push({ id: event.id, label, state: event.state })
}

function settleJob(job: InstallBrowserJob, run: InstallBrowserRunResult): void {
  job.phase = run.ok && run.finished ? 'ok' : 'error'
  // Success copy includes the one-time owner password. Strip token-shaped
  // strings only, so that password stays on the result page.
  job.detail =
    job.phase === 'ok'
      ? redactInstallProgressText(run.detail, [])
      : redactInstallProgressText(run.detail, job.secrets)
  job.values = valuesForRedisplay(job.values, run)
  if (job.phase === 'error') {
    const running = job.steps.find((step) => step.state === 'running')
    if (running) running.state = 'failed'
  } else {
    for (const step of job.steps) {
      if (step.state === 'running') step.state = 'done'
    }
  }
}

function failJob(job: InstallBrowserJob, detail: string): void {
  job.phase = 'error'
  job.detail = redactInstallProgressText(detail, job.secrets)
  const running = job.steps.find((step) => step.state === 'running')
  if (running) running.state = 'failed'
}

export function installBrowserProgressDocument(
  job: InstallBrowserJob | null,
): InstallBrowserProgressDocument {
  if (!job) return { phase: 'idle', steps: [], detail: '' }
  return {
    phase: job.phase,
    steps: job.steps.map((step) => ({ id: step.id, label: step.label, state: step.state })),
    detail: job.detail,
  }
}

function jsonResponse(
  body: InstallBrowserProgressDocument,
  installFinished = false,
): InstallBrowserHttpResponse {
  return {
    status: 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
    body: JSON.stringify(body),
    installFinished: installFinished || undefined,
  }
}

function respondWithJob(
  gate: InstallBrowserGate,
  job: InstallBrowserJob,
): InstallBrowserHttpResponse {
  const response = textResponse(
    job.phase === 'error' ? 400 : 200,
    renderInstallProgressPage({
      steps: job.steps,
      phase: job.phase,
      detail: job.detail,
    }),
  )
  if (job.phase === 'ok') response.installFinished = true
  else if (job.phase === 'error') response.installFinished = false
  return response
}

function startInstallJob(
  gate: InstallBrowserGate,
  input: InstallBrowserRunInput,
  values: InstallBrowserFormValues,
  runInstall: InstallBrowserRunner,
): InstallBrowserJob {
  const job: InstallBrowserJob = {
    phase: 'running',
    steps: [],
    detail: '',
    values,
    secrets: secretsFromPosted(values),
  }
  gate.job.current = job
  // Run until the first await so the response already lists the running step.
  // Waiting for a later poll left the page on "waiting for the first command"
  // whenever that poll did not return.
  try {
    const pending = runInstall({
      ...input,
      onProgress: (event) => applyProgressEvent(job, event),
    })
    void Promise.resolve(pending).then(
      (run) => settleJob(job, run),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error)
        failJob(job, message)
      },
    )
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    failJob(job, message)
  }
  return job
}

/**
 * Request handler for the install gate and form. Tests call this without binding a port.
 * Pass `runInstall` to execute install after a valid gated submit.
 */
export async function handleInstallBrowserRequest(
  gate: InstallBrowserGate,
  request: InstallBrowserHttpRequest,
  opts: { runInstall?: InstallBrowserRunner } = {},
): Promise<InstallBrowserHttpResponse> {
  const method = (request.method || 'GET').toUpperCase()
  const pathname = requestPath(request.url || '/')

  if (method === 'GET' || method === 'HEAD') {
    const staticResponse = serveStaticFromRoot(gate, pathname)
    if (staticResponse) {
      if (method === 'HEAD') {
        return { ...staticResponse, body: '' }
      }
      return staticResponse
    }
  }

  const session = sessionFromRequest(gate, request)
  if (session) {
    if (
      (method === 'GET' || method === 'HEAD') &&
      pathname === INSTALL_BROWSER_PROGRESS_PATH
    ) {
      const doc = installBrowserProgressDocument(gate.job.current)
      const response = jsonResponse(doc, doc.phase === 'ok')
      if (method === 'HEAD') return { ...response, body: '' }
      return response
    }

    if (method === 'POST' && pathname === '/') {
      const contentType = headerValue(request.headers, 'content-type').toLowerCase()
      const posted = parseFormBody(request.body ?? '', contentType)
      const fields = formFieldsForGate(gate)
      const result = validateInstallBrowserForm({ fields, posted })
      if (!result.ok) {
        return respondWithInstallForm(gate, {
          status: 400,
          values: result.values,
          error: result.detail,
        })
      }

      if (!opts.runInstall) {
        return respondWithInstallForm(gate, {
          status: 200,
          values: result.values,
          ok: INSTALL_FORM_ACCEPTED_DETAIL,
        })
      }

      const current = gate.job.current
      if (current?.phase === 'running' || current?.phase === 'ok') {
        return respondWithJob(gate, current)
      }

      const runInput: InstallBrowserRunInput = {
        rootDir: gate.rootDir,
        values: result.values,
        selected: result.selected ?? [],
        optionalSelected: result.optionalSelected,
        npmAuthFileExists: gate.npmAuthFileExists,
      }
      const job = startInstallJob(gate, runInput, result.values, opts.runInstall)
      return respondWithJob(gate, job)
    }

    if (gate.job.current && (method === 'GET' || method === 'HEAD')) {
      const response = respondWithJob(gate, gate.job.current)
      if (method === 'HEAD') return { ...response, body: '' }
      return response
    }
    return respondWithInstallForm(gate)
  }

  if (method === 'POST' && pathname === '/') {
    const contentType = headerValue(request.headers, 'content-type').toLowerCase()
    const fields = parseFormBody(request.body ?? '', contentType)
    const submitted = fields[INSTALL_GATE_PASSWORD_FIELD] ?? ''
    if (safeEqualString(gate.gatePassword, submitted)) {
      const token = issueSession(gate)
      return respondWithInstallForm(gate, {
        extraHeaders: {
          'set-cookie': sessionCookieHeader(token),
        },
      })
    }
    return textResponse(401, renderInstallGatePage({ error: 'Wrong password.' }))
  }

  return textResponse(200, renderInstallGatePage())
}

export type { InstallBrowserRunner, InstallBrowserRunResult, InstallBrowserRunInput }
