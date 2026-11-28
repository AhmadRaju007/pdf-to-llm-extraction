import type { DocumentDetail, ValueView } from '@lomi/core';
import type { ValueReview } from '../hooks/use-value-review';
import type { ReviewMode } from './ValueDetails';

/** Everything a detail layout (desktop, tablet, phone) needs to draw one document version. */
export interface DetailViewProps {
  data: DocumentDetail;
  /** Values in display order, needs-review first. */
  values: readonly ValueView[];
  review: ValueReview;
  reviewMode: ReviewMode;
  retrying: boolean;
  onSelectVersion: (version: string) => void;
  onShowCurrent: () => void;
  onRetry: () => void;
}
