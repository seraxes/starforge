import { defineStarforgeModule } from '@/core/modules/define-module'

/**
 * product:chat — advanced module. Slices 1–8. Video and calls stay out.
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
  boot: {
    importPath: '@/modules/chat/boot',
    exportName: 'bootChat',
  },
  styles: ['@/modules/chat/chat.css'],
  navViews: [{ key: 'admin', label: 'Chat', href: '/admin/chat' }],
  admin: {
    navGroup: {
      id: 'chat',
      label: 'Chat',
      href: '/admin/chat',
      expandable: false,
      order: 47,
    },
    nav: [
      {
        group: 'chat',
        label: 'Chat',
        href: '/admin/chat',
        order: 10,
        area: 'chat',
        exact: true,
      },
    ],
    areas: [{ key: 'chat', label: 'Chat' }],
    routes: [
      {
        path: 'chat',
        pageImportPath: '@/modules/chat/admin/ChatReportsPage',
        pageExportName: 'default',
      },
    ],
  },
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
