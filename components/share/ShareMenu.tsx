"use client"

import { useState } from "react"
import { createPortal } from "react-dom"
import { usePathname } from "next/navigation"
import { ChevronDown, Mail, Share2, Users } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { ReviewThreadModal } from "@/components/communication/review/ReviewThreadModal"
import { getActingCompany } from "@/lib/actingCompany"
import { cn } from "@/lib/utils"
import { ShareInternalDialog } from "./ShareInternalDialog"

/**
 * The Share button (Spark only): "Share with Client" opens the page's own
 * client window, unchanged; "Share with Internal Members" starts a private
 * thread about this page.
 *
 * Callers render it for Spark only. The server refuses everyone else too.
 */
export function ShareMenu({
  title,
  onShareWithClient,
  clientBlockedReason,
  alreadyWithClient = false,
  linkQuery = "",
  className,
}: {
  /** What is being shared, e.g. "Strategic Brief". It names the thread. */
  title: string
  onShareWithClient: () => void
  /** When set, only the client option is off, with this as the reason. */
  clientBlockedReason?: string | null
  /** The client already has it, so the button steps back to a plain look. */
  alreadyWithClient?: boolean
  /** Added to the page link, e.g. "?batch=2". */
  linkQuery?: string
  className?: string
}) {
  const pathname = usePathname()
  const [internalOpen, setInternalOpen] = useState(false)
  const [threadId, setThreadId] = useState<string | null>(null)

  const clientHint = alreadyWithClient ? "Already sent. See where it is." : "Email a private link for review"

  return (
    <>
      {/* Not modal: a modal menu can leave the page unclickable when picking an
          option opens a window. */}
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant={alreadyWithClient ? "outline" : "default"}
            className={cn(
              "shrink-0",
              !alreadyWithClient && "bg-indigo-600 text-white hover:bg-indigo-700",
              className,
            )}
          >
            <Share2 className="h-4 w-4" />
            Share
            <ChevronDown className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-72">
          <DropdownMenuItem
            className="cursor-pointer items-start gap-3 py-2"
            disabled={!!clientBlockedReason}
            onSelect={onShareWithClient}
          >
            <Mail className="mt-0.5 text-indigo-600" />
            <OptionText title="Share with Client" hint={clientBlockedReason ?? clientHint} />
          </DropdownMenuItem>
          <DropdownMenuItem
            className="cursor-pointer items-start gap-3 py-2"
            onSelect={() => setInternalOpen(true)}
          >
            <Users className="mt-0.5 text-indigo-600" />
            <OptionText title="Share with Internal Members" hint="Start a private thread to discuss it" />
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {internalOpen && (
        <ShareInternalDialog
          title={title}
          linkPath={`${pathname}${linkQuery}`}
          onClose={() => setInternalOpen(false)}
          onStarted={(newThreadId) => {
            setInternalOpen(false)
            setThreadId(newThreadId)
          }}
        />
      )}

      {/* On the body, so no header it sits in can clip it. */}
      {threadId && createPortal(
        <ReviewThreadModal
          threadId={threadId}
          companyId={getActingCompany()}
          onClose={() => setThreadId(null)}
        />,
        document.body,
      )}
    </>
  )
}

/** One option in the menu: its name and a line saying what it does. */
function OptionText({ title, hint }: { title: string; hint: string }) {
  return (
    <span className="min-w-0">
      <span className="block font-medium">{title}</span>
      <span className="block text-xs text-muted-foreground">{hint}</span>
    </span>
  )
}
