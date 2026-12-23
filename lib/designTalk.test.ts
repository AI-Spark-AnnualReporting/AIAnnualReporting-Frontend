/**
 * Self-check for answering in the chat. Run: node --test --experimental-strip-types lib/designTalk.test.ts
 */
import assert from "node:assert/strict"
import { test } from "node:test"

import { answeredInOrder, coloursAskedAbout, createLiveText, quickOptions, unanswered } from "./designTalk.ts"

const answer = (answered_at: string) => ({ text: "x", kind: "text" as const, answered_at })

test("questions split into open and answered, oldest answer first", () => {
  const questions = [{ key: "a", answer: answer("2026-02") }, { key: "b" }, { key: "c", answer: answer("2026-01") }, { key: "d", answer: null }]
  assert.deepEqual(unanswered(questions).map((q) => q.key), ["b", "d"])
  assert.deepEqual(answeredInOrder(questions).map((q) => q.key), ["c", "a"])
  assert.deepEqual([unanswered(undefined), answeredInOrder(undefined)], [[], []])
})

test("only the book's short, real options become buttons", () => {
  assert.deepEqual(quickOptions([" 20% ", "", "20%", 70, null, "x".repeat(61), "a", "b", "c"]), ["20%", "70", "a", "b"])
  assert.deepEqual([quickOptions(undefined), quickOptions("20%")], [[], []])
})

test("a colour question finds its colours; others find none", () => {
  const colours = [{ name: "20% Black" }, { name: "Dark Gray" }, { name: "" }, { name: "Black" }]
  assert.deepEqual(coloursAskedAbout("20% black", colours), [colours[0]])
  assert.deepEqual(coloursAskedAbout("Dark Gray swatch", colours), [colours[1]])
  assert.deepEqual(coloursAskedAbout("Logo clear space", colours), [])
  assert.deepEqual(coloursAskedAbout("", colours), [])
})

test("live text tells listeners only when it changes", () => {
  const live = createLiveText()
  let calls = 0
  const stop = live.subscribe(() => { calls += 1 })
  live.set("a"); live.set("a"); live.set("ab"); stop(); live.set("abc")
  assert.deepEqual([calls, live.get()], [2, "abc"])
})
