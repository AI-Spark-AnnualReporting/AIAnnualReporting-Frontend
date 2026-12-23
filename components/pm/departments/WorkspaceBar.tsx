import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

/** The part that stays at the top while the page scrolls. It reaches over the
 *  PM page's own padding (AppShell), so nothing shows beside or above it. */
export function WorkspaceTop({ children }: { children: ReactNode }) {
  return (
    <div className="sticky top-0 z-30 -mx-8 -mt-8 mb-2 bg-[#f2f3fa] px-8 pb-3 pt-6">{children}</div>
  )
}

/** The bar that stays at the bottom: what is left to do, and the next buttons. */
export function WorkspaceBar({ message, children }: { message: ReactNode; children?: ReactNode }) {
  return (
    <div className="sticky bottom-4 z-20 mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 shadow-lg">
      <p className="min-w-0 flex-1 basis-60 text-sm font-semibold text-slate-700">{message}</p>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  )
}

interface WorkspaceButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  tone?: "primary" | "plain"
}

/** The two button styles of the Departments pages. */
export function WorkspaceButton({ tone = "plain", className, ...props }: WorkspaceButtonProps) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-40",
        tone === "primary"
          ? "bg-[#4040c8] text-white hover:bg-[#3535b5]"
          : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
        className,
      )}
      {...props}
    />
  )
}
