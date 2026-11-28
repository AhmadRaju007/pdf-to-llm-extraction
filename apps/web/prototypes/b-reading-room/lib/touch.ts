/*
 * Below lg every control is at least 44 px tall; from lg up it falls back to the compact size of the
 * shared components. Written out in full so Tailwind sees every class name.
 */
export const TOUCH_BUTTON = 'h-11 lg:h-8';
export const TOUCH_INPUT = 'h-11 lg:h-8';
export const TOUCH_SELECT = 'data-[size=default]:h-11 lg:data-[size=default]:h-8';
export const TOUCH_ICON_BUTTON = 'size-11 lg:size-8';
/** Inline text buttons (links inside a sentence) get a tall hit area below lg. */
export const TOUCH_TEXT_BUTTON = 'min-h-11 lg:min-h-0';
