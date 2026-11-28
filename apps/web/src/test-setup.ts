// oxlint-disable-next-line import/no-unassigned-import
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
import { installMatchMedia, resetViewport } from '@/test/viewport';

installMatchMedia();

afterEach(() => {
  cleanup();
  resetViewport();
});

// jsdom lacks layout APIs that Radix Select and the highlight panel call.
Element.prototype.scrollIntoView ??= () => undefined;
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.releasePointerCapture ??= () => undefined;

// jsdom has no ResizeObserver, which the resizable panels and Radix tooltips need.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
