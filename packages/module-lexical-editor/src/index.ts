/**
 * @starforge/module-lexical-editor — optional Payload Lexical stack.
 * TipTap (`product:rich-editor`) stays the default body editor.
 * Does not delete stored Lexical JSON when this pack is off.
 */
export { pagesLexicalEditor } from './pagesLexical'
export { isLexicalEditorEnabled, LEXICAL_EDITOR_MODULE_ID } from './enabled'
export { default as LexicalEditorSettingsPage, metadata } from './admin/LexicalEditorSettingsPage'
