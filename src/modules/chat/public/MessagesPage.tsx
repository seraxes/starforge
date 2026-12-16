import { getSiteSettings, isCatalogModuleEnabled, MODULE_IDS } from '@/core/settings'

/** Member inbox. The pack stays quiet until the ASN install turns Chat on. */
export default async function MessagesPage() {
  const settings = await getSiteSettings()
  const on = isCatalogModuleEnabled(settings, MODULE_IDS.chat)
  if (!on) return null
  return (
    <section className="sf-chat-inbox">
      <h1>Messages</h1>
      <p>Your conversations appear here.</p>
    </section>
  )
}
