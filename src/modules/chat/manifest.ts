import { defineStarforgeModule } from '@/core/modules/define-module'

/**
 * product:chat — ASN 1.0 slices 1–8. Video and calls stay out.
 */
export default defineStarforgeModule({
  id: 'product:chat',
  kind: 'product',
  layer: 'advanced',
  label: 'Chat',
  description: 'Direct messages and groups. Staff do not browse inboxes. Calls stay out.',
  version: '0.1.0',
  defaultEnabled: false,
  i18n: {
    namespaces: ['product:chat'],
  },
  requires: ['product:profiles'],
  optionalRequires: ['product:media', 'product:rich-editor', 'product:social'],
  styles: ['@/modules/chat/chat.css'],
  doors: [
    { id: 'chat-api', importPath: '@/modules/chat/api' },
    { id: 'chat-api-server', importPath: '@/modules/chat/api.server' },
  ],
  db: { schema: 'src/modules/chat/schema.ts' },
  publicRoutes: [
    {
      path: 'messages',
      pageImportPath: '@/modules/chat/public/MessagesPage',
      pageExportName: 'default',
      reexport: ['generateMetadata'],
    },
    {
      path: 'messages/[conversationId]',
      pageImportPath: '@/modules/chat/public/MessagesThreadPage',
      pageExportName: 'default',
      reexport: ['generateMetadata'],
    },
  ],
})
