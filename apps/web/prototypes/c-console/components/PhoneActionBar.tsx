import { Button } from '@/components/ui/button';

interface Props {
  disabled: boolean;
  onApprove: () => void;
  onCorrect: () => void;
  onNext: () => void;
}

/** Phone: the thumb bar for the selected value. Approve and Correct are 48 px tall halves. */
export function PhoneActionBar({ disabled, onApprove, onCorrect, onNext }: Props) {
  return (
    <div className="grid shrink-0 grid-cols-2 gap-2 border-t border-sidebar-border bg-sidebar px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <Button className="h-12 text-base" disabled={disabled} onClick={onApprove}>
        Approve
      </Button>
      <Button variant="outline" className="h-12 text-base" disabled={disabled} onClick={onCorrect}>
        Correct
      </Button>
      <Button variant="ghost" className="col-span-2 h-11" onClick={onNext}>
        Next
      </Button>
    </div>
  );
}
