/**
 * Self-check for answering in the chat. Run: node --test --experimental-strip-types lib/designTalk.test.ts
 */
import assert from "node:assert/strict"
import { test } from "node:test"

import { answeredInOrder, coloursAskedAbout, createLiveText, mainColour, quickOptions, unanswered, usableBox } from "./designTalk.ts"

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

test("a swatch's colour is what most of it is, whatever is printed on it", () => {
  const grey = [204, 204, 204, 255], logo = [0, 163, 224, 255], clear = [9, 9, 9, 0]
  assert.equal(mainColour([...grey, ...logo, ...grey, ...clear, ...clear, ...clear]), "#CCCCCC")
  assert.equal(mainColour([0, 0, 10, 255]), "#00000A")
  assert.deepEqual([mainColour([]), mainColour(clear)], [null, null])
  const gradient = Array.from({ length: 50 }, (_, i) => [i, 200, 100, 255]).flat()
  assert.equal(mainColour(gradient), null)
})

test("only real regions count", () => {
  for (const bad of [null, [], [0, 0, 0, 0], [0.5, 0.5, 0.2, 0.9], ["a", 0, 1, 1], [0, 0, NaN, 1]]) assert.equal(usableBox(bad), null)
  assert.deepEqual(usableBox([-0.2, 0, 1.4, 0.5]), [0, 0, 1, 0.5])
})
