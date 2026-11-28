import { ResponsiveDialog } from '@/components/ResponsiveDialog';
import { UploadVersionForm } from '@/components/UploadVersionForm';

interface Props {
  documentId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUploaded: () => void;
}

export function UploadVersionDialog({ documentId, open, onOpenChange, onUploaded }: Props) {
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Upload new version"
      description="Choose the PDF for the next version. It is extracted again and your earlier reviews carry over where the value is unchanged."
    >
      <UploadVersionForm documentId={documentId} onUploaded={onUploaded} />
    </ResponsiveDialog>
  );
}
