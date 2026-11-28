import { ResponsiveDialog } from './ResponsiveDialog';
import { UploadDocumentForm } from './UploadDocumentForm';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function UploadDocumentDialog({ open, onOpenChange }: Props) {
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Upload document"
      description="Choose a PDF and its type. Extraction starts right away."
    >
      <UploadDocumentForm onUploaded={() => onOpenChange(false)} />
    </ResponsiveDialog>
  );
}
