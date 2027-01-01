/**
 * Marathi for the messages server actions return ({ ok, message } / { ok, error }). The actions
 * keep returning English; the screen that shows the message translates it (messageTranslator).
 */
import type { T } from "./i18n";

export const MR_MESSAGES: Record<string, string> = {};

/** Messages with a number, name or label in them: the whole message must match. */
export const MR_MESSAGE_PATTERNS: [RegExp, (m: RegExpExecArray, t: T) => string][] = [];
