/**
 * Self-check for answering in the chat. Run: node --test --experimental-strip-types lib/designTalk.test.ts
 */
import assert from "node:assert/strict"
import { test } from "node:test"

import { answeredInOrder, coloursAskedAbout, createLiveText, fontQuestions, isFontQuestion, lettersMentioned, letterSpots, type Box, mainColour, meaningWords, quickOptions, unanswered, usableBox } from "./designTalk.ts"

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

test("only letters the answer really mentions are explained", () => {
  const letters = ["A", "B", "C"].map((letter) => ({ letter, key: letter, name: "20% Black", role: "", looks_like: "" }))
  const said = (text: string) => lettersMentioned({ text, letters }).map((m) => m.letter).join("")
  assert.deepEqual(["use B", "b", "B.", "A", "A is fine", "A and C", "استخدم B", "(b) or C"].map(said), ["B", "B", "B", "A", "A", "AC", "B", "BC"])
  assert.deepEqual(["A darker one", "use a light grey", "Black", "ABC", "B2B", "C'est bon", ""].map(said), ["", "", "", "", "", "", ""])
  assert.deepEqual(lettersMentioned({ text: "use B" }), [])
})

test("a letter's meaning is its role, else its name and shade", () => {
  const meaning = { letter: "B", key: "k", name: "20% Black", role: "Darker of the two swatches; shown behind logos.", looks_like: "#C6C6C5" }
  assert.equal(meaningWords(meaning), "Darker of the two swatches")
  assert.equal(meaningWords({ ...meaning, role: "" }), "20% Black, #C6C6C5")
})

test("letters never pile up, even on regions inside each other", () => {
  const apart = (spots: { x: number; y: number }[]) => spots.every((a, i) => spots.every((b, j) => i === j || Math.abs(a.x - b.x) >= 28 || Math.abs(a.y - b.y) >= 28))
  const nested: Box[] = [[0.02, 0.54, 0.98, 0.74], [0.125, 0.59, 0.98, 0.74], [0.155, 0.63, 0.98, 0.74]]
  const spots = letterSpots(nested, 447, 252)
  assert.ok(apart(spots), JSON.stringify(spots))
  spots.forEach((spot, i) => assert.ok(spot.x >= nested[i][0] * 447 && spot.x <= nested[i][2] * 447 && Math.abs(spot.y - nested[i][1] * 252) < 1))
  const strips: Box[] = [[0.194, 0.135, 0.281, 0.932], [0.281, 0.135, 0.369, 0.932]]
  assert.ok(apart(letterSpots(strips, 447, 252)) && letterSpots(strips, 447, 252)[0].y > 200)
  assert.deepEqual(letterSpots([], 447, 252), [])
})

test("the two font questions carry their saved answers", () => {
  const [headings, body] = fontQuestions({ headings: { text: "Manifa", kind: "font", family: "Manifa", answered_at: "1" }, body: null })
  assert.deepEqual([headings.key, headings.answer?.family, body.role, body.answer], ["font:headings", "Manifa", "body", null])
  assert.deepEqual(unanswered(fontQuestions(undefined)).length, 2)
  assert.deepEqual([isFontQuestion(body), isFontQuestion({ key: "font", item: "", question: "" })], [true, false])
})
