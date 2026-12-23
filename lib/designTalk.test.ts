/**
 * Self-check for answering in the chat. Run: node --test --experimental-strip-types lib/designTalk.test.ts
 */
import assert from "node:assert/strict"
import { test } from "node:test"

import { answeredInOrder, closeUp, coloursAskedAbout, createLiveText, quickOptions, unanswered, usableBox, wholePage } from "./designTalk.ts"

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

const PAGE = { width: 1600, height: 901 }

test("the whole page fits the stage, clear of its bar, at any size", () => {
  for (const stage of [{ width: 348, height: 480 }, { width: 348, height: 150 }, { width: 700, height: 300 }]) {
    const place = wholePage(stage, PAGE, 48)
    assert.ok(place.x >= 0 && place.x + place.width <= stage.width + 0.01)
    assert.ok(place.y >= 0 && place.y + (place.width * 901) / 1600 <= stage.height - 48 + 0.01, JSON.stringify([stage, place]))
  }
})

test("the close-up holds the regions side by side and never shows past the page", () => {
  const stage = { width: 348, height: 480 }
  const boxes = [usableBox([0.194, 0.135, 0.281, 0.932])!, usableBox([0.281, 0.135, 0.369, 0.932])!]
  const place = closeUp(stage, PAGE, boxes, 48)
  assert.ok(place.width > wholePage(stage, PAGE, 48).width * 2)
  assert.ok(place.width <= PAGE.width && place.x <= 0 && place.x + place.width >= stage.width)
  assert.ok(place.x + 0.194 * place.width >= 0 && place.x + 0.369 * place.width <= stage.width)
  const corner = closeUp(stage, PAGE, [[0.95, 0.95, 1, 1]], 48)
  assert.ok(corner.x + corner.width >= stage.width - 0.01 && corner.y + (corner.width * 901) / 1600 >= stage.height - 0.01)
})

test("only real regions count", () => {
  for (const bad of [null, [], [0, 0, 0, 0], [0.5, 0.5, 0.2, 0.9], ["a", 0, 1, 1], [0, 0, NaN, 1]]) assert.equal(usableBox(bad), null)
  assert.deepEqual(usableBox([-0.2, 0, 1.4, 0.5]), [0, 0, 1, 0.5])
})
