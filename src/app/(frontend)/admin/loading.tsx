/**
 * Admin-segment loading shell — paired with global-error for admin routes.
 */
export default function AdminLoading() {
  return (
    <main className="admin-section admin-layouts-full" aria-busy="true" aria-live="polite">
      <h2>Loading…</h2>
      <p className="lede admin-lede">Please wait.</p>
    </main>
  )
}