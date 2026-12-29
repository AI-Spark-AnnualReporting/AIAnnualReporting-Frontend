"use client"

import { EventTime } from "@/components/ui/event-time"
import { useEffect, useRef, useState, type CSSProperties } from "react"
import { Paperclip, X } from "lucide-react"
import { toast } from "sonner"
import { useAuth } from "@/contexts/AuthContext"
import { useThreadScroll, useThreadUpdates } from "@/hooks/useThreadUpdates"
import {
  communicationsApi,
  type CommunicationMember,
  type ThreadDetail,
  type ThreadMemberSummary,
  type ThreadDetailResponse,
  type ThreadAttachment,
  type ThreadMessage,
  type MessageMention,
  type MessageQuestion,
} from "@/lib/api/communications"
import { dirOf } from "@/lib/lang"
import { THREAD_FILE_TYPES, threadFileDownloadLink, threadFileProblem } from "@/lib/threadFiles"
import { mergeMessages } from "@/lib/threadMessages"
import { sharedFrom } from "@/lib/threadNames"
import { AttachedReportCard } from "./AttachedReportCard"
import { AttachmentCard } from "./AttachmentCard"
import { SharedPageButton } from "./SharedPageButton"
import { generationHref, hasSomethingToReview, opensModulePage } from "@/lib/reportRoutes"

// This app deep-links a thread as …/communication?thread={id} — the URL a
// notification points at, and the one a cross-app link should come back to.
function threadPageUrl(threadId: string): string | null {
  if (typeof window === "undefined") return null
  const url = new URL(window.location.href)
  url.searchParams.set("thread", threadId)
  return url.toString()
}
import {
  BADGE_GRAY,
  BTN_PRIMARY,
  BTN_SECONDARY,
  MODAL,
  OVERLAY,
  SECTION_LABEL,
  MentionComposer,
  MemberPicker,
  Spinner,
  initials,
  roleLabel,
  statusOf,
  detailMessage,
} from "./shared"

/**
 * Review thread — opens from the hub panel's Discuss button, a thread row, or a
 * notification deep-link.
 *
 * The attached-report card is load-bearing: without it the assigned reviewer
 * opens the thread and can't tell which report they've been asked to review.
 * Clicking it goes straight to the reviewer screen.
 *
 * `kind` drives the bubble: "system" lines name the actor (`sender`) with a
 * muted avatar, so you can see who added or removed someone; "user" renders as
 * a normal person.
 */

const ICON_SHARE = (
  <svg width="17" height="17" viewBox="0 0 18 18" fill="none">
    <circle cx="13.4" cy="4.2" r="2.1" stroke="currentColor" strokeWidth="1.5" />
    <circle cx="4.6" cy="9" r="2.1" stroke="currentColor" strokeWidth="1.5" />
    <circle cx="13.4" cy="13.8" r="2.1" stroke="currentColor" strokeWidth="1.5" />
    <path d="M6.5 7.9l5-2.6M6.5 10.1l5 2.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
)

const ICON_EXTERNAL = (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
    <path d="M5.6 2.6H2.9a.9.9 0 0 0-.9.9v7.6a.9.9 0 0 0 .9.9h7.6a.9.9 0 0 0 .9-.9V8.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    <path d="M8.2 2.3h3.5v3.5M11.4 2.6L6.6 7.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

const ICON_CHECK_CIRCLE = (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
    <circle cx="10" cy="10" r="8.4" fill="#16A34A" />
    <path d="M6.4 10.2l2.4 2.4 4.8-4.8" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

// The box that asks before adding or removing someone.
const CONFIRM_BOX: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 10,
  flexWrap: "wrap",
  marginTop: 8,
  padding: "9px 11px",
  borderRadius: 8,
  background: "#FFF7ED",
  border: "1px solid #FED7AA",
  fontSize: 12,
  color: "#9A3412",
}

// "Sara", "Sara and Omar", "Sara, Omar and Lina" — for the add-member warning.
function listNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? ""
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`
}

// System bodies are verb-first predicates now — the header supplies the subject.
// Rows written before that change still start with the actor's name and end in
// a full stop; strip both so they don't read "Aizaz · Aizaz removed you.".
function systemBody(body: string, actor: string): string {
  const withoutName = body.startsWith(`${actor} `) ? body.slice(actor.length + 1) : body
  return withoutName.replace(/\.$/, "")
}

// The backend writes "@Full Name" into the body and lists who was mentioned.
// Colour those names; the rest of the text renders untouched. Matching on the
// name keeps the stored message readable everywhere else (email, notifications)
// instead of hiding a token syntax only this component can decode.
export function highlightMentions(body: string, mentions: MessageMention[]) {
  // Longest name first so "@Ann Lee" wins over "@Ann".
  const names = mentions
    .map((m) => m.full_name)
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
  if (names.length === 0) return body

  // Capturing group => split keeps the matches, so odd indexes are the mentions.
  const parts = body.split(new RegExp(`(@(?:${names.join("|")}))`, "g"))
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <span key={i} style={{ color: "#4040C8", fontWeight: 700 }}>
        {part}
      </span>
    ) : (
      part
    ),
  )
}

/** People already in the thread, in the shape the @mention picker takes. */
function asMentionable(threadMembers: ThreadMemberSummary[]): CommunicationMember[] {
  return threadMembers.map((m) => ({
    id: m.id,
    user_id: m.user_id,
    full_name: m.full_name,
    role: m.role,
    display_role: roleLabel(m.role),
    initials: initials(m.full_name),
    department: null,
  }))
}

function MessageRow({
  message,
  onDownload,
}: {
  message: ThreadMessage
  onDownload: (attachment: ThreadAttachment) => Promise<void>
}) {
  const { sender, body, created_at, kind, attachment } = message
  const isSystem = kind === "system"

  return (
    <div style={{ display: "flex", gap: 11, padding: "9px 0" }}>
      {isSystem ? (
        <span
          style={{
            width: 30,
            height: 30,
            borderRadius: "50%",
            flexShrink: 0,
            background: "#EFF0F7",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <span style={{ fontSize: 11, fontWeight: 800, color: "#8890AE" }}>{initials(sender.full_name)}</span>
        </span>
      ) : (
        <span
          style={{
            width: 30,
            height: 30,
            borderRadius: "50%",
            flexShrink: 0,
            background: sender.is_you ? "linear-gradient(150deg,#5B5BF0,#4040C8)" : "#EEEEFF",
            color: sender.is_you ? "#fff" : "#4040C8",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 11,
            fontWeight: 800,
          }}
        >
          {initials(sender.full_name)}
        </span>
      )}

      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 5 }}>
          {isSystem ? (
            <span style={{ fontSize: 13, fontWeight: 800, color: "#1A1D2E" }}>
              {sender.full_name}
              {sender.is_you && " (you)"}
            </span>
          ) : (
            <>
              <span style={{ fontSize: 13, fontWeight: 800, color: "#1A1D2E" }}>
                {sender.full_name}
                {sender.is_you && sender.full_name.trim().toLowerCase() !== "you" && " (you)"}
              </span>
              <span style={BADGE_GRAY}>{roleLabel(sender.role)}</span>
            </>
          )}
          <span style={{ fontSize: 11.5, color: "#9BA3C4" }}><EventTime value={created_at} /></span>
        </div>
        {message.question && (
          <div dir="auto" style={{ fontSize: 12, color: "#5A6080", marginBottom: 5 }}>
            {message.question.id.startsWith("section:") ? "On" : "On question"}: <strong>{message.question.text}</strong>
          </div>
        )}
        {attachment ? (
          <AttachmentCard attachment={attachment} onDownload={onDownload} />
        ) : (
        <div
          dir={dirOf(body)}
          style={{
            padding: "10px 13px",
            borderRadius: 10,
            background: isSystem ? "#F4F4FB" : "#F6F7FC",
            fontSize: 13,
            color: "#3A4066",
            lineHeight: 1.55,
            whiteSpace: "pre-wrap",
            wordBreak: "break-word",
          }}
        >
          {isSystem ? systemBody(body, sender.full_name) : highlightMentions(body, message.mentions ?? [])}
        </div>
        )}
      </div>
    </div>
  )
}

export function ReviewThreadModal({
  threadId,
  companyId,
  onClose,
  initialPayload,
  onOpenReview,
}: {
  threadId: string
  // The thread's own company. Spark can open one of a client they don't have
  // open; leave it out for threads of the current company.
  companyId?: string | null
  onClose: () => void
  // Share returns the full thread payload — pass it to paint without a refetch.
  // Its presence also means "just shared", which shows the success banner.
  initialPayload?: ThreadDetailResponse
  // Opens the reviewer screen. The view itself is readable by any company
  // member; it self-gates the write actions on can_act / can_approve.
  onOpenReview?: (threadId: string) => void
}) {
  const { user } = useAuth()

  const justShared = !!initialPayload

  const [loading, setLoading] = useState(!initialPayload)
  const [error, setError] = useState<string | null>(null)
  const [thread, setThread] = useState<ThreadDetail | null>(initialPayload?.thread ?? null)
  const [messages, setMessages] = useState<ThreadMessage[]>(initialPayload?.messages ?? [])
  const [members, setMembers] = useState<CommunicationMember[]>([])

  const [message, setMessage] = useState("")
  const [mentions, setMentions] = useState<CommunicationMember[]>([])
  // The file waiting to be sent with this reply.
  const [pendingFile, setPendingFile] = useState<File | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  // Names this reply would add to a private thread — set on the first click so
  // the sender confirms before letting someone read the whole backlog.
  const [confirmAdding, setConfirmAdding] = useState<string[] | null>(null)
  // Member add/remove is its own call now — no message required.
  const [memberBusy, setMemberBusy] = useState(false)
  const [memberError, setMemberError] = useState<string | null>(null)
  const [confirmRemove, setConfirmRemove] = useState<ThreadMemberSummary | null>(null)
  // Whoever joins can read everything said before, so adding asks first too.
  const [confirmAdd, setConfirmAdd] = useState<CommunicationMember | null>(null)

  // A share thread offers Spark staff and the company's PMs; the rest offer
  // everyone in the company.
  const loadMembers = (linkPath: string | null | undefined) => {
    const forShare = !!linkPath && user?.role === "spark_internal"
    return forShare ? communicationsApi.shareMembers(companyId) : communicationsApi.members()
  }

  const reloadThread = () => {
    communicationsApi.getThread(threadId, companyId).then(showLatest).catch(() => {})
  }

  const { boxRef, hasNew, goToNewest, beforeUpdate, followOwnMessage, onScroll } =
    useThreadScroll(!loading && !error, messages, !justShared)

  const addOwnMessage = (own: ThreadMessage) => {
    followOwnMessage()
    setMessages((prev) => mergeMessages(prev, [own]))
  }

  // A newer copy of the open thread: its people, and any new messages.
  const showLatest = (latest: ThreadDetailResponse) => {
    const shownIds = new Set(messages.map((m) => m.id))
    const hasNews = latest.messages.some((m) => !m.sender.is_you && !shownIds.has(m.id))
    beforeUpdate(hasNews)
    if (hasNews) {
      // Seen here, so the bell needn't list it.
      communicationsApi.markThreadRead(threadId, companyId).catch(() => {})
    }
    setThread(latest.thread)
    setMessages((prev) => mergeMessages(prev, latest.messages))
  }

  useThreadUpdates(
    threadId,
    !loading && !error,
    () => communicationsApi.getThread(threadId, companyId),
    showLatest,
  )

  // On open → load thread + members in parallel, and fire read (idempotent).
  // With initialPayload the thread is already painted; we still refresh members
  // for the mention picker and mark the thread read.
  useEffect(() => {
    let cancelled = false
    const skipThreadFetch = !!initialPayload
    if (!skipThreadFetch) {
      setLoading(true)
      setError(null)
    }

    // Every active person in the company is addable, whoever can open the
    // report: the report itself is what checks that.
    ;(skipThreadFetch ? Promise.resolve(null) : communicationsApi.getThread(threadId, companyId))
      .then(async (detail) => {
        if (cancelled) return
        if (detail) {
          setThread(detail.thread)
          setMessages(detail.messages)
        }
        // Everyone active in the company: being in the conversation and being
        // able to read the report are separate things.
        // A members failure shouldn't block the thread from rendering.
        const membersRes = await loadMembers(detail?.thread.link_path)
          .catch(() => ({ members: [] as CommunicationMember[] }))
        if (cancelled) return
        setMembers(membersRes.members)
      })
      .catch((e) => {
        if (cancelled) return
        if (statusOf(e) === 401) return
        if (statusOf(e) === 404 || statusOf(e) === 403) {
          // Said in the window, so it stays until read. Closing refreshes the list.
          setError("You don't have access to this conversation, or it no longer exists.")
          return
        }
        setError("Could not load this conversation. Please try again.")
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    // Clear the "N new" badge — idempotent, don't block the view on it.
    communicationsApi.markThreadRead(threadId, companyId).catch(() => {})

    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threadId])

  // @mention is an optional notify — everyone in the thread already sees the
  // message, so it's never required to send.
  const hasMessage = message.trim().length > 0
  const canSend = (hasMessage || !!pendingFile) && !sending
  // Membership is keyed on usr_… `user_id`; the picker's `id` is the UUID the
  // API takes. Comparing the wrong one flags every mention as a new member.
  const threadMembers = thread?.members ?? []
  const adding =
    threadMembers.length === 0
      ? []
      : mentions.filter((m) => !threadMembers.some((tm) => tm.user_id === m.user_id))
  // Only the creator of a private thread may pull in someone new; the backend
  // 403s anyone else on the send call, which would cost them their message.
  // One flag drives the whole state: removed → read what's there, write nothing.
  const removedAt = thread?.removed_at ?? null
  const readOnly = !!removedAt
  const canAddPeople = !!thread?.can_add_members && !readOnly
  // So when they can't add, the "@" picker only offers people already here.
  const runMemberCall = async (call: () => Promise<unknown>) => {
    setMemberBusy(true)
    setMemberError(null)
    try {
      await call()
      // The "X added/removed Y" system line only lands on the next fetch, so
      // re-read rather than patching members off the response.
      reloadThread()
    } catch (e) {
      setMemberError(detailMessage(e, "Something went wrong. Please try again."))
    } finally {
      setMemberBusy(false)
    }
  }

  const sparkMembers = threadMembers.filter(
    (tm) => tm.role === "spark_internal" && !members.some((m) => m.user_id === tm.user_id),
  )
  const mentionableMembers =
    threadMembers.length > 0 && !canAddPeople
      // Spark people come from the thread itself: a company PM's own member
      // list never holds the Spark person they are talking to.
      ? [
          ...members.filter((m) => threadMembers.some((tm) => tm.user_id === m.user_id)),
          ...asMentionable(sparkMembers),
        ]
      : members
  // Company members who aren't in this thread yet and aren't already queued.
  const addableMembers = members.filter(
    (m) =>
      m.user_id !== user?.user_id &&
      !threadMembers.some((tm) => tm.user_id === m.user_id) &&
      !mentions.some((x) => x.id === m.id),
  )

  const pickFile = (file: File | undefined) => {
    if (!file) return
    const problem = threadFileProblem(file)
    setSendError(problem)
    if (!problem) setPendingFile(file)
  }

  // Send the waiting file. True when the reply may go on to its text.
  const sendFile = async (file: File): Promise<boolean> => {
    try {
      const res = await communicationsApi.uploadAttachment(threadId, file, companyId)
      addOwnMessage(res.message)
      setPendingFile(null)
      return true
    } catch (e) {
      if (statusOf(e) === 404) {
        toast.error("That conversation is no longer available")
        onClose()
      } else if (statusOf(e) !== 401) {
        setSendError(detailMessage(e, "Could not send that file. Please try again."))
      }
      return false
    }
  }

  // Links stop working after an hour, so each download asks for a new one.
  const downloadFile = async (attachment: ThreadAttachment) => {
    try {
      const detail = await communicationsApi.getThread(threadId, companyId)
      const latest = detail.messages.find((m) => m.attachment?.document_id === attachment.document_id)
      const url = latest?.attachment?.download_url
      if (!url) {
        toast.error("That file is no longer available")
        return
      }
      window.location.assign(threadFileDownloadLink(url, attachment.filename))
    } catch {
      toast.error("Could not download that file. Please try again.")
    }
  }

  const sendReply = async () => {
    const text = message.trim()
    if (!canSend) return
    // Private thread: @mentioning a non-member puts them in, and new members
    // see the whole history. Confirm before that happens.
    if (adding.length > 0 && !confirmAdding) {
      setConfirmAdding(adding.map((m) => m.full_name))
      return
    }
    const added = adding.length > 0
    setConfirmAdding(null)
    setSending(true)
    setSendError(null)
    // The file goes first and is cleared once sent, so trying again after the
    // text fails doesn't send it twice.
    const fileSent = pendingFile ? await sendFile(pendingFile) : true
    if (!fileSent || !text) {
      setSending(false)
      return
    }
    try {
      const res = await communicationsApi.sendMessage(threadId, {
        message: text,
        mentioned_user_ids: mentions.map((m) => m.id), // UUIDs, not user_id
      }, companyId)
      addOwnMessage(res.message)
      setMessage("")
      setMentions([])
      setSending(false)
      // The member list just changed and the backend appended a system line —
      // re-read rather than patching `members` locally and missing it.
      if (added) reloadThread()
    } catch (e) {
      switch (statusOf(e)) {
        case 422:
          setSendError("Message can't be empty")
          setSending(false)
          break
        case 404:
          toast.error("That conversation is no longer available")
          onClose()
          return
        case 403:
          // Two different 403s land here now: an inactive member, and "you
          // didn't start this private thread". The backend's detail says which.
          toast.error(detailMessage(e, "One of the mentioned people is no longer available"))
          loadMembers(thread?.link_path)
            .then((r) => setMembers(r.members))
            .catch(() => {})
          setSending(false)
          break
        case 401:
          setSending(false)
          break
        default:
          setSendError("Something went wrong. Please try again.")
          setSending(false)
      }
    }
  }

  // A comment on one question of the shared page: a message in this thread.
  const addComment = async (question: MessageQuestion, text: string) => {
    const body = { message: text, mentioned_user_ids: [], question }
    const res = await communicationsApi.sendMessage(threadId, body, companyId)
    addOwnMessage(res.message)
  }

  const report = thread?.report
  const assignment = thread?.assignment ?? null
  // Where the report itself lives, when that is where this thread's controls
  // should go: an unapproved report has nothing settled to read in the review
  // screen, and ESG keeps no sections to render there at all.
  const moduleToken = typeof window !== "undefined" ? localStorage.getItem("access_token") : null
  const isEsg = report?.generation?.target.kind === "esg_page"
  // Same gate the card applies: an annual report offers nothing until at least
  // one of its sections has been written.
  const offerable = hasSomethingToReview(report?.generation, report?.status)
  const reportHref =
    offerable && report?.generation && opensModulePage(report.generation)
      // The thread's own deep link, so Centriyon can offer a way back to this
      // conversation — see BackToOrigin over there.
      ? generationHref(report.generation, {
          token: moduleToken,
          backTo: threadPageUrl(threadId),
        })
      : null
  // The card beside this button computes the same href, so the two must not
  // land in different places. The one exception is a review thread, where this
  // button is "Open review" — a different action, under a different label.
  const moduleHref = reportHref && (!assignment || isEsg) ? reportHref : null
  const assignedName = assignment ? (assignment.label ?? assignment.full_name) : null
  const openReview = onOpenReview && !readOnly ? () => onOpenReview(threadId) : undefined

  return (
    <div style={OVERLAY} onClick={onClose}>
      <div
        style={{
          ...MODAL,
          width: 660,
          maxHeight: "min(88vh, 780px)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", gap: 13, padding: "18px 22px 16px" }}>
          <span
            style={{
              width: 38,
              height: 38,
              borderRadius: 11,
              flexShrink: 0,
              background: "#EDEAFB",
              color: "#5B34D6",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {ICON_SHARE}
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 16.5, fontWeight: 800, color: "#1A1D2E", letterSpacing: "-.2px" }}>
              {error ? "Conversation" : thread?.link_path ? thread.subject : "Review thread"}
            </div>
            <div style={{ fontSize: 12.5, color: "#8890AE", marginTop: 1 }}>
              {!error && (thread?.link_path
                ? `${sharedFrom(thread)}Private thread`
                : "Shared and assigned for review")}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            style={{
              flexShrink: 0,
              width: 28,
              height: 28,
              border: "none",
              background: "transparent",
              color: "#9BA3C4",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 8,
            }}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div
          ref={boxRef}
          onScroll={onScroll}
          data-testid="thread-scroll"
          style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "0 22px 4px", borderTop: "1px solid #ECEEF8" }}
        >
          {loading ? (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, padding: "56px 0" }}>
              <Spinner />
              <div style={{ fontSize: 12, color: "#9BA3C4", fontWeight: 600 }}>Loading conversation…</div>
            </div>
          ) : error ? (
            <div style={{ padding: "48px 0", textAlign: "center" }}>
              <div style={{ fontSize: 13, color: "#DC2626" }}>{error}</div>
            </div>
          ) : (
            <>
              {/* Just-shared confirmation */}
              {justShared && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 11,
                    padding: "13px 15px",
                    borderRadius: 12,
                    background: "#ECFDF3",
                    border: "1px solid #C7EED8",
                    marginTop: 16,
                  }}
                >
                  <span style={{ flexShrink: 0, display: "inline-flex", marginTop: 1 }}>{ICON_CHECK_CIRCLE}</span>
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: "block", fontSize: 13.5, fontWeight: 800, color: "#15803D" }}>
                      Review thread started
                    </span>
                    <span style={{ display: "block", fontSize: 12.5, color: "#3F9E66", marginTop: 2 }}>
                      {assignedName ? `Shared with ${assignedName} · assigned for review` : "Assigned for review"}
                    </span>
                  </span>
                </div>
              )}

              {/* On a REVIEW thread the card is a summary and nothing more:
                  the footer's "Open review" is the way in, and a second click
                  target beside it that goes somewhere else only invites the
                  wrong one. A general thread keeps it. */}
              {report && (
                <div style={{ marginTop: 14 }}>
                  <AttachedReportCard
                    report={report}
                    hasValidation={!!thread?.has_validation}
                    subtitle={
                      assignment || !openReview
                        ? "Linked · read-only snapshot"
                        : "Linked · click to open in review"
                    }
                    onClick={assignment ? undefined : openReview}
                  />
                </div>
              )}

              {threadMembers.length > 0 && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    marginTop: 14,
                    padding: "9px 12px",
                    borderRadius: 10,
                    background: "#F6F7FC",
                    border: "1px solid #E2E4F0",
                  }}
                >
                  <span style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {threadMembers.map((m) => {
                      // No ✕ on your own row (422), and none on the last other
                      // person (also 422) — don't offer a control that fails.
                      const removable = canAddPeople && !m.is_you
                      const isLastOther = threadMembers.length <= 2
                      return (
                        <span
                          key={m.user_id}
                          title={`${m.full_name}${m.is_you ? " (you)" : ""}`}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 6,
                            padding: removable ? "3px 5px 3px 3px" : 3,
                            borderRadius: 20,
                            background: "#fff",
                            border: "1px solid #E2E4F0",
                          }}
                        >
                          <span
                            style={{
                              width: 22,
                              height: 22,
                              borderRadius: "50%",
                              flexShrink: 0,
                              background: m.is_you ? "linear-gradient(150deg,#5B5BF0,#4040C8)" : "#EEEEFF",
                              color: m.is_you ? "#fff" : "#4040C8",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              fontSize: 9,
                              fontWeight: 800,
                            }}
                          >
                            {initials(m.full_name)}
                          </span>
                          {removable && (
                            <button
                              type="button"
                              disabled={memberBusy || isLastOther}
                              aria-label={`Remove ${m.full_name}`}
                              title={
                                isLastOther
                                  ? "A private conversation needs at least one other person."
                                  : `Remove ${m.full_name}`
                              }
                              onClick={() => {
                                setMemberError(null)
                                setConfirmAdd(null)
                                setConfirmRemove(m)
                              }}
                              style={{
                                display: "inline-flex",
                                border: "none",
                                background: "transparent",
                                padding: 0,
                                color: "#9BA3C4",
                                cursor: memberBusy || isLastOther ? "not-allowed" : "pointer",
                                opacity: isLastOther ? 0.4 : 1,
                              }}
                            >
                              <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
                                <path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                              </svg>
                            </button>
                          )}
                        </span>
                      )
                    })}
                  </span>
                  <span style={{ flex: 1, minWidth: 0, fontSize: 12, fontWeight: 600, color: "#5A6080" }}>
                    Only {threadMembers.length === 1 ? "you" : `these ${threadMembers.length} people`} can see this
                    conversation
                    {!canAddPeople && thread?.owner && !thread.owner.is_you && (
                      <span style={{ fontWeight: 500, color: "#8890AE" }}>
                        {" "}
                        · {thread.owner.full_name} started it and can add people
                      </span>
                    )}
                  </span>
                  {canAddPeople && (
                    <MemberPicker
                      compact
                      options={addableMembers}
                      onPick={(m) => {
                        setConfirmRemove(null)
                        setConfirmAdd(m)
                      }}
                      label={
                        memberBusy ? "Working…" : addableMembers.length === 0 ? "Everyone is in" : "+ Add people"
                      }
                    />
                  )}
                </div>
              )}

              {confirmRemove && (
                <div style={CONFIRM_BOX}>
                  <span style={{ flex: 1, minWidth: 180 }}>
                    <strong>{confirmRemove.full_name}</strong>
                    {thread?.link_path
                      ? " can still read the older messages, but won't get new ones and can't reply or view the page."
                      : " can still read the older messages, but won't get new ones and can't reply."}
                  </span>
                  <button type="button" style={BTN_SECONDARY} disabled={memberBusy} onClick={() => setConfirmRemove(null)}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    style={BTN_PRIMARY}
                    disabled={memberBusy}
                    onClick={() => {
                      const id = confirmRemove.id
                      setConfirmRemove(null)
                      runMemberCall(() => communicationsApi.removeThreadMember(threadId, id, companyId))
                    }}
                  >
                    {memberBusy ? "Removing…" : "Remove"}
                  </button>
                </div>
              )}

              {confirmAdd && (
                <div style={CONFIRM_BOX}>
                  <span style={{ flex: 1, minWidth: 180 }}>
                    <strong>{confirmAdd.full_name}</strong> will be able to read the whole conversation, including
                    everything said before they were added.
                  </span>
                  <button type="button" style={BTN_SECONDARY} disabled={memberBusy} onClick={() => setConfirmAdd(null)}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    style={BTN_PRIMARY}
                    disabled={memberBusy}
                    onClick={() => {
                      const id = confirmAdd.id
                      setConfirmAdd(null)
                      runMemberCall(() => communicationsApi.addThreadMembers(threadId, [id], companyId))
                    }}
                  >
                    Add
                  </button>
                </div>
              )}

              {memberError && (
                <div style={{ marginTop: 8, fontSize: 11.5, fontWeight: 600, color: "#DC2626" }}>{memberError}</div>
              )}

              <div style={{ ...SECTION_LABEL, marginTop: 18, marginBottom: 4 }}>THREAD</div>

              {messages.length === 0 ? (
                <div style={{ padding: "32px 0", textAlign: "center", fontSize: 13, color: "#9BA3C4" }}>
                  No messages yet.
                </div>
              ) : (
                messages.map((m) => <MessageRow key={m.id} message={m} onDownload={downloadFile} />)
              )}

              {readOnly ? (
                <div
                  style={{
                    marginTop: 12,
                    padding: "11px 14px",
                    borderRadius: 10,
                    background: "#F6F7FC",
                    border: "1px solid #E2E4F0",
                    fontSize: 12.5,
                    color: "#8890AE",
                    textAlign: "center",
                  }}
                >
                  You can&apos;t send messages in this conversation.
                </div>
              ) : (
              <>
              {/* Reply composer */}
              <div style={{ marginTop: 12, paddingTop: 14, borderTop: "1px solid #ECEEF8" }}>
                <MentionComposer
                  members={mentionableMembers}
                  currentUserId={user?.user_id}
                  message={message}
                  onMessageChange={(v) => {
                    setMessage(v)
                    if (sendError) setSendError(null)
                    if (confirmAdding) setConfirmAdding(null)
                  }}
                  mentions={mentions}
                  onMentionsChange={(next) => {
                    setMentions(next)
                    if (confirmAdding) setConfirmAdding(null)
                  }}
                  placeholder="Write a reply…  (type @ to mention)"
                  minHeight={70}
                />
                {pendingFile && (
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      marginTop: 8,
                      padding: "7px 11px",
                      borderRadius: 8,
                      background: "#F6F7FC",
                      border: "1px solid #E2E4F0",
                      fontSize: 12,
                      color: "#1A1D2E",
                    }}
                  >
                    <Paperclip size={13} style={{ flexShrink: 0 }} />
                    <span dir="auto" style={{ flex: 1, minWidth: 0, textAlign: "left", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {pendingFile.name}
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove ${pendingFile.name}`}
                      disabled={sending}
                      onClick={() => setPendingFile(null)}
                      style={{ display: "flex", border: "none", background: "none", cursor: "pointer", color: "#5A6080" }}
                    >
                      <X size={14} />
                    </button>
                  </div>
                )}
                {(confirmAdding || adding.length > 0) && (
                  <div
                    style={{
                      marginTop: 10,
                      padding: "9px 11px",
                      borderRadius: 8,
                      background: "#FFF7ED",
                      border: "1px solid #FED7AA",
                      fontSize: 12,
                      color: "#9A3412",
                      lineHeight: 1.5,
                    }}
                  >
                    {confirmAdding ? (
                      <>
                        This will let <strong>{listNames(confirmAdding)}</strong> read the whole conversation, including
                        everything said before they joined. Send again to confirm.
                      </>
                    ) : (
                      <>
                        <strong>{listNames(adding.map((m) => m.full_name))}</strong> will be added when you send this
                        message, and will see everything said before they joined.
                      </>
                    )}
                  </div>
                )}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginTop: 10 }}>
                  <span style={{ flex: 1, fontSize: 11.5, fontWeight: 600, color: sendError ? "#DC2626" : "#9BA3C4" }}>
                    {sendError ?? ""}
                  </span>
                  <input
                    ref={fileInput}
                    type="file"
                    hidden
                    aria-label="Choose a file to attach"
                    accept={THREAD_FILE_TYPES.join(",")}
                    onChange={(e) => {
                      pickFile(e.target.files?.[0])
                      e.target.value = "" // so the same file can be picked again
                    }}
                  />
                  <button type="button" style={BTN_SECONDARY} disabled={sending} onClick={() => fileInput.current?.click()}>
                    <Paperclip size={13} />
                    Attach
                  </button>
                  <button
                    type="button"
                    style={{ ...BTN_PRIMARY, gap: 7, opacity: canSend ? 1 : 0.55, cursor: canSend ? "pointer" : "not-allowed" }}
                    disabled={!canSend}
                    onClick={sendReply}
                  >
                    <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                      <path d="M12.5 1.5L6 8M12.5 1.5L8.3 12.5l-2.3-4.5L1.5 5.7 12.5 1.5z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
                    </svg>
                    {sending ? "Sending…" : "Send"}
                  </button>
                </div>
              </div>
              </>
              )}
            </>
          )}
        </div>

        {hasNew && (
          <div style={{ position: "relative", height: 0 }}>
            <button
              type="button"
              style={{ ...BTN_PRIMARY, position: "absolute", bottom: 12, left: "50%", transform: "translateX(-50%)" }}
              onClick={goToNewest}
            >
              New messages
            </button>
          </div>
        )}

        {/* Footer */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            padding: "16px 22px 18px",
            borderTop: "1px solid #ECEEF8",
          }}
        >
          <button type="button" style={BTN_SECONDARY} onClick={onClose}>
            Close
          </button>
          {/* Nothing written yet means an empty review screen — see
              hasSomethingToReview. The module lanes keep it: for them
              `not_ready` is exactly the report that is out for review now. */}
          {moduleHref && thread && !loading && !error && (
            <a href={moduleHref} style={{ ...BTN_PRIMARY, gap: 8, textDecoration: "none" }}>
              {isEsg ? "View ESG data" : "View report"}
              {ICON_EXTERNAL}
            </a>
          )}
          {thread?.link_path && !loading && !error && (
            <SharedPageButton
              threadId={threadId}
              title={thread.subject ?? "Shared page"}
              companyId={thread.company_id}
              companyName={thread.company_name}
              commenting={{ messages, onAdd: readOnly ? undefined : addComment }}
            />
          )}
          {/* A shared page has no report behind it; the button above opens the page. */}
          {!moduleHref && openReview && thread && !thread.link_path && !loading && !error && offerable && (
            <button type="button" style={{ ...BTN_PRIMARY, gap: 8 }} onClick={openReview}>
              {/* Without an assignment this thread is a conversation about the
                  report, not a review of it — the same screen, but the reader
                  is only here to read. */}
              {!assignment ? "View report" : thread.can_review ? "Open as reviewer" : "Open review"}
              {ICON_EXTERNAL}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
