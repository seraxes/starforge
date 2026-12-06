/**
 * Host public door — server-only gate.
 * Implementation lives in `@starforge/module-lexical-editor`.
 */
import 'server-only'

export {
  isLexicalEditorEnabled,
  LEXICAL_EDITOR_MODULE_ID,
} from '@starforge/module-lexical-editor/enabled'
