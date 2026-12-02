import { z } from "zod";

/**
 * Text rules shared by forms and APIs (client-safe).
 * React already shows text as text (a name like `<img onerror=...>` never runs), but such values
 * must not be saved: they end up in exports, e-mails, PDFs and other systems that may not escape them.
 */

// A person's name: letters in any language (Gurmukhi, Devanagari...), spaces and . ' -
const PERSON_NAME = /^[\p{L}\p{M}][\p{L}\p{M} .'-]*$/u;
const MARKUP = /[<>]/;

export const PERSON_NAME_MESSAGE = "Use letters only (spaces, dot, apostrophe and hyphen are allowed).";
export const NO_MARKUP_MESSAGE = "The characters < and > are not allowed.";

export function isPersonName(value: string) {
  return PERSON_NAME.test(value);
}

export function hasMarkup(value: string) {
  return MARKUP.test(value);
}

/** Required person name. */
export function personName(max: number, requiredMessage = "Name is required") {
  return z.string().trim().min(1, requiredMessage).max(max).refine(isPersonName, PERSON_NAME_MESSAGE);
}

/** Optional person name ("" allowed). */
export function optionalPersonName(max: number) {
  return z.string().trim().max(max).refine((value) => value === "" || isPersonName(value), PERSON_NAME_MESSAGE).optional();
}

/** Optional free text without < or > (addresses, cities...). */
export function optionalPlainText(max: number) {
  return z.string().trim().max(max).refine((value) => !hasMarkup(value), NO_MARKUP_MESSAGE).optional();
}

/** For names that arrive from outside (WhatsApp / Facebook profiles): drop < and > instead of rejecting the lead. */
export function stripMarkup(value: string) {
  return value.replace(/[<>]/g, "");
}
