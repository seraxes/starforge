/**
 * Host public door — server-only gate.
 * Implementation lives in `@seraxes/module-lexical-editor`.
 */
import 'server-only'

export {
  isLexicalEditorEnabled,
  LEXICAL_EDITOR_MODULE_ID,
} from '@seraxes/module-lexical-editor/enabled'
