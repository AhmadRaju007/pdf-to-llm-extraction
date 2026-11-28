export const POLL_MS = 2000;
export const POLL_ERROR_MAX_MS = 30000;

/** The part of TanStack's query state polling reads. fetchFailureCount is not used: it resets on every fetch. */
interface PollState<Data> {
  data: Data | undefined;
  status: 'pending' | 'error' | 'success';
  errorUpdateCount: number;
  errorUpdatedAt: number;
  dataUpdateCount: number;
  dataUpdatedAt: number;
}

/** A version in one of these states is still being worked on by the worker. */
export function isInFlight(status: string | undefined): boolean {
  return status === 'queued' || status === 'extracting';
}

function clampInterval(intervalMs: number): number {
  return Math.min(Math.max(intervalMs, POLL_MS), POLL_ERROR_MAX_MS);
}

/** Never loaded: double per failed poll. Loaded before: wait about as long as the outage has lasted. */
function errorBackoff(state: PollState<unknown>): number {
  if (state.dataUpdateCount === 0) {
    const consecutiveErrors = Math.max(state.errorUpdateCount, 1);
    return clampInterval(POLL_MS * 2 ** (consecutiveErrors - 1));
  }
  const outageMs = state.errorUpdatedAt - state.dataUpdatedAt;
  return clampInterval(outageMs);
}

/** List page: poll while any listed document is queued or extracting, and back off while fetches fail. */
export function listPollInterval(state: PollState<readonly { status: string }[]>): number | false {
  if (state.status === 'error') return errorBackoff(state);
  return state.data?.some((item) => isInFlight(item.status)) ? POLL_MS : false;
}

/** Detail page: poll while the shown version is queued or extracting, and back off while fetches fail. */
export function detailPollInterval(state: PollState<{ version: { status: string } }>): number | false {
  if (state.status === 'error') return errorBackoff(state);
  return isInFlight(state.data?.version.status) ? POLL_MS : false;
}
