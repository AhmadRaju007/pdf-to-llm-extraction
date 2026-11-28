import { CircleAlert } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { TOUCH_BUTTON } from '@/lib/touch';

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Alert variant="destructive">
      <CircleAlert aria-hidden="true" />
      {/* text-pretty: the default text-balance wraps a one-sentence message at half width on phones. */}
      <AlertDescription className="grid gap-3 text-pretty">
        <p>{message}</p>
        <div>
          <Button variant="outline" className={TOUCH_BUTTON} onClick={onRetry}>
            Try again
          </Button>
        </div>
      </AlertDescription>
    </Alert>
  );
}
