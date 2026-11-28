import { SCENE_EVENT } from '../shared/frame';

const POLL_MS = 50;
const GIVE_UP_MS = 6000;

function isVisible(element: Element): boolean {
  return element.getClientRects().length > 0;
}

function findButtonByText(root: ParentNode, text: string): HTMLButtonElement | null {
  const buttons = Array.from(root.querySelectorAll('button'));
  return buttons.find((button) => button.textContent?.trim() === text && isVisible(button)) ?? null;
}

/** Calls find() every few milliseconds until it returns an element, or gives up. */
function waitFor<T>(find: () => T | null): Promise<T | null> {
  return new Promise((resolve) => {
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      const found = find();
      if (found) {
        window.clearInterval(timer);
        resolve(found);
        return;
      }
      if (Date.now() - startedAt > GIVE_UP_MS) {
        window.clearInterval(timer);
        resolve(null);
      }
    }, POLL_MS);
  });
}

function closeOpenDialog(): void {
  const dialog = document.querySelector('[role="dialog"]');
  if (!dialog) return;
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
}

async function openReviewDialogForTotalAmount(): Promise<HTMLElement | null> {
  closeOpenDialog();
  const reviewButton = await waitFor(() => {
    if (document.querySelector('[role="dialog"]')) return null;
    return document.querySelector<HTMLButtonElement>('[aria-label="Review Total amount"]:not([disabled])');
  });
  if (!reviewButton) return null;
  reviewButton.click();
  return waitFor(() => document.querySelector<HTMLElement>('[role="dialog"]'));
}

async function runReviewDialogScene(): Promise<void> {
  await openReviewDialogForTotalAmount();
}

async function runApproveToastScene(): Promise<void> {
  const dialog = await openReviewDialogForTotalAmount();
  if (!dialog) return;
  const approveButton = await waitFor(() => findButtonByText(dialog, 'Approve'));
  approveButton?.click();
}

/** Implements the outer page's scenes by clicking the real buttons of the app. */
export function listenForScenes(): void {
  window.addEventListener(SCENE_EVENT, (event) => {
    const sceneName = (event as CustomEvent<string>).detail;
    if (sceneName === 'review-dialog') void runReviewDialogScene();
    if (sceneName === 'approve-toast') void runApproveToastScene();
  });
}
