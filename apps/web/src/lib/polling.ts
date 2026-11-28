export const POLL_MS = 2000;

/** A version in one of these states is still being worked on by the worker. */
export function isInFlight(status: string | undefined): boolean {
  return status === 'queued' || status === 'extracting';
}

/** List page: poll only while any listed document is queued or extracting. */
export function listPollInterval(items: readonly { status: string }[] | undefined): number | false {
  return items?.some((d) => isInFlight(d.status)) ? POLL_MS : false;
}

/** Detail page: poll only while the shown version is queued or extracting. */
export function detailPollInterval(detail: { version: { status: string } } | undefined): number | false {
  return isInFlight(detail?.version.status) ? POLL_MS : false;
}
