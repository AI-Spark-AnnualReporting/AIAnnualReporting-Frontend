import assert from "node:assert/strict"
import { test } from "node:test"

import { chatInOrder, cleanMessage, mergeByTime, newClientId, readUnsent, withSavedMessage, type UnsentMessage } from "./designChat.ts"

const saved = (id: number, text: string, client_id: string | null, created_at = `2026-12-28T10:00:0${id}+00:00`) =>
  ({ id, actor: "user", text, client_id, created_at })
const unsent = (client_id: string, text: string, state: UnsentMessage["state"] = "sending"): UnsentMessage =>
  ({ client_id, text, written_at: "2026-12-28T10:05:00.000Z", state })

test("cleanMessage trims the ends and keeps inner lines", () => {
  assert.equal(cleanMessage("  one\n\ntwo \n"), "one\n\ntwo")
  assert.equal(cleanMessage("نريد تقريراً"), "نريد تقريراً")
})

test("cleanMessage turns empty, spaces and null characters into null", () => {
  for (const empty of ["", "   ", "\n\t", "\u0000", " \u0000 "]) assert.equal(cleanMessage(empty), null)
})

test("newClientId gives different ids the server accepts", () => {
  const ids = new Set(Array.from({ length: 50 }, newClientId))
  assert.equal(ids.size, 50)
  for (const id of ids) assert.match(id, /^[A-Za-z0-9-]{8,64}$/)
})

test("chatInOrder puts saved messages first, then the unsent ones", () => {
  const shown = chatInOrder([saved(1, "a", "x")], [unsent("y", "b", "failed")])
  assert.deepEqual(shown.map((m) => [m.text, m.state]), [["a", "saved"], ["b", "failed"]])
  assert.equal(shown[1].id, null)
})

test("chatInOrder shows a message once when it has been saved meanwhile", () => {
  const shown = chatInOrder([saved(1, "a", "x")], [unsent("x", "a")])
  assert.equal(shown.length, 1)
  assert.equal(shown[0].state, "saved")
})

test("chatInOrder never matches saved rows that have no client id", () => {
  const shown = chatInOrder([saved(1, "a", null)], [unsent("y", "b")])
  assert.equal(shown.length, 2)
})

test("withSavedMessage adds a message once", () => {
  const one = withSavedMessage(undefined, saved(1, "a", "x"))
  assert.equal(withSavedMessage(one, saved(1, "a", "x")).length, 1)
  assert.equal(withSavedMessage(one, saved(2, "b", "y")).length, 2)
})

test("mergeByTime orders two lists by time, whatever the time format", () => {
  const answers = [{ at: "2026-12-28T10:00:05+00:00", name: "answer" }]
  const messages = [{ at: "2026-12-28T10:00:01.5Z", name: "first" }, { at: "2026-12-28T10:00:09.000000+00:00", name: "last" }]
  assert.deepEqual(mergeByTime(answers, messages).map((m) => m.name), ["first", "answer", "last"])
})

test("mergeByTime keeps the first list first on a tie and puts unreadable times last", () => {
  const merged = mergeByTime([{ at: "2026-12-28T10:00:00Z", n: 1 }, { at: "not a time", n: 2 }], [{ at: "2026-12-28T10:00:00Z", n: 3 }])
  assert.deepEqual(merged.map((m) => m.n), [1, 3, 2])
})

test("readUnsent brings back what was waiting, as failed", () => {
  const stored = JSON.stringify([unsent("x", "hello", "sending")])
  assert.deepEqual(readUnsent(stored), [{ ...unsent("x", "hello"), state: "failed" }])
})

test("readUnsent drops junk instead of breaking the chat", () => {
  for (const junk of [null, "", "{", "42", "{}", JSON.stringify([null, 1, { text: "no id" }, { client_id: "x", text: "  ", written_at: "t" }])]) {
    assert.deepEqual(readUnsent(junk), [])
  }
})

// ── Design Buddy ───────────────────────────────────────────────────────────

import { isBuddyWorking, kitFingerprint, kitProgress, liveSuggestionId, newestId, waitingForBuddy, withRow } from "./designChat.ts"
import type { ChatMessage } from "./designChat.ts"

const buddyRow = (id: number, status: string, extra: Record<string, unknown> = {}) =>
  ({ id, actor: "buddy", text: "Hi.", client_id: null, created_at: `2026-12-28T10:00:0${id}Z`, status, ...extra }) as never

test("withRow replaces a row's older copy and keeps id order", () => {
  const first = withRow(undefined, buddyRow(2, "thinking"))
  const updated = withRow(first, buddyRow(2, "done"))
  assert.equal(updated.length, 1)
  assert.equal((updated[0] as { status: string }).status, "done")
  const earlier = withRow(updated, buddyRow(1, "done"))
  assert.deepEqual(earlier.map((row) => row.id), [1, 2])
  assert.equal(newestId(earlier), 2)
  assert.equal(newestId(undefined), 0)
})

test("chatInOrder carries Buddy's fields through", () => {
  const [shown] = chatInOrder([buddyRow(1, "done", { suggestion: { action: "show_around", label: "Show me around" }, highlight: "kit" })], [])
  assert.equal(shown.status, "done")
  assert.equal(shown.suggestion?.action, "show_around")
  assert.equal(shown.at, "2026-12-28T10:00:01Z")
})

const msg = (changes: Partial<ChatMessage>): ChatMessage => ({ id: 1, client_id: null, actor: "user", text: "x", at: "t", state: "saved", ...changes })

test("Buddy is shown thinking right after the person speaks, not after a quiet press or a failed send", () => {
  assert.equal(waitingForBuddy([msg({ expects_reply: true })]), true)
  assert.equal(waitingForBuddy([msg({ expects_reply: false })]), false)
  assert.equal(waitingForBuddy([msg({ expects_reply: true, state: "failed" })]), false)
  assert.equal(waitingForBuddy([msg({ expects_reply: true }), msg({ actor: "buddy", status: "thinking" })]), false)
  assert.equal(waitingForBuddy([]), false)
})

test("only the newest finished Buddy message has live buttons", () => {
  const suggestion = { action: "show_around" as const, label: "Show" }
  assert.equal(liveSuggestionId([msg({ id: 4, actor: "buddy", status: "done", suggestion })]), 4)
  assert.equal(liveSuggestionId([msg({ id: 4, actor: "buddy", status: "writing", suggestion })]), null)
  assert.equal(liveSuggestionId([msg({ id: 4, actor: "buddy", status: "done" })]), null)
  assert.equal(liveSuggestionId([msg({ id: 4, actor: "buddy", status: "done", suggestion }), msg({ id: 5 })]), null)
})

test("isBuddyWorking is true until done or failed", () => {
  assert.equal(isBuddyWorking({ actor: "buddy", status: "thinking" }), true)
  assert.equal(isBuddyWorking({ actor: "buddy", status: "writing" }), true)
  assert.equal(isBuddyWorking({ actor: "buddy", status: "done" }), false)
  assert.equal(isBuddyWorking({ actor: "buddy", status: "failed" }), false)
  assert.equal(isBuddyWorking({ actor: "user", status: undefined }), false)
})

test("kitProgress counts ready and skipped rows and names the next one in Buddy's order", () => {
  const tones = { brand_guideline: "missing", fonts: "missing", last_year_report: "ready", references: "missing", brief: "working", report_content: "ready" } as const
  const progress = kitProgress(tones, ["references"])
  assert.equal(progress.done, 3)
  assert.equal(progress.total, 6)
  assert.equal(progress.next, "brand_guideline")
  assert.equal(progress.tones.find((row) => row.key === "references")?.tone, "skipped")
  const all = kitProgress({ brand_guideline: "ready", fonts: "ready", last_year_report: "ready", references: "ready", brief: "ready", report_content: "ready" }, undefined)
  assert.equal(all.next, null)
})

test("kitFingerprint changes only when a part does", () => {
  assert.equal(kitFingerprint(["ready", 2, null]), kitFingerprint(["ready", 2, undefined]))
  assert.notEqual(kitFingerprint(["ready", 2]), kitFingerprint(["ready", 3]))
})

test("readUnsent keeps what a reply was about", () => {
  const stored = JSON.stringify([{ client_id: "x", text: "use both", written_at: "t", about: { question_key: "logo" } }, { client_id: "y", text: "hi", written_at: "t", about: "junk" }])
  const [first, second] = readUnsent(stored)
  assert.deepEqual(first.about, { question_key: "logo" })
  assert.equal(second.about, undefined)
})
