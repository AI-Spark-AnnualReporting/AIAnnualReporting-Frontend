import assert from "node:assert/strict"
import { test } from "node:test"

import {
  cmykToRgb, hexToRgb, hsvToRgb, isEmptyColour, parseCmykText, parseRgbText, rgbToCmyk, rgbToHex, rgbToHsv,
  shownColour,
} from "./colour.ts"

test("hex and RGB go both ways", () => {
  assert.deepEqual(hexToRgb("#00a3e0"), { r: 0, g: 163, b: 224 })
  assert.deepEqual(hexToRgb(" 00A3E0 "), { r: 0, g: 163, b: 224 })
  for (const bad of ["", "N/A", "#12345", "#00A3E0FF", "<script>", "gggggg"]) assert.equal(hexToRgb(bad), null)
  assert.equal(rgbToHex({ r: 0, g: 163, b: 224 }), "#00A3E0")
  assert.equal(rgbToHex({ r: -5, g: 300, b: 12.6 }), "#00FF0D") // out of range is held to 0-255
})

test("the wheel round-trips every colour it can show", () => {
  for (const hex of ["#000000", "#FFFFFF", "#00A3E0", "#84BD00", "#643278", "#F05F41", "#808080"]) {
    const rgb = hexToRgb(hex)!
    assert.equal(rgbToHex(hsvToRgb(rgbToHsv(rgb))), hex)
  }
  assert.deepEqual(rgbToHsv({ r: 255, g: 0, b: 0 }), { h: 0, s: 1, v: 1 })
  assert.equal(rgbToHex(hsvToRgb({ h: 360, s: 1, v: 1 })), "#FF0000") // 360° is red again
})

test("CMYK follows the simple screen formula", () => {
  assert.deepEqual(rgbToCmyk({ r: 0, g: 0, b: 0 }), { c: 0, m: 0, y: 0, k: 100 })
  assert.deepEqual(rgbToCmyk({ r: 255, g: 255, b: 255 }), { c: 0, m: 0, y: 0, k: 0 })
  assert.deepEqual(cmykToRgb({ c: 0, m: 0, y: 0, k: 20 }), { r: 204, g: 204, b: 204 })
  assert.deepEqual(cmykToRgb({ c: 120, m: -4, y: 0, k: 0 }), { r: 0, g: 255, b: 255 }) // held to 0-100
})

test("the book's code text is read loosely but never guessed", () => {
  assert.deepEqual(parseRgbText("218/218/ 218"), { r: 218, g: 218, b: 218 })
  assert.deepEqual(parseRgbText("R0 G163 B224"), { r: 0, g: 163, b: 224 })
  assert.equal(parseRgbText("300/0/0"), null)
  assert.equal(parseRgbText("12/34"), null)
  assert.deepEqual(parseCmykText("74/9/36/0"), { c: 74, m: 9, y: 36, k: 0 })
  assert.equal(parseCmykText("74/9/36"), null)
})

test("a colour shows its hex, else RGB, else CMYK, else nothing", () => {
  assert.deepEqual(shownColour({ hex: "84bd00", rgb: "1/2/3" }), { hex: "#84BD00", from: "hex" })
  assert.deepEqual(shownColour({ hex: "N/A", rgb: "255/255/255" }), { hex: "#FFFFFF", from: "rgb" })
  assert.deepEqual(shownColour({ hex: "", rgb: "", cmyk: "0/0/0/20" }), { hex: "#CCCCCC", from: "cmyk" })
  assert.equal(shownColour({}), null)
  assert.equal(shownColour({ hex: "", rgb: "nonsense", cmyk: "n/a" }), null)
})

test("only colours with no name and no code are left out", () => {
  assert.equal(isEmptyColour({ name: "", hex: "", rgb: " ", cmyk: "", pantone: "" }), true)
  assert.equal(isEmptyColour({ name: "20% Black" }), false)
  assert.equal(isEmptyColour({ name: "", rgb: "125/189/0" }), false)
})
