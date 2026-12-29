/**
 * Allowlisted env keys editable from Core admin → Site Chrome → Environment.
 * Secrets never go to Postgres / Site Chrome / Payload — only `.env.local`.
 */

export type EnvEditorFieldKind = 'text' | 'password' | 'url' | 'enum'

export type EnvEditorField = {
  key: string
  label: string
  description: string
  /** Mask in UI; empty submit keeps existing value. */
  secret: boolean
  kind: EnvEditorFieldKind
  /** Optional fixed choices for enum fields. */
  options?: { value: string; label: string }[]
  /** Shown near the field when editing is dangerous. */
  warning?: string
  group: EnvEditorGroupId
}

export type EnvEditorGroupId =
  | 'core'
  | 'auth'
  | 'admins'
  | 'modules'
  | 'infra'
  | 'captcha'
  | 'mail'
  | 'llm'
  | 'music'
  | 'payments'
  | 'signatures'
  | 'editor'

export type EnvEditorGroup = {
  id: EnvEditorGroupId
  label: string
  hint: string
}

export const ENV_EDITOR_GROUPS: EnvEditorGroup[] = [
  {
    id: 'core',
    label: 'Database & CMS',
    hint: 'Connection and Payload secret. Wrong values break the site until you fix the file.',
  },
  {
    id: 'auth',
    label: 'Auth URLs & secret',
    hint: 'Better Auth + public app origin.',
  },
  {
    id: 'admins',
    label: 'Bootstrap admins',
    hint: 'Comma-separated emails. Developer list gates this Environment panel and script fields.',
  },
  {
    id: 'modules',
    label: 'Modules allowlist',
    hint: 'Optional override of starforge.modules.json for generate/predev/prebuild.',
  },
  {
    id: 'infra',
    label: 'Cache & media storage',
    hint: 'Leave unset for local defaults (Next tags / disk media). When STARFORGE_MEDIA_STORAGE=s3, set all required S3_* or boot/Media stay not ready (no silent local fallback).',
  },
  {
    id: 'captcha',
    label: 'Turnstile',
    hint: 'Chrome only enables/provider; keys live here.',
  },
  {
    id: 'mail',
    label: 'Outbound email secrets',
    hint: 'Chrome enable/provider/From; SMTP / Resend credentials here.',
  },
  {
    id: 'llm',
    label: 'LLM provider',
    hint: 'Optional complete() for Events Draft description. Console is the local stub. A real adapter ships only when its key is already in env. Secrets stay in this overlay — never Site Settings.',
  },
  {
    id: 'music',
    label: 'Music catalog',
    hint: 'Soundstripe and Epidemic Sound keys for MusicCatalogPort. Social never hard-codes a vendor. Secrets stay in this overlay — never Site Settings.',
  },
  {
    id: 'payments',
    label: 'Payments & fiscal secrets',
    hint: 'Gateway + NAV keys only. Enable methods in Payments admin — never store secrets in Postgres. SF_PAYMENTS_PROVIDER lists adapters registered in src/core/payments. A new gateway is src/core/payments/<id>.ts plus an import in register-online.ts.',
  },
  {
    id: 'signatures',
    label: 'Signature provider secrets',
    hint: 'DocuSign, DocuSign EU QES, NetLock, and later providers for product:documents. Secrets stay in the env overlay — an admin does not upload a provider. A new adapter is src/core/signatures/<id>.ts plus an import in register-online.ts.',
  },
  {
    id: 'editor',
    label: 'Environment editor policy',
    hint: 'Production is read-only unless write is forced. off = read-only everywhere.',
  },
]

export const ENV_EDITOR_FIELDS: EnvEditorField[] = [
  {
    key: 'DATABASE_URL',
    label: 'DATABASE_URL',
    description: 'Postgres connection string (matches docker-compose locally).',
    secret: true,
    kind: 'password',
    warning: 'A bad URL locks Core DB access after restart.',
    group: 'core',
  },
  {
    key: 'PAYLOAD_SECRET',
    label: 'PAYLOAD_SECRET',
    description:
      'Long random string for Payload. Not a CMS login secret. Merchant credential encryption uses SF_PAY_CREDENTIALS_KEY (required in production).',
    secret: true,
    kind: 'password',
    warning: 'Changing this invalidates Payload-signed tokens after restart.',
    group: 'core',
  },
  {
    key: 'BETTER_AUTH_SECRET',
    label: 'BETTER_AUTH_SECRET',
    description:
      'Better Auth signing secret (sole Starforge sign-in). Also used to sign the Environment unlock cookie.',
    secret: true,
    kind: 'password',
    warning: 'Changing this invalidates app sessions after restart.',
    group: 'auth',
  },
  {
    key: 'GOOGLE_CLIENT_ID',
    label: 'GOOGLE_CLIENT_ID',
    description:
      'Google OAuth client ID. Continue with Google on /login only when this and GOOGLE_CLIENT_SECRET are both set. Redirect URI: {BETTER_AUTH_URL}/api/auth/callback/google',
    secret: true,
    kind: 'password',
    group: 'auth',
  },
  {
    key: 'GOOGLE_CLIENT_SECRET',
    label: 'GOOGLE_CLIENT_SECRET',
    description:
      'Google OAuth client secret. Pair with GOOGLE_CLIENT_ID; leave both empty to hide Google sign-in.',
    secret: true,
    kind: 'password',
    warning: 'Never expose this to the browser. Restart after changing.',
    group: 'auth',
  },
  {
    key: 'FACEBOOK_CLIENT_ID',
    label: 'FACEBOOK_CLIENT_ID',
    description:
      'Facebook App ID. Continue with Facebook on /login only when this and FACEBOOK_CLIENT_SECRET are both set. Redirect URI: {BETTER_AUTH_URL}/api/auth/callback/facebook',
    secret: true,
    kind: 'password',
    group: 'auth',
  },
  {
    key: 'FACEBOOK_CLIENT_SECRET',
    label: 'FACEBOOK_CLIENT_SECRET',
    description:
      'Facebook App Secret. Pair with FACEBOOK_CLIENT_ID; leave both empty to hide Facebook sign-in.',
    secret: true,
    kind: 'password',
    warning: 'Never expose this to the browser. Restart after changing.',
    group: 'auth',
  },
  {
    key: 'APPLE_CLIENT_ID',
    label: 'APPLE_CLIENT_ID',
    description:
      'Apple Services ID (Sign in with Apple). Needs TEAM_ID, KEY_ID, and PRIVATE_KEY too. Redirect URI: {BETTER_AUTH_URL}/api/auth/callback/apple',
    secret: true,
    kind: 'password',
    group: 'auth',
  },
  {
    key: 'APPLE_TEAM_ID',
    label: 'APPLE_TEAM_ID',
    description: 'Apple Developer Team ID for Sign in with Apple client-secret JWT.',
    secret: true,
    kind: 'password',
    group: 'auth',
  },
  {
    key: 'APPLE_KEY_ID',
    label: 'APPLE_KEY_ID',
    description: 'Apple Sign in with Apple key id (kid) for the client-secret JWT header.',
    secret: true,
    kind: 'password',
    group: 'auth',
  },
  {
    key: 'APPLE_PRIVATE_KEY',
    label: 'APPLE_PRIVATE_KEY',
    description:
      'Apple Sign in with Apple PKCS8 private key (PEM). Literal \\n escapes are expanded. Pair with APPLE_CLIENT_ID, TEAM_ID, and KEY_ID.',
    secret: true,
    kind: 'password',
    warning: 'Never expose this to the browser. Restart after changing.',
    group: 'auth',
  },
  {
    key: 'BETTER_AUTH_URL',
    label: 'BETTER_AUTH_URL',
    description: 'Canonical Better Auth base URL.',
    secret: false,
    kind: 'url',
    group: 'auth',
  },
  {
    key: 'NEXT_PUBLIC_APP_URL',
    label: 'NEXT_PUBLIC_APP_URL',
    description: 'Public site origin (also used when Better Auth URL is unset).',
    secret: false,
    kind: 'url',
    group: 'auth',
  },
  {
    key: 'STARFORGE_SECURE_COOKIES',
    label: 'STARFORGE_SECURE_COOKIES',
    description:
      'Force Secure session cookies (+ Better Auth __Secure- prefix, HSTS). Unset = derive from https:// app URL, else NODE_ENV=production. Use 0 for local http:// next start.',
    secret: false,
    kind: 'enum',
    options: [
      { value: '', label: '(auto — URL / NODE_ENV)' },
      { value: '1', label: '1 — force Secure' },
      { value: '0', label: '0 — force insecure (local HTTP)' },
    ],
    group: 'auth',
  },
  {
    key: 'STARFORGE_ADMIN_EMAILS',
    label: 'STARFORGE_ADMIN_EMAILS',
    description: 'Emails promoted to app admin (+ cms_access) on signup / seed / next request.',
    secret: false,
    kind: 'text',
    group: 'admins',
  },
  {
    key: 'STARFORGE_DEVELOPER_ADMIN_EMAILS',
    label: 'STARFORGE_DEVELOPER_ADMIN_EMAILS',
    description:
      'Developer emails. The first address is the owner. Change the owner only in this file. Empty = nobody in production; all app admins are developers locally, and still no owner.',
    secret: false,
    kind: 'text',
    group: 'admins',
  },
  {
    key: 'SF_MODULES',
    label: 'SF_MODULES',
    description: 'Comma-separated catalog ids; when set, replaces starforge.modules.json.',
    secret: false,
    kind: 'text',
    group: 'modules',
  },
  {
    key: 'STARFORGE_CONTENT_CACHE',
    label: 'STARFORGE_CONTENT_CACHE',
    description: 'Published content cache backend. Unset = Next tags; redis needs REDIS_URL.',
    secret: false,
    kind: 'enum',
    options: [
      { value: '', label: '(default — Next tags)' },
      { value: 'redis', label: 'redis' },
    ],
    group: 'infra',
  },
  {
    key: 'REDIS_URL',
    label: 'REDIS_URL',
    description:
      'Redis connection URL for content cache, Form rate-limit, and Better Auth secondaryStorage / rateLimit (queues later). Secret if passworded.',
    secret: true,
    kind: 'password',
    group: 'infra',
  },
  {
    key: 'STARFORGE_REDIS_PREFIX',
    label: 'STARFORGE_REDIS_PREFIX',
    description:
      'Key prefix for Redis ports (cache / rate-limit / Better Auth :ba:). Default sf:${NODE_ENV}. Lets staging + prod share one Redis.',
    secret: false,
    kind: 'text',
    group: 'infra',
  },
  {
    key: 'STARFORGE_TRUSTED_ORIGINS',
    label: 'STARFORGE_TRUSTED_ORIGINS',
    description:
      'Comma-separated extra trusted origins for Better Auth trustedOrigins + Payload csrf. App URL origins (+ localhost/127.0.0.1 twin) are always included. Optional.',
    secret: false,
    kind: 'text',
    group: 'auth',
  },
  {
    key: 'STARFORGE_TRUSTED_PROXY_HOPS',
    label: 'STARFORGE_TRUSTED_PROXY_HOPS',
    description:
      'Trusted reverse-proxy hop count for clientIp(). When ≥1, prefer nginx x-real-ip, else the X-Forwarded-For entry at length−hops. Unset/0 = ignore proxy headers (do not trust the first XFF hop).',
    secret: false,
    kind: 'text',
    group: 'auth',
  },
  {
    key: 'STARFORGE_MEDIA_STORAGE',
    label: 'STARFORGE_MEDIA_STORAGE',
    description:
      'Media object storage. Unset/local = Payload /media disk; s3 = Spaces/S3 (requires S3_*). Incomplete s3 throws — no silent local fallback. Core admin → Media shows readiness.',
    secret: false,
    kind: 'enum',
    options: [
      { value: '', label: '(default — local disk)' },
      { value: 'local', label: 'local' },
      { value: 's3', label: 's3 (Spaces / S3)' },
    ],
    group: 'infra',
  },
  {
    key: 'S3_ENDPOINT',
    label: 'S3_ENDPOINT',
    description: 'S3 API endpoint, e.g. https://nyc3.digitaloceanspaces.com (no bucket).',
    secret: false,
    kind: 'url',
    group: 'infra',
  },
  {
    key: 'S3_BUCKET',
    label: 'S3_BUCKET',
    description: 'Spaces / S3 bucket name for the Payload media library.',
    secret: false,
    kind: 'text',
    group: 'infra',
  },
  {
    key: 'S3_REGION',
    label: 'S3_REGION',
    description: 'AWS SDK region (DO Spaces: often us-east-1; datacenter is in S3_ENDPOINT).',
    secret: false,
    kind: 'text',
    group: 'infra',
  },
  {
    key: 'S3_ACCESS_KEY_ID',
    label: 'S3_ACCESS_KEY_ID',
    description: 'Spaces / S3 access key — never Chrome DB.',
    secret: true,
    kind: 'password',
    group: 'infra',
  },
  {
    key: 'S3_SECRET_ACCESS_KEY',
    label: 'S3_SECRET_ACCESS_KEY',
    description: 'Spaces / S3 secret key — never Chrome DB.',
    secret: true,
    kind: 'password',
    group: 'infra',
  },
  {
    key: 'S3_PUBLIC_BASE_URL',
    label: 'S3_PUBLIC_BASE_URL',
    description: 'Optional CDN / public base (no trailing slash). Empty → endpoint/bucket URLs.',
    secret: false,
    kind: 'url',
    group: 'infra',
  },
  {
    key: 'S3_FORCE_PATH_STYLE',
    label: 'S3_FORCE_PATH_STYLE',
    description: 'Path-style S3 requests. Leave unset/false for DigitalOcean Spaces.',
    secret: false,
    kind: 'enum',
    options: [
      { value: '', label: '(default — false)' },
      { value: 'false', label: 'false' },
      { value: 'true', label: 'true' },
    ],
    group: 'infra',
  },
  {
    key: 'S3_ACL',
    label: 'S3_ACL',
    description: 'Object ACL on upload. Default public-read (matches Media read access).',
    secret: false,
    kind: 'enum',
    options: [
      { value: '', label: '(default — public-read)' },
      { value: 'public-read', label: 'public-read' },
      { value: 'private', label: 'private' },
    ],
    group: 'infra',
  },
  {
    key: 'FFMPEG_PATH',
    label: 'FFMPEG_PATH',
    description:
      'Optional ffmpeg binary or directory. Unset uses ffmpeg on PATH. Video upload needs ffmpeg and ffprobe. npm install does not download them.',
    secret: false,
    kind: 'text',
    group: 'infra',
  },
  {
    key: 'FFPROBE_PATH',
    label: 'FFPROBE_PATH',
    description:
      'Optional ffprobe binary or directory. Unset uses a sibling of FFMPEG_PATH, or ffprobe on PATH.',
    secret: false,
    kind: 'text',
    group: 'infra',
  },
  {
    key: 'NEXT_PUBLIC_TURNSTILE_SITE_KEY',
    label: 'NEXT_PUBLIC_TURNSTILE_SITE_KEY',
    description: 'Cloudflare Turnstile site key (public).',
    secret: false,
    kind: 'text',
    group: 'captcha',
  },
  {
    key: 'TURNSTILE_SECRET_KEY',
    label: 'TURNSTILE_SECRET_KEY',
    description: 'Turnstile server secret — never Chrome DB.',
    secret: true,
    kind: 'password',
    group: 'captcha',
  },
  {
    key: 'STARFORGE_MAIL_FROM',
    label: 'STARFORGE_MAIL_FROM',
    description: 'Ops From override when Chrome From is empty.',
    secret: false,
    kind: 'text',
    group: 'mail',
  },
  {
    key: 'SMTP_HOST',
    label: 'SMTP_HOST',
    description: 'SMTP host for Mailer provider smtp.',
    secret: false,
    kind: 'text',
    group: 'mail',
  },
  {
    key: 'SMTP_PORT',
    label: 'SMTP_PORT',
    description: 'SMTP port (e.g. 587).',
    secret: false,
    kind: 'text',
    group: 'mail',
  },
  {
    key: 'SMTP_USER',
    label: 'SMTP_USER',
    description: 'SMTP username.',
    secret: false,
    kind: 'text',
    group: 'mail',
  },
  {
    key: 'SMTP_PASS',
    label: 'SMTP_PASS',
    description: 'SMTP password.',
    secret: true,
    kind: 'password',
    group: 'mail',
  },
  {
    key: 'SMTP_SECURE',
    label: 'SMTP_SECURE',
    description: 'Use TLS (true/false).',
    secret: false,
    kind: 'enum',
    options: [
      { value: '', label: '(unset)' },
      { value: 'false', label: 'false' },
      { value: 'true', label: 'true' },
    ],
    group: 'mail',
  },
  {
    key: 'RESEND_API_KEY',
    label: 'RESEND_API_KEY',
    description: 'Resend API key for Mailer provider resend.',
    secret: true,
    kind: 'password',
    group: 'mail',
  },
  {
    key: 'STARFORGE_LLM_PROVIDER',
    label: 'STARFORGE_LLM_PROVIDER',
    description:
      'LlmProvider adapter. Unset = console outside production. Production stays off until a real adapter key is set. Events never hard-codes a vendor.',
    secret: false,
    kind: 'enum',
    options: [
      { value: '', label: '(unset — console in dev)' },
      { value: 'console', label: 'console' },
    ],
    group: 'llm',
  },
  {
    key: 'SOUNDSTRIPE_API_KEY',
    label: 'SOUNDSTRIPE_API_KEY',
    description:
      'Soundstripe MusicCatalogPort adapter. Unset leaves that catalog off. Packs never hard-code the vendor.',
    secret: true,
    kind: 'password',
    group: 'music',
  },
  {
    key: 'EPIDEMIC_SOUND_API_KEY',
    label: 'EPIDEMIC_SOUND_API_KEY',
    description:
      'Epidemic Sound MusicCatalogPort adapter. Unset leaves that catalog off. Free keys are prototype-only. Packs never hard-code the vendor.',
    secret: true,
    kind: 'password',
    group: 'music',
  },
  {
    key: 'SF_PAYMENTS_PROVIDER',
    label: 'SF_PAYMENTS_PROVIDER',
    description:
      'Site default gateway. The Environment dropdown is filled from registered adapters (noop, manual, then each gateway). Add one by shipping src/core/payments/<id>.ts and importing it from register-online.ts.',
    secret: false,
    kind: 'enum',
    /**
     * Replaced when the Environment snapshot loads (`paymentsProviderEnvOptions`).
     * Kept here so the field still has choices if that fill-in does not run.
     */
    options: [
      { value: '', label: '(unset — manual)' },
      { value: 'noop', label: 'Noop (dev)' },
      { value: 'manual', label: 'Manual / offline only' },
    ],
    group: 'payments',
  },
  {
    key: 'BARION_POS_KEY',
    label: 'BARION_POS_KEY',
    description: 'Barion POS key (never commit).',
    secret: true,
    kind: 'password',
    group: 'payments',
  },
  {
    key: 'BARION_API_BASE',
    label: 'BARION_API_BASE',
    description: 'Barion API base (default test API).',
    secret: false,
    kind: 'url',
    group: 'payments',
  },
  {
    key: 'BARION_PAYEE_EMAIL',
    label: 'BARION_PAYEE_EMAIL',
    description: 'Barion payee email on transactions.',
    secret: false,
    kind: 'text',
    group: 'payments',
  },
  {
    key: 'STRIPE_SECRET_KEY',
    label: 'STRIPE_SECRET_KEY',
    description: 'Stripe secret key.',
    secret: true,
    kind: 'password',
    group: 'payments',
  },
  {
    key: 'STRIPE_WEBHOOK_SECRET',
    label: 'STRIPE_WEBHOOK_SECRET',
    description: 'Stripe webhook signing secret.',
    secret: true,
    kind: 'password',
    group: 'payments',
  },
  {
    key: 'PAYPAL_CLIENT_ID',
    label: 'PAYPAL_CLIENT_ID',
    description: 'PayPal REST client id.',
    secret: false,
    kind: 'text',
    group: 'payments',
  },
  {
    key: 'PAYPAL_CLIENT_SECRET',
    label: 'PAYPAL_CLIENT_SECRET',
    description: 'PayPal REST client secret.',
    secret: true,
    kind: 'password',
    group: 'payments',
  },
  {
    key: 'PAYPAL_API_BASE',
    label: 'PAYPAL_API_BASE',
    description: 'PayPal API base (sandbox default).',
    secret: false,
    kind: 'url',
    group: 'payments',
  },
  {
    key: 'PAYPAL_WEBHOOK_ID',
    label: 'PAYPAL_WEBHOOK_ID',
    description: 'PayPal webhook id for verify-webhook-signature (required for IPN).',
    secret: false,
    kind: 'text',
    group: 'payments',
  },
  {
    key: 'SF_SIGNATURES_PROVIDER',
    label: 'SF_SIGNATURES_PROVIDER',
    description:
      'Site signature provider for product:documents. Add one by shipping src/core/signatures/<id>.ts and importing it from register-online.ts. DocuSign is the slice-5 eSign adapter. DocuSign EU QES and NetLock are QES adapters.',
    secret: false,
    kind: 'enum',
    options: [
      { value: '', label: '(unset — noop)' },
      { value: 'noop', label: 'Noop (dev)' },
      { value: 'docusign', label: 'DocuSign' },
      { value: 'docusign-eu-qes', label: 'DocuSign EU QES' },
      { value: 'netlock', label: 'NetLock' },
    ],
    group: 'signatures',
  },
  {
    key: 'DOCUSIGN_INTEGRATION_KEY',
    label: 'DOCUSIGN_INTEGRATION_KEY',
    description: 'DocuSign integration key (never commit).',
    secret: true,
    kind: 'password',
    group: 'signatures',
  },
  {
    key: 'DOCUSIGN_USER_ID',
    label: 'DOCUSIGN_USER_ID',
    description: 'DocuSign API user GUID (JWT subject).',
    secret: false,
    kind: 'text',
    group: 'signatures',
  },
  {
    key: 'DOCUSIGN_ACCOUNT_ID',
    label: 'DOCUSIGN_ACCOUNT_ID',
    description: 'DocuSign account id for envelope API calls.',
    secret: false,
    kind: 'text',
    group: 'signatures',
  },
  {
    key: 'DOCUSIGN_RSA_PRIVATE_KEY',
    label: 'DOCUSIGN_RSA_PRIVATE_KEY',
    description: 'DocuSign JWT RSA private key PEM (use \\n for newlines in .env).',
    secret: true,
    kind: 'password',
    group: 'signatures',
  },
  {
    key: 'DOCUSIGN_AUTH_BASE',
    label: 'DOCUSIGN_AUTH_BASE',
    description: 'DocuSign OAuth base (default https://account-d.docusign.com).',
    secret: false,
    kind: 'url',
    group: 'signatures',
  },
  {
    key: 'DOCUSIGN_BASE_PATH',
    label: 'DOCUSIGN_BASE_PATH',
    description: 'DocuSign eSign REST base (default https://demo.docusign.net/restapi).',
    secret: false,
    kind: 'url',
    group: 'signatures',
  },
  {
    key: 'DOCUSIGN_CONNECT_HMAC_KEY',
    label: 'DOCUSIGN_CONNECT_HMAC_KEY',
    description:
      'DocuSign Connect HMAC secret for product:documents webhook verification.',
    secret: true,
    kind: 'password',
    group: 'signatures',
  },
  {
    key: 'NETLOCK_API_KEY',
    label: 'NETLOCK_API_KEY',
    description: 'NetLock API key (never commit). Sent as X-API-Key.',
    secret: true,
    kind: 'password',
    group: 'signatures',
  },
  {
    key: 'NETLOCK_HMAC_KEY',
    label: 'NETLOCK_HMAC_KEY',
    description: 'NetLock HMAC signing key for API requests (never commit).',
    secret: true,
    kind: 'password',
    group: 'signatures',
  },
  {
    key: 'NETLOCK_API_BASE',
    label: 'NETLOCK_API_BASE',
    description: 'NetLock API base (default https://api.netlock.com).',
    secret: false,
    kind: 'url',
    group: 'signatures',
  },
  {
    key: 'SF_FISCAL_PROVIDER',
    label: 'SF_FISCAL_PROVIDER',
    description: 'Fiscal adapter: noop | nav_online_szamla.',
    secret: false,
    kind: 'enum',
    options: [
      { value: '', label: '(unset — noop)' },
      { value: 'noop', label: 'noop' },
      { value: 'nav_online_szamla', label: 'nav_online_szamla' },
    ],
    group: 'payments',
  },
  {
    key: 'NAV_TECHNICAL_USER',
    label: 'NAV_TECHNICAL_USER',
    description: 'NAV Online Számla technical user login.',
    secret: true,
    kind: 'password',
    group: 'payments',
  },
  {
    key: 'NAV_SIGN_KEY',
    label: 'NAV_SIGN_KEY',
    description: 'NAV signing key.',
    secret: true,
    kind: 'password',
    group: 'payments',
  },
  {
    key: 'NAV_EXCHANGE_KEY',
    label: 'NAV_EXCHANGE_KEY',
    description: 'NAV exchange key.',
    secret: true,
    kind: 'password',
    group: 'payments',
  },
  {
    key: 'NAV_TAX_NUMBER',
    label: 'NAV_TAX_NUMBER',
    description: 'Seller tax number for NAV.',
    secret: false,
    kind: 'text',
    group: 'payments',
  },
  {
    key: 'NAV_API_BASE',
    label: 'NAV_API_BASE',
    description: 'NAV API base (test default).',
    secret: false,
    kind: 'url',
    group: 'payments',
  },
  {
    key: 'STARFORGE_ENV_EDITOR',
    label: 'STARFORGE_ENV_EDITOR',
    description:
      'off/readonly = force read-only; unset or write = allow saves after the developer-admin unlock.',
    secret: false,
    kind: 'enum',
    options: [
      { value: '', label: '(unset — writable after unlock)' },
      { value: 'write', label: 'write' },
      { value: 'off', label: 'off' },
      { value: 'readonly', label: 'readonly' },
    ],
    group: 'editor',
  },
]

export const ENV_EDITOR_KEY_SET = new Set(ENV_EDITOR_FIELDS.map((f) => f.key))

export function getEnvEditorField(key: string): EnvEditorField | undefined {
  return ENV_EDITOR_FIELDS.find((f) => f.key === key)
}
