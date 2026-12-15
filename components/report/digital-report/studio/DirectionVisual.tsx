/**
 * The preview on a style direction's card: a tiny website drawn from the
 * direction's own choices (colour mode, kind of font, heading style, corners,
 * home page structure), so each card looks like a small version of the style.
 *
 * Plain SVG. Colours are stand-ins for each colour mode, not the company's
 * brand: the card shows the STYLE, the website shows the brand.
 * Plan: Centriton/.claude/plans/digital-report-more-designs.md (palette and
 * surface: digital-report-design-variety.md)
 */

import type { ReactNode } from "react"

import type { SiteDesign } from "@/lib/api/digitalReport"

/** Stand-in colours for each colour mode. */
interface Palette {
  page: string
  ground: string
  onGround: string
  ink: string
  line: string
  accent: string
  tile: string
}

const PALETTES: Record<string, Palette> = {
  rich: { page: "#f5f6fa", ground: "#1e2a5a", onGround: "#ffffff", ink: "#0f172a", line: "#d5d9e6", accent: "#f2a541", tile: "#26357a" },
  light: { page: "#ffffff", ground: "#eceefb", onGround: "#0f172a", ink: "#0f172a", line: "#e2e5ef", accent: "#4040c8", tile: "#eceefb" },
  dark: { page: "#111827", ground: "#0b1020", onGround: "#f8fafc", ink: "#f1f5f9", line: "#273349", accent: "#f2a541", tile: "#1c2742" },
  mono: { page: "#fafaff", ground: "#3a3ab0", onGround: "#ffffff", ink: "#14143a", line: "#dcdcf3", accent: "#9c9ce4", tile: "#26268a" },
  paper: { page: "#f6f1e7", ground: "#e7dfd0", onGround: "#1f1a14", ink: "#1f1a14", line: "#dcd2bf", accent: "#4040c8", tile: "#ece4d5" },
}

/**
 * The stand-in colours rearranged by the style's palette (2026-12-15): a strong
 * background changes on rich and monochrome pages, only the accent on pale ones.
 */
function arrangedPalette(base: Palette, colour: string, arrangement: string): Palette {
  const strongGround = colour === "rich" || colour === "mono"
  if (arrangement === "swapped") {
    return strongGround ? { ...base, ground: "#1f5f55", tile: "#267567" } : { ...base, accent: "#2e8b7a" }
  }
  if (arrangement === "muted") {
    return strongGround ? { ...base, ground: "#4a5068", tile: "#5a6180", accent: "#c9a979" } : { ...base, accent: "#7a7aa8" }
  }
  if (arrangement === "deep") {
    return strongGround ? { ...base, ground: "#121a3d", tile: "#1a2452", accent: "#c98a2a" } : { ...base, accent: "#262680" }
  }
  return base
}

/** The page background's texture under the home sketch (grid lines or a soft glow). */
function surfaceSketch(surface: string, palette: Palette): ReactNode {
  if (surface === "grid") {
    return [56, 66, 76, 86].map((y) => <rect key={y} x="0" y={y} width="160" height="0.5" fill={palette.line} />)
  }
  if (surface === "wash") return <circle cx="152" cy="92" r="34" fill={palette.accent} opacity="0.16" />
  return null
}

/** A system font close to each font option, for the tiny title. */
const FAMILIES: Record<string, string> = {
  classic: "Georgia, serif",
  editorial: "Georgia, serif",
  contrast: "Didot, 'Bodoni 72', Georgia, serif",
  expressive: "Georgia, serif",
  slab: "Rockwell, 'Courier New', serif",
  typewriter: "ui-monospace, 'Courier New', monospace",
  condensed: "'Arial Narrow', 'Helvetica Neue', sans-serif",
}
const SANS = "system-ui, -apple-system, 'Segoe UI', sans-serif"

/** The corner radius of each shape option. */
function radiusFor(shape: string): number {
  if (shape === "sharp") return 0.8
  if (shape === "round") return 7
  return 3.5
}

/** The home page structure under the tiny cover. */
function homeSketch(design: SiteDesign, palette: Palette, radius: number): ReactNode {
  const top = 52
  if (design.home === "story") {
    return (
      <>
        <rect y={top - 2} width="160" height="42" fill={palette.tile} />
        <text x="10" y={top + 20} fontFamily={SANS} fontWeight={800} fontSize="17" fill="none" stroke={palette.onGround === "#ffffff" || palette.onGround === "#f8fafc" ? "#ffffff" : palette.ink} strokeOpacity="0.35" strokeWidth="0.7">01</text>
        <rect x="10" y={top + 26} width="64" height="6" rx="1.5" fill={design.colour === "light" || design.colour === "paper" ? palette.ink : "#ffffff"} />
      </>
    )
  }
  if (design.home === "figures") {
    return (
      <>
        <rect x="8" y={top} width="62" height="34" rx={radius} fill={palette.ground} />
        <rect x="14" y={top + 20} width="32" height="7" rx="1" fill={palette.accent} />
        {[[74, top], [116, top], [74, top + 18], [116, top + 18]].map(([x, y]) => (
          <g key={`${x}-${y}`}>
            <rect x={x} y={y} width="38" height="16" rx={radius} fill={palette.page} stroke={palette.line} />
            <rect x={x + 5} y={y + 5} width="18" height="4" rx="1" fill={palette.accent} />
          </g>
        ))}
      </>
    )
  }
  if (design.home === "index" || design.contents === "list" || design.contents === "bigtype") {
    const rows = [top + 2, top + 13, top + 24]
    return (
      <>
        {rows.map((y, index) => (
          <g key={y}>
            <rect x="10" y={y} width="140" height="0.7" fill={palette.line} />
            <text x="10" y={y + 9} fontFamily={SANS} fontWeight={700} fontSize="5.5" fill={palette.accent}>{`0${index + 1}`}</text>
            <rect x="24" y={y + 4} width={[70, 92, 58][index]} height={design.contents === "bigtype" ? 6.5 : 4.5} rx="1" fill={palette.ink} />
          </g>
        ))}
      </>
    )
  }
  const tiles = design.contents === "tiles"
  return (
    <>
      {[8, 58, 108].map((x) => (
        <g key={x}>
          <rect x={x} y={top} width="44" height="32" rx={radius} fill={tiles ? palette.tile : palette.ground} />
          {tiles
            ? <text x={x + 5} y={top + 13} fontFamily={SANS} fontWeight={800} fontSize="9" fill={palette.accent}>0{(x - 8) / 50 + 1}</text>
            : <circle cx={x + 32} cy={top + 11} r="6" fill={palette.accent} opacity="0.9" />}
          <rect x={x + 5} y={top + 23} width="24" height="3.5" rx="1" fill={palette.onGround} opacity="0.9" />
        </g>
      ))}
    </>
  )
}

/**
 * The tiny website for one style.
 *
 * @param design the direction's full design
 */
export function DirectionVisual({ design }: { design: SiteDesign }) {
  const palette = arrangedPalette(PALETTES[design.colour] ?? PALETTES.rich, design.colour, design.palette)
  const family = FAMILIES[design.fonts] ?? SANS
  const radius = radiusFor(design.shape)
  const caps = design.titles === "caps"
  const light = design.titles === "light"
  const centred = design.cover === "centred"
  const title = caps ? "ANNUAL REPORT" : "Annual Report"
  return (
    <svg viewBox="0 0 160 92" className="h-full w-full" aria-hidden focusable="false">
      <rect width="160" height="92" fill={palette.page} />
      <rect width="160" height="46" fill={palette.ground} />
      {design.cover === "year" && (
        <text x="10" y="28" fontFamily={family} fontWeight={800} fontSize="22" letterSpacing="-1" fill={palette.accent}>2025</text>
      )}
      <text
        x={centred ? 80 : 10}
        y={design.cover === "year" ? 39 : 27}
        textAnchor={centred ? "middle" : "start"}
        fontFamily={family}
        fontWeight={light ? 400 : 700}
        fontSize={design.cover === "year" ? 8 : design.cover === "split" ? 11 : caps ? 11.5 : 14}
        letterSpacing={caps ? 1.1 : -0.3}
        fill={palette.onGround}
        style={design.titles === "smallcaps" ? { fontVariantCaps: "all-small-caps" } : undefined}
      >
        {title}
      </text>
      {design.cover !== "year" && (
        <rect x={centred ? 68 : 10} y="33" width="24" height="6" rx={design.shape === "sharp" ? 1 : 3} fill={palette.accent} />
      )}
      {design.cover === "split" && [12, 22, 32].map((y) => (
        <rect key={y} x="118" y={y} width="32" height="5" rx="1" fill={palette.accent} opacity="0.95" />
      ))}
      {surfaceSketch(design.surface, palette)}
      {homeSketch(design, palette, radius)}
    </svg>
  )
}
