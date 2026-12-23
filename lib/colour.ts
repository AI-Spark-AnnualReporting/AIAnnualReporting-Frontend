/**
 * Colour maths for the Brand board's colour picker: hex, RGB, CMYK and the
 * wheel's position (hue, saturation, brightness), plus which colour a brand
 * colour should show when the book printed some codes but not others.
 *
 * Plain functions, no React, so they are easy to test.
 */

export interface Rgb {
  r: number
  g: number
  b: number
}

/** Hue 0-360, saturation and brightness 0-1: a point on the wheel plus the brightness slider. */
export interface Hsv {
  h: number
  s: number
  v: number
}

/** C, M, Y, K as 0-100 percentages. */
export interface Cmyk {
  c: number
  m: number
  y: number
  k: number
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value))
}

/** "#00a3e0" / "00A3E0" -> {0,163,224}; null if it isn't a 6-digit code. */
export function hexToRgb(hex: string): Rgb | null {
  const text = hex.trim().replace(/^#/, "")
  if (!/^[0-9a-fA-F]{6}$/.test(text)) return null
  return {
    r: parseInt(text.slice(0, 2), 16),
    g: parseInt(text.slice(2, 4), 16),
    b: parseInt(text.slice(4, 6), 16),
  }
}

/** {0,163,224} -> "#00A3E0". */
export function rgbToHex({ r, g, b }: Rgb): string {
  const part = (n: number) => Math.round(clamp(n, 0, 255)).toString(16).padStart(2, "0")
  return ("#" + part(r) + part(g) + part(b)).toUpperCase()
}

/** RGB -> a point on the wheel. */
export function rgbToHsv({ r, g, b }: Rgb): Hsv {
  const red = r / 255
  const green = g / 255
  const blue = b / 255
  const max = Math.max(red, green, blue)
  const min = Math.min(red, green, blue)
  const spread = max - min
  let h = 0
  if (spread > 0) {
    if (max === red) h = ((green - blue) / spread) % 6
    else if (max === green) h = (blue - red) / spread + 2
    else h = (red - green) / spread + 4
    h *= 60
    if (h < 0) h += 360
  }
  return { h, s: max === 0 ? 0 : spread / max, v: max }
}

/** A point on the wheel -> RGB. */
export function hsvToRgb({ h, s, v }: Hsv): Rgb {
  const hue = ((h % 360) + 360) % 360
  const chroma = v * s
  const x = chroma * (1 - Math.abs(((hue / 60) % 2) - 1))
  const m = v - chroma
  let parts: [number, number, number]
  if (hue < 60) parts = [chroma, x, 0]
  else if (hue < 120) parts = [x, chroma, 0]
  else if (hue < 180) parts = [0, chroma, x]
  else if (hue < 240) parts = [0, x, chroma]
  else if (hue < 300) parts = [x, 0, chroma]
  else parts = [chroma, 0, x]
  return {
    r: Math.round((parts[0] + m) * 255),
    g: Math.round((parts[1] + m) * 255),
    b: Math.round((parts[2] + m) * 255),
  }
}

/**
 * RGB -> CMYK percentages. This is the simple screen formula, not a print
 * profile, so it is a close guide rather than the printer's exact recipe.
 */
export function rgbToCmyk({ r, g, b }: Rgb): Cmyk {
  const red = r / 255
  const green = g / 255
  const blue = b / 255
  const k = 1 - Math.max(red, green, blue)
  if (k >= 1) return { c: 0, m: 0, y: 0, k: 100 }
  const part = (channel: number) => Math.round(((1 - channel - k) / (1 - k)) * 100)
  return { c: part(red), m: part(green), y: part(blue), k: Math.round(k * 100) }
}

/** CMYK percentages -> RGB (the same simple screen formula). */
export function cmykToRgb({ c, m, y, k }: Cmyk): Rgb {
  const black = 1 - clamp(k, 0, 100) / 100
  const channel = (ink: number) => Math.round(255 * (1 - clamp(ink, 0, 100) / 100) * black)
  return { r: channel(c), g: channel(m), b: channel(y) }
}

/** Pull the numbers out of "0/163/224", "0, 163, 224" or "R0 G163 B224". */
function numbersIn(text: string | undefined): number[] {
  return (text ?? "").match(/\d+(\.\d+)?/g)?.map(Number) ?? []
}

/** The book's RGB text -> RGB; null unless it is exactly three numbers 0-255. */
export function parseRgbText(text: string | undefined): Rgb | null {
  const numbers = numbersIn(text)
  if (numbers.length !== 3 || numbers.some((n) => n > 255)) return null
  return { r: numbers[0], g: numbers[1], b: numbers[2] }
}

/** The book's CMYK text -> CMYK; null unless it is exactly four numbers 0-100. */
export function parseCmykText(text: string | undefined): Cmyk | null {
  const numbers = numbersIn(text)
  if (numbers.length !== 4 || numbers.some((n) => n > 100)) return null
  return { c: numbers[0], m: numbers[1], y: numbers[2], k: numbers[3] }
}

export type ShownFrom = "hex" | "rgb" | "cmyk"

/**
 * The colour a brand colour should show: its hex if the book printed one,
 * else its RGB (exact), else its CMYK (close, not exact on screen). Null when
 * the book gave no usable code at all.
 */
export function shownColour(colour: { hex?: string; rgb?: string; cmyk?: string }): { hex: string; from: ShownFrom } | null {
  const fromHex = hexToRgb(colour.hex ?? "")
  if (fromHex) return { hex: rgbToHex(fromHex), from: "hex" }
  const fromRgb = parseRgbText(colour.rgb)
  if (fromRgb) return { hex: rgbToHex(fromRgb), from: "rgb" }
  const fromCmyk = parseCmykText(colour.cmyk)
  if (fromCmyk) return { hex: rgbToHex(cmykToRgb(fromCmyk)), from: "cmyk" }
  return null
}

/** True for a colour the board should not show: no name and no code of any kind. */
export function isEmptyColour(colour: { name?: string; hex?: string; rgb?: string; cmyk?: string; pantone?: string }): boolean {
  const named = Boolean(colour.name?.trim())
  const coded = [colour.hex, colour.rgb, colour.cmyk, colour.pantone].some((code) => Boolean(code?.trim()))
  return !named && !coded
}
