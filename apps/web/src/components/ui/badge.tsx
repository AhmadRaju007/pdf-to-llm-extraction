import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { Slot } from "radix-ui"

const STATUS_NAMES = [
  "queued",
  "extracting",
  "extracted",
  "failed",
  "superseded",
  "pending",
  "approved",
  "corrected",
  "carried-over",
  "gap",
] as const

export type StatusVariant = (typeof STATUS_NAMES)[number]

// Written out in full so Tailwind can see every class name.
const STATUS_CLASSES: Record<StatusVariant, string> = {
  queued: "bg-status-queued text-status-queued-foreground border-status-queued-border",
  extracting: "bg-status-extracting text-status-extracting-foreground border-status-extracting-border",
  extracted: "bg-status-extracted text-status-extracted-foreground border-status-extracted-border",
  failed: "bg-status-failed text-status-failed-foreground border-status-failed-border",
  superseded: "bg-status-superseded text-status-superseded-foreground border-status-superseded-border",
  pending: "bg-status-pending text-status-pending-foreground border-status-pending-border",
  approved: "bg-status-approved text-status-approved-foreground border-status-approved-border",
  corrected: "bg-status-corrected text-status-corrected-foreground border-status-corrected-border",
  "carried-over":
    "bg-status-carried-over text-status-carried-over-foreground border-status-carried-over-border",
  gap: "bg-status-gap text-status-gap-foreground border-status-gap-border",
}

const badgeVariants = cva(
  "group/badge inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-4xl border border-transparent px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-all focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3!",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground [a]:hover:bg-primary/80",
        secondary:
          "bg-secondary text-secondary-foreground [a]:hover:bg-secondary/80",
        destructive:
          "bg-destructive/10 text-destructive focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:focus-visible:ring-destructive/40 [a]:hover:bg-destructive/20",
        warning: STATUS_CLASSES.pending,
        ...STATUS_CLASSES,
        outline:
          "border-border text-foreground [a]:hover:bg-muted [a]:hover:text-muted-foreground",
        ghost:
          "hover:bg-muted hover:text-muted-foreground dark:hover:bg-muted/50",
        link: "text-primary underline-offset-4 hover:underline",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span"

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
