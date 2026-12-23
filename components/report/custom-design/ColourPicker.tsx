"use client"

/**
 * The Brand board's colour picker. Three ways to set one brand colour:
 *   - the wheel (hue round the circle, strength out from the centre) and a
 *     brightness slider;
 *   - typing HEX, RGB or CMYK — the other boxes and the wheel follow;
 *   - "Pick from the page": the book's page with a crosshair and a magnifier
 *     showing the exact colour under the cursor; one click takes it.
 * "Use this colour" saves it at once; the card then shows it as picked.
 *
 * Plan: Centriton/.claude/plans/design/design-kit-brand-guideline.md
 */

import { ArrowLeft, Check, Pipette, X } from "lucide-react"
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react"

import {
  cmykToRgb, hexToRgb, hsvToRgb, rgbToCmyk, rgbToHex, rgbToHsv, type Hsv, type Rgb,
} from "@/lib/colour"
import { inkOn } from "@/lib/designKit"
import { cn } from "@/lib/utils"

import styles from "./custom-design.module.css"
import { Overlay } from "./Overlay"

export interface PickerPage {
  sheet: number
  label: string
  src?: string
}

interface ColourPickerProps {
  name: string
  /** The colour the card shows now, if any. */
  startHex: string | null
  /** Where to start when there is no colour yet: how it looks on the page. */
  suggestedHex?: string
  /** The book pages this colour appears on (its swatch page first). */
  pages: PickerPage[]
  saving: boolean
  error: string | null
  onSave: (hex: string) => void
  onClose: () => void
}

const WHEEL = 208
const NEUTRAL: Hsv = { h: 0, s: 0, v: 0.5 }

/**
 * The picker, as a dialog over the board.
 *
 * @param props see ColourPickerProps
 */
export function ColourPicker({ name, startHex, suggestedHex, pages, saving, error, onSave, onClose }: ColourPickerProps) {
  const start = hexToRgb(startHex ?? suggestedHex ?? "")
  const [hsv, setHsv] = useState<Hsv>(start ? rgbToHsv(start) : NEUTRAL)
  const [mode, setMode] = useState<"wheel" | "page">("wheel")
  const [pickedFrom, setPickedFrom] = useState<string | null>(!startHex && suggestedHex ? "the page" : null)
  const rgb = hsvToRgb(hsv)
  const hex = rgbToHex(rgb)

  function takeRgb(next: Rgb, from: string | null) {
    setHsv(rgbToHsv(next))
    setPickedFrom(from)
  }

  // Escape leaves the page view first, then closes the picker.
  useEffect(() => {
    function onKey(e: globalThis.KeyboardEvent) {
      if (e.key !== "Escape" || saving) return
      if (mode === "page") setMode("wheel")
      else onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [mode, onClose, saving])

  return (
    <Overlay>
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/55 p-4 backdrop-blur-[2px]"
      onClick={() => !saving && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Set the colour for ${name || "this colour"}`}
        onClick={(e) => e.stopPropagation()}
        className={cn(styles.centreIn, "flex max-h-[92vh] w-full flex-col overflow-hidden rounded-[22px] bg-white shadow-2xl",
          mode === "page" ? "max-w-[980px]" : "max-w-[620px]")}
      >
        <header className="flex items-center gap-3 border-b border-slate-900/[0.07] px-5 py-3.5">
          {mode === "page" && (
            <button type="button" onClick={() => setMode("wheel")} aria-label="Back to the wheel"
              className={cn(styles.press, "grid h-8 w-8 place-items-center rounded-full text-slate-600 hover:bg-slate-100")}>
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold tracking-[-0.01em] text-slate-900">
              {mode === "page" ? "Pick from the page" : `Set the colour${name ? ` — ${name}` : ""}`}
            </p>
            <p className="text-[12px] text-slate-500">
              {mode === "page"
                ? "Move over the page — the magnifier shows the exact colour. Click to take it."
                : "Use the wheel, type a code, or take it straight from the book's page."}
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Close"
            className={cn(styles.press, "grid h-8 w-8 place-items-center rounded-full text-slate-500 hover:bg-slate-100 disabled:opacity-40")}>
            <X className="h-4 w-4" />
          </button>
        </header>

        {mode === "page" ? (
          <PagePicker
            pages={pages}
            onPick={(picked, label) => {
              takeRgb(picked, label)
              setMode("wheel")
            }}
          />
        ) : (
          <div className="overflow-y-auto">
            <div className="grid gap-6 p-5 sm:grid-cols-[auto_1fr]">
              <div className="flex flex-col items-center gap-4">
                <Wheel hsv={hsv} onChange={(next) => { setHsv(next); setPickedFrom(null) }} />
                <BrightnessSlider hsv={hsv} onChange={(v) => { setHsv({ ...hsv, v }); setPickedFrom(null) }} />
              </div>

              <div className="min-w-0 space-y-4">
                <Preview before={startHex} after={hex} pickedFrom={pickedFrom} />
                <CodeFields rgb={rgb} onRgb={(next) => takeRgb(next, null)} />
                {pages.some((p) => p.src) && (
                  <button type="button" onClick={() => setMode("page")}
                    className={cn(styles.press, "inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-slate-200 text-[13px] font-semibold text-slate-800 hover:border-slate-300 hover:bg-slate-50")}>
                    <Pipette className="h-4 w-4 text-brand" /> Pick from the page
                  </button>
                )}
              </div>
            </div>

            <footer className="flex items-center justify-end gap-2 border-t border-slate-900/[0.07] px-5 py-3.5">
              {error && <p role="alert" className="me-auto text-[12px] text-red-600">{error}</p>}
              <button type="button" onClick={onClose} disabled={saving}
                className={cn(styles.press, "h-10 rounded-full px-4 text-[13px] font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-40")}>
                Cancel
              </button>
              <button type="button" onClick={() => onSave(hex)} disabled={saving}
                className={cn(styles.press, "inline-flex h-10 items-center gap-2 rounded-full bg-brand px-5 text-[13px] font-semibold text-white shadow-sm hover:bg-brand/90 disabled:opacity-60")}>
                <Check className="h-4 w-4" /> {saving ? "Saving…" : "Use this colour"}
              </button>
            </footer>
          </div>
        )}
      </div>
    </div>
    </Overlay>
  )
}

// ── The wheel ──────────────────────────────────────────────────────────────

/** Hue round the circle (red at the top, clockwise), strength from grey in the centre out to full at the edge. */
function Wheel({ hsv, onChange }: { hsv: Hsv; onChange: (next: Hsv) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const radius = WHEEL / 2
  const angle = (hsv.h * Math.PI) / 180
  const markerX = radius + Math.sin(angle) * hsv.s * radius
  const markerY = radius - Math.cos(angle) * hsv.s * radius

  function pointAt(clientX: number, clientY: number) {
    const box = ref.current?.getBoundingClientRect()
    if (!box) return
    const dx = clientX - (box.left + box.width / 2)
    const dy = clientY - (box.top + box.height / 2)
    let h = (Math.atan2(dx, -dy) * 180) / Math.PI
    if (h < 0) h += 360
    const s = Math.min(1, Math.hypot(dx, dy) / (box.width / 2))
    onChange({ h, s, v: hsv.v })
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId)
    pointAt(e.clientX, e.clientY)
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) pointAt(e.clientX, e.clientY)
  }

  // Arrows: left/right turn the hue, up/down change the strength.
  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const step = e.shiftKey ? 10 : 2
    if (e.key === "ArrowLeft") onChange({ ...hsv, h: (hsv.h - step + 360) % 360 })
    else if (e.key === "ArrowRight") onChange({ ...hsv, h: (hsv.h + step) % 360 })
    else if (e.key === "ArrowUp") onChange({ ...hsv, s: Math.min(1, hsv.s + step / 100) })
    else if (e.key === "ArrowDown") onChange({ ...hsv, s: Math.max(0, hsv.s - step / 100) })
    else return
    e.preventDefault()
  }

  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-label="Colour wheel: left and right change the hue, up and down the strength"
      aria-valuemin={0}
      aria-valuemax={360}
      aria-valuenow={Math.round(hsv.h)}
      aria-valuetext={rgbToHex(hsvToRgb(hsv))}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onKeyDown={onKeyDown}
      className="relative shrink-0 cursor-crosshair touch-none rounded-full shadow-[0_0_0_1px_rgb(15_23_42/0.08)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
      style={{
        width: WHEEL,
        height: WHEEL,
        background:
          "radial-gradient(circle closest-side, #808080, rgb(128 128 128 / 0) 100%)," +
          "conic-gradient(from 0deg, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)",
      }}
    >
      {/* Brightness darkens the whole wheel, as it darkens every colour on it. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 rounded-full bg-black" style={{ opacity: 1 - hsv.v }} />
      <span
        aria-hidden
        className="pointer-events-none absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white shadow-[0_0_0_1px_rgb(0_0_0/0.35),0_2px_6px_rgb(0_0_0/0.35)]"
        style={{ left: markerX, top: markerY, background: rgbToHex(hsvToRgb(hsv)) }}
      />
    </div>
  )
}

function BrightnessSlider({ hsv, onChange }: { hsv: Hsv; onChange: (v: number) => void }) {
  const full = rgbToHex(hsvToRgb({ ...hsv, v: 1 }))
  return (
    <label className="w-full max-w-[208px] space-y-1.5">
      <span className="flex justify-between text-[11.5px] font-medium text-slate-500">
        Brightness <span className="tabular-nums">{Math.round(hsv.v * 100)}%</span>
      </span>
      <input
        type="range"
        min={0}
        max={100}
        value={Math.round(hsv.v * 100)}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        className={styles.brightness}
        style={{ background: `linear-gradient(90deg, #000, ${full})` }}
      />
    </label>
  )
}

// ── Before / after and the code boxes ───────────────────────────────────────

function Preview({ before, after, pickedFrom }: { before: string | null; after: string; pickedFrom: string | null }) {
  return (
    <div>
      <div className="flex h-20 overflow-hidden rounded-2xl shadow-[0_0_0_1px_rgb(15_23_42/0.08)]">
        <div className="flex flex-1 items-end p-2.5 text-[11px] font-semibold"
          style={before ? { background: before, color: inkOn(before) } : { background: "repeating-linear-gradient(135deg,#f1f2f5 0 6px,#e7e9ee 6px 12px)", color: "#64748b" }}>
          {before ? `Now ${before}` : "No colour yet"}
        </div>
        <div className="flex flex-[1.4] items-end p-2.5 text-[12px] font-semibold tabular-nums" style={{ background: after, color: inkOn(after) }}>
          New {after}
        </div>
      </div>
      {pickedFrom && (
        <p className="mt-1.5 inline-flex items-center gap-1 text-[11.5px] font-medium text-emerald-700">
          <Check className="h-3.5 w-3.5" /> Taken from {pickedFrom}
        </p>
      )}
    </div>
  )
}

/**
 * HEX, RGB and CMYK, always in step. While a box is being typed in, it keeps
 * what the user typed; the colour changes only once the value is complete and valid.
 */
function CodeFields({ rgb, onRgb }: { rgb: Rgb; onRgb: (next: Rgb) => void }) {
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState<Record<string, string>>({})
  const cmyk = rgbToCmyk(rgb)
  const shown: Record<string, string> = {
    hex: rgbToHex(rgb),
    r: String(rgb.r), g: String(rgb.g), b: String(rgb.b),
    c: String(cmyk.c), m: String(cmyk.m), y: String(cmyk.y), k: String(cmyk.k),
  }
  const value = (field: string) => (editing === field ? draft[field] ?? shown[field] : shown[field])

  function edit(field: string, text: string) {
    setDraft({ ...draft, [field]: text })
    if (field === "hex") {
      const next = hexToRgb(text)
      if (next) onRgb(next)
      return
    }
    const merged = { ...shown, [field]: text }
    if (field === "r" || field === "g" || field === "b") {
      const list = wholeNumbers([merged.r, merged.g, merged.b], 255)
      if (list) onRgb({ r: list[0], g: list[1], b: list[2] })
    } else {
      const list = wholeNumbers([merged.c, merged.m, merged.y, merged.k], 100)
      if (list) onRgb(cmykToRgb({ c: list[0], m: list[1], y: list[2], k: list[3] }))
    }
  }

  const hexBad = editing === "hex" && draft.hex !== undefined && !hexToRgb(draft.hex)
  const box = (field: string, label: string, max: number) => (
    <label key={field} className="min-w-0 flex-1">
      <span className="mb-1 block text-center text-[10.5px] font-semibold text-slate-400">{label}</span>
      <input
        inputMode="numeric"
        value={value(field)}
        onFocus={() => { setEditing(field); setDraft({ [field]: shown[field] }) }}
        onBlur={() => setEditing(null)}
        onChange={(e) => edit(field, e.target.value.replace(/[^\d]/g, "").slice(0, 3))}
        aria-label={`${label} (0 to ${max})`}
        className="h-9 w-full rounded-lg border border-slate-200 px-1 text-center text-[13px] tabular-nums text-slate-800 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
      />
    </label>
  )

  return (
    <div className="space-y-3">
      <label className="block">
        <span className="mb-1 block text-[11.5px] font-semibold text-slate-600">HEX</span>
        <input
          value={value("hex")}
          onFocus={() => { setEditing("hex"); setDraft({ hex: shown.hex }) }}
          onBlur={() => setEditing(null)}
          onChange={(e) => edit("hex", e.target.value.slice(0, 7))}
          spellCheck={false}
          aria-invalid={hexBad}
          className={cn("h-10 w-full rounded-xl border px-3 text-[14px] font-semibold uppercase tabular-nums tracking-wide focus:outline-none focus:ring-2",
            hexBad ? "border-red-300 focus:ring-red-200" : "border-slate-200 focus:border-brand focus:ring-brand/20")}
        />
        {hexBad && <span className="mt-1 block text-[11px] text-red-600">Use 6 characters, like #00A3E0.</span>}
      </label>
      <div>
        <span className="mb-1 block text-[11.5px] font-semibold text-slate-600">RGB</span>
        <div className="flex gap-1.5">{box("r", "R", 255)}{box("g", "G", 255)}{box("b", "B", 255)}</div>
      </div>
      <div>
        <span className="mb-1 block text-[11.5px] font-semibold text-slate-600">
          CMYK <span className="font-normal text-slate-400">— a screen guide; your printer&apos;s profile may differ</span>
        </span>
        <div className="flex gap-1.5">{box("c", "C", 100)}{box("m", "M", 100)}{box("y", "Y", 100)}{box("k", "K", 100)}</div>
      </div>
    </div>
  )
}

/** The boxes' text as numbers, or null while any box is empty or out of range. */
function wholeNumbers(texts: string[], max: number): number[] | null {
  const numbers: number[] = []
  for (const text of texts) {
    if (text === "") return null
    const n = Number(text)
    if (!Number.isInteger(n) || n < 0 || n > max) return null
    numbers.push(n)
  }
  return numbers
}

// ── Pick from the page ───────────────────────────────────────────────────────

const LOUPE = 112 // the magnifier's size on screen
const LOUPE_PIXELS = 11 // how many page pixels across it shows

/**
 * The book's page with a crosshair. The page is fetched into a private copy
 * (an object URL), so the browser lets us read its pixels; a magnifier follows
 * the cursor and shows the exact colour under it.
 */
function PagePicker({ pages, onPick }: { pages: PickerPage[]; onPick: (rgb: Rgb, label: string) => void }) {
  const usable = pages.filter((p) => p.src)
  const [index, setIndex] = useState(0)
  const page = usable[index]

  if (!page) {
    return <p className="p-6 text-[13px] text-slate-600">There&apos;s no page picture for this colour. Use the wheel or type a code.</p>
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {usable.length > 1 && (
        <div className="flex flex-wrap gap-1.5 border-b border-slate-900/[0.07] px-5 py-2.5" role="tablist" aria-label="Pages">
          {usable.map((p, k) => (
            <button key={p.sheet} type="button" role="tab" aria-selected={k === index} onClick={() => setIndex(k)}
              className={cn(styles.press, "rounded-full px-3 py-1 text-[12px] font-semibold",
                k === index ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200")}>
              {p.label}
            </button>
          ))}
        </div>
      )}
      {/* Keyed by page, so switching pages starts with a clean slate. */}
      <PageCanvas key={page.sheet} page={page} onPick={onPick} />
    </div>
  )
}

/** One page, fetched into a private copy we can read pixel by pixel, with the crosshair and magnifier. */
function PageCanvas({ page, onPick }: { page: PickerPage; onPick: (rgb: Rgb, label: string) => void }) {
  const [image, setImage] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [hover, setHover] = useState<{ x: number; y: number; rgb: Rgb } | null>(null)
  const pixels = useRef<CanvasRenderingContext2D | null>(null)
  const loupe = useRef<HTMLCanvasElement>(null)
  const shownImage = useRef<HTMLImageElement>(null)

  // Fetch the page into a private copy and paint it onto a hidden canvas we can read.
  useEffect(() => {
    if (!page.src) return
    let cancelled = false
    let objectUrl: string | null = null
    fetch(page.src, { cache: "no-store" })
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status))
        return response.blob()
      })
      .then((blob) => {
        if (cancelled) return
        objectUrl = URL.createObjectURL(blob)
        const img = new Image()
        img.onload = () => {
          if (cancelled) return
          const canvas = document.createElement("canvas")
          canvas.width = img.naturalWidth
          canvas.height = img.naturalHeight
          const context = canvas.getContext("2d", { willReadFrequently: true })
          context?.drawImage(img, 0, 0)
          pixels.current = context
          setImage(objectUrl)
        }
        img.onerror = () => !cancelled && setFailed(true)
        img.src = objectUrl
      })
      .catch(() => !cancelled && setFailed(true))
    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [page.src])

  /** The page pixel under the cursor, and where the cursor sits on screen. */
  function readAt(clientX: number, clientY: number) {
    const shown = shownImage.current
    const context = pixels.current
    if (!shown || !context) return null
    const box = shown.getBoundingClientRect()
    const x = Math.floor(((clientX - box.left) / box.width) * context.canvas.width)
    const y = Math.floor(((clientY - box.top) / box.height) * context.canvas.height)
    if (x < 0 || y < 0 || x >= context.canvas.width || y >= context.canvas.height) return null
    const [r, g, b] = context.getImageData(x, y, 1, 1).data
    return { pageX: x, pageY: y, screenX: clientX - box.left, screenY: clientY - box.top, rgb: { r, g, b } }
  }

  function onMove(e: PointerEvent<HTMLImageElement>) {
    const spot = readAt(e.clientX, e.clientY)
    if (!spot) return setHover(null)
    setHover({ x: spot.screenX, y: spot.screenY, rgb: spot.rgb })
    drawLoupe(spot.pageX, spot.pageY)
  }

  function drawLoupe(pageX: number, pageY: number) {
    const target = loupe.current?.getContext("2d")
    const source = pixels.current?.canvas
    if (!target || !source) return
    const half = Math.floor(LOUPE_PIXELS / 2)
    target.imageSmoothingEnabled = false
    target.clearRect(0, 0, LOUPE, LOUPE)
    target.drawImage(source, pageX - half, pageY - half, LOUPE_PIXELS, LOUPE_PIXELS, 0, 0, LOUPE, LOUPE)
    // The one pixel that will be taken, outlined.
    const cell = LOUPE / LOUPE_PIXELS
    target.strokeStyle = "#fff"
    target.lineWidth = 2
    target.strokeRect(half * cell, half * cell, cell, cell)
  }

  function onClick(e: PointerEvent<HTMLImageElement>) {
    const spot = readAt(e.clientX, e.clientY)
    if (spot) onPick(spot.rgb, page.label)
  }

  return (
      <div className="relative grid min-h-[300px] flex-1 place-items-center overflow-auto bg-slate-100 p-4">
        {failed ? (
          <p className="max-w-[44ch] text-center text-[13px] text-slate-600">
            This page couldn&apos;t be opened for picking. Go back and use the wheel or type the code.
          </p>
        ) : !image ? (
          <p className="text-[13px] text-slate-500">Opening the page…</p>
        ) : (
          <div className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element -- a private copy of the page, read pixel by pixel */}
            <img
              ref={shownImage}
              src={image}
              alt={page.label}
              draggable={false}
              onPointerMove={onMove}
              onPointerLeave={() => setHover(null)}
              onPointerUp={onClick}
              className="block max-h-[68vh] max-w-full cursor-crosshair select-none rounded-md shadow-lg"
            />
            {/* Always mounted (hidden until the cursor is on the page) so the first move can draw into it. */}
            <div aria-hidden className="pointer-events-none absolute z-10 flex flex-col items-center gap-1"
              style={{ left: (hover?.x ?? 0) + 18, top: (hover?.y ?? 0) + 18, visibility: hover ? "visible" : "hidden" }}>
              <canvas ref={loupe} width={LOUPE} height={LOUPE}
                className="rounded-full border-[3px] border-white bg-white shadow-[0_6px_20px_rgb(0_0_0/0.35)]" />
              {hover && (
                <span className="rounded-full px-2.5 py-1 text-[12px] font-semibold tabular-nums shadow"
                  style={{ background: rgbToHex(hover.rgb), color: inkOn(rgbToHex(hover.rgb)) }}>
                  {rgbToHex(hover.rgb)}
                </span>
              )}
            </div>
          </div>
        )}
      </div>
  )
}
