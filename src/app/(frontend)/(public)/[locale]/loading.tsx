/**
 * Locale-segment loading shell — matches the public error boundary placement.
 */
export default function PublicLocaleLoading() {
  return (
    <article className="cms-page" aria-busy="true" aria-live="polite">
      <header className="cms-page-header">
        <h1>Loading…</h1>
      </header>
      <p className="lede">Please wait.</p>
    </article>
  )
}