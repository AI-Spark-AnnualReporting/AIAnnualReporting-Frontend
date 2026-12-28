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
