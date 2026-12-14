/**
 * The small drawing on each option card: what the option looks like, in a
 * 120 × 64 sketch, so the PM sees it before choosing (no words needed).
 *
 * Plain SVG, no images. Colours are the studio's own (ink, lines, the app's
 * brand), never the report's, so the drawings read the same for every company.
 * Plan: Centriton/.claude/plans/digital-report-design-studio.md
 */

import type { ReactNode } from "react"

import type { DesignPartKey } from "@/lib/api/digitalReport"

import styles from "./studio.module.css"

const INK = "#0f172a"
const LINE = "#cbd5e1"
const SOFT = "#e2e8f0"
const BRAND = "#4040c8"
const WARM = "#f2a541"

/** A few grey text lines from (x, y), each `width` long. */
function TextLines({ x, y, widths, gap = 6, colour = LINE }: { x: number; y: number; widths: number[]; gap?: number; colour?: string }) {
  return (
    <>
      {widths.map((width, index) => (
        <rect key={index} x={x} y={y + index * gap} width={width} height={2.6} rx={1.3} fill={colour} />
      ))}
    </>
  )
}

/** The sketch frame every drawing sits in. */
function Sketch({ children, background = "#f8fafc" }: { children: ReactNode; background?: string }) {
  return (
    <svg viewBox="0 0 120 64" className="h-full w-full" aria-hidden focusable="false">
      <rect width="120" height="64" fill={background} />
      {children}
    </svg>
  )
}

/** "Aa" in a family, with two lines of text under it. */
function FontSample({ family, weight = 700, italic = false, tracking = 0, colour = INK }: {
  family: string; weight?: number; italic?: boolean; tracking?: number; colour?: string
}) {
  return (
    <Sketch>
      <text x="14" y="38" fontFamily={family} fontWeight={weight} fontStyle={italic ? "italic" : "normal"}
            fontSize="28" letterSpacing={tracking} fill={colour}>Aa</text>
      <TextLines x={66} y={22} widths={[40, 34, 38, 22]} />
    </Sketch>
  )
}

/** Fonts: each pair's feel, with system fonts close to it. */
function fontsVisual(option: string): ReactNode {
  if (option === "classic") return <FontSample family="Georgia, 'Times New Roman', serif" />
  if (option === "editorial") return <FontSample family="Georgia, serif" weight={600} italic />
  if (option === "modern") return <FontSample family="system-ui, -apple-system, 'Segoe UI', sans-serif" tracking={-1.6} />
  if (option === "technical") return <FontSample family="ui-monospace, 'SF Mono', Menlo, monospace" weight={600} tracking={-0.5} />
  if (option === "expressive") return <FontSample family="Georgia, serif" weight={800} tracking={-0.5} colour={BRAND} />
  if (option === "geometric") return <FontSample family="Avenir, 'Century Gothic', 'Trebuchet MS', sans-serif" weight={700} tracking={-1} />
  return (
    <Sketch>
      <text x="14" y="38" fontFamily="system-ui, sans-serif" fontWeight={700} fontSize="28" fill={INK}>Aa</text>
      <circle cx="56" cy="20" r="4" fill={BRAND} />
      <TextLines x={66} y={22} widths={[40, 34, 38, 22]} />
    </Sketch>
  )
}

/** Headings: the title's size next to the same text. */
function headingsVisual(option: string): ReactNode {
  const height = option === "modest" ? 6 : option === "dramatic" ? 18 : 11
  const width = option === "modest" ? 52 : option === "dramatic" ? 96 : 76
  return (
    <Sketch>
      <rect x="12" y="10" width={width} height={height} rx="2" fill={INK} />
      <TextLines x={12} y={16 + height} widths={[96, 88, 70]} />
    </Sketch>
  )
}

/** Colour: a small page in each mode. */
function colourVisual(option: string): ReactNode {
  if (option === "dark") {
    return (
      <Sketch background="#111827">
        <rect x="12" y="12" width="46" height="7" rx="2" fill="#f8fafc" />
        <TextLines x={12} y={26} widths={[90, 84, 60]} colour="#475569" />
        <rect x="12" y="46" width="26" height="8" rx="4" fill={WARM} />
      </Sketch>
    )
  }
  if (option === "light") {
    return (
      <Sketch background="#ffffff">
        <rect x="12" y="10" width="3" height="16" rx="1.5" fill={BRAND} />
        <rect x="20" y="12" width="46" height="7" rx="2" fill={INK} />
        <TextLines x={20} y={26} widths={[82, 76, 54]} />
        <rect x="20" y="46" width="26" height="8" rx="4" fill={BRAND} />
      </Sketch>
    )
  }
  return (
    <Sketch background="#ffffff">
      <rect width="120" height="34" fill={BRAND} />
      <rect x="12" y="12" width="46" height="7" rx="2" fill="#ffffff" />
      <rect x="12" y="23" width="30" height="3" rx="1.5" fill="#c7c7f1" />
      <TextLines x={12} y={42} widths={[90, 70]} />
    </Sketch>
  )
}

/** Shape: a card and a button with the option's corners. */
function shapeVisual(option: string): ReactNode {
  const card = option === "sharp" ? 1 : option === "round" ? 14 : 7
  const button = option === "sharp" ? 1 : 8
  return (
    <Sketch>
      <rect x="12" y="10" width="62" height="44" rx={card} fill="#ffffff" stroke={LINE} />
      <rect x="20" y="20" width="30" height="5" rx="1.5" fill={INK} />
      <TextLines x={20} y={31} widths={[44, 36]} />
      <rect x="80" y="38" width="28" height="16" rx={button} fill={BRAND} />
    </Sketch>
  )
}

/** Spacing: the same three blocks, closer or further apart. */
function spacingVisual(option: string): ReactNode {
  const gap = option === "compact" ? 4 : option === "airy" ? 12 : 8
  const inset = option === "compact" ? 8 : option === "airy" ? 22 : 14
  return (
    <Sketch>
      <rect x={inset} y={10} width={120 - inset * 2} height={10} rx="2" fill={SOFT} />
      <rect x={inset} y={10 + 10 + gap} width={120 - inset * 2} height={10} rx="2" fill={SOFT} />
      <rect x={inset} y={10 + 20 + gap * 2} width={(120 - inset * 2) * 0.7} height={10} rx="2" fill={SOFT} />
    </Sketch>
  )
}

/** Accent: the one detail before every heading. */
function accentVisual(option: string): ReactNode {
  let detail: ReactNode = null
  let titleX = 14
  if (option === "index") {
    detail = <text x="14" y="17" fontFamily="system-ui, sans-serif" fontWeight={700} fontSize="8" letterSpacing="1.5" fill={BRAND}>01</text>
  } else if (option === "rule") {
    detail = <rect x="14" y="20" width="3" height="20" rx="1" fill={BRAND} />
    titleX = 22
  } else if (option === "band") {
    detail = <rect x="14" y="11" width="18" height="5" fill={BRAND} />
  }
  return (
    <Sketch>
      {detail}
      <rect x={titleX} y="22" width="60" height="8" rx="2" fill={INK} />
      <TextLines x={titleX} y={36} widths={[80, 72]} />
    </Sketch>
  )
}

/** Cover: where the title sits on the first screen. */
function coverVisual(option: string): ReactNode {
  const ground = "#1e2a5a"
  if (option === "centred") {
    return (
      <Sketch background={ground}>
        <rect x="30" y="22" width="60" height="8" rx="2" fill="#ffffff" />
        <rect x="40" y="34" width="40" height="5" rx="2" fill="#ffffff" opacity="0.7" />
        <rect x="48" y="45" width="24" height="7" rx="3.5" fill={WARM} />
      </Sketch>
    )
  }
  if (option === "split") {
    return (
      <Sketch background={ground}>
        <rect x="10" y="26" width="46" height="8" rx="2" fill="#ffffff" />
        <rect x="10" y="38" width="32" height="5" rx="2" fill="#ffffff" opacity="0.7" />
        {[14, 28, 42].map((y) => (
          <g key={y}>
            <rect x="72" y={y} width="30" height="6" rx="1.5" fill={WARM} />
            <rect x="72" y={y + 8} width="20" height="2" rx="1" fill="#94a3b8" />
          </g>
        ))}
      </Sketch>
    )
  }
  if (option === "year") {
    return (
      <Sketch background={ground}>
        <text x="10" y="38" fontFamily="system-ui, sans-serif" fontWeight={800} fontSize="30" letterSpacing="-1.5" fill={WARM}>2025</text>
        <rect x="10" y="46" width="52" height="6" rx="2" fill="#ffffff" />
      </Sketch>
    )
  }
  return (
    <Sketch background={ground}>
      <text x="62" y="34" fontFamily="system-ui, sans-serif" fontWeight={800} fontSize="26" fill="none" stroke="#ffffff" strokeOpacity="0.35" strokeWidth="0.8">2025</text>
      <rect x="10" y="38" width="54" height="8" rx="2" fill="#ffffff" />
      <rect x="10" y="50" width="22" height="6" rx="3" fill={WARM} />
    </Sketch>
  )
}

/** Chapter opener: the first screen of a chapter. */
function openerVisual(option: string): ReactNode {
  const ground = "#1e2a5a"
  if (option === "quiet") {
    return (
      <Sketch background="#eef2f7">
        <text x="12" y="18" fontFamily="system-ui, sans-serif" fontWeight={700} fontSize="7" letterSpacing="1.2" fill={BRAND}>01</text>
        <rect x="12" y="24" width="58" height="8" rx="2" fill={INK} />
        <rect x="12" y="42" width="96" height="1" fill={LINE} />
      </Sketch>
    )
  }
  if (option === "split") {
    return (
      <Sketch background={ground}>
        <rect x="60" width="60" height="64" fill="#2c3b7a" />
        <circle cx="90" cy="26" r="9" fill={WARM} />
        <path d="M60 48 Q75 40 90 46 T120 44 V64 H60 Z" fill="#3a8f86" opacity="0.8" />
        <rect x="10" y="34" width="40" height="7" rx="2" fill="#ffffff" />
        <rect x="10" y="45" width="26" height="4" rx="2" fill="#ffffff" opacity="0.6" />
      </Sketch>
    )
  }
  if (option === "centred") {
    return (
      <Sketch background={ground}>
        <text x="44" y="42" fontFamily="system-ui, sans-serif" fontWeight={800} fontSize="30" fill="none" stroke="#ffffff" strokeOpacity="0.3" strokeWidth="0.8">01</text>
        <rect x="32" y="27" width="56" height="8" rx="2" fill="#ffffff" />
      </Sketch>
    )
  }
  return (
    <Sketch background={ground}>
      <text x="70" y="34" fontFamily="system-ui, sans-serif" fontWeight={800} fontSize="30" fill="none" stroke="#ffffff" strokeOpacity="0.4" strokeWidth="0.8">01</text>
      <rect x="10" y="42" width="54" height="8" rx="2" fill="#ffffff" />
    </Sketch>
  )
}

/** Navigation: how readers move between chapters. */
function navigationVisual(option: string): ReactNode {
  if (option === "bar") {
    return (
      <Sketch>
        <rect width="120" height="14" fill="#ffffff" />
        <rect x="8" y="5" width="12" height="4" rx="2" fill={INK} />
        {[34, 52, 70, 88].map((x, index) => (
          <rect key={x} x={x} y="5.5" width="14" height="3" rx="1.5" fill={index === 1 ? BRAND : LINE} />
        ))}
        <TextLines x={12} y={26} widths={[70, 90, 80, 50]} />
      </Sketch>
    )
  }
  if (option === "index") {
    return (
      <Sketch>
        <TextLines x={12} y={14} widths={[70, 80, 74, 60, 40]} />
        <rect x="98" y="10" width="14" height="44" rx="5" fill="#ffffff" stroke={SOFT} />
        {["01", "02", "03", "04"].map((label, index) => (
          <text key={label} x="101" y={20 + index * 10} fontFamily="system-ui, sans-serif" fontWeight={700} fontSize="6"
                fill={index === 1 ? BRAND : "#94a3b8"}>{label}</text>
        ))}
      </Sketch>
    )
  }
  return (
    <Sketch>
      <rect x="86" y="6" width="26" height="9" rx="4.5" fill="#ffffff" stroke={LINE} />
      <TextLines x={12} y={22} widths={[70, 80, 74, 50]} />
      <rect x="106" y="22" width="7" height="30" rx="3.5" fill="#ffffff" stroke={SOFT} />
      {[27, 34, 41, 48].map((y, index) => (
        <circle key={y} cx="109.5" cy={y} r="1.6" fill={index === 1 ? BRAND : LINE} />
      ))}
    </Sketch>
  )
}

/** Motion: still, smooth, or deep. The lines drift while the card is hovered. */
function motionVisual(option: string): ReactNode {
  if (option === "calm") {
    return (
      <Sketch>
        <rect x="14" y="20" width="44" height="24" rx="4" fill={SOFT} />
        <path d="M68 32 H106" stroke={LINE} strokeWidth="2" strokeLinecap="round" />
      </Sketch>
    )
  }
  if (option === "cinematic") {
    return (
      <Sketch background="#0f172a">
        <rect x="10" y="30" width="100" height="26" rx="3" fill="#1e293b" />
        <rect x="24" y="18" width="72" height="26" rx="3" fill="#334155" />
        <g className={styles.wave}>
          <rect x="38" y="8" width="44" height="22" rx="3" fill={WARM} />
        </g>
      </Sketch>
    )
  }
  return (
    <Sketch>
      <rect x="14" y="20" width="44" height="24" rx="4" fill={SOFT} />
      <g className={styles.wave}>
        <path d="M66 26 C76 20, 84 32, 94 26 S108 22, 108 22" fill="none" stroke={BRAND} strokeWidth="2" strokeLinecap="round" />
        <path d="M66 38 C76 32, 84 44, 94 38" fill="none" stroke={LINE} strokeWidth="2" strokeLinecap="round" />
      </g>
    </Sketch>
  )
}

/** Figures: three numbers in each style. */
function figuresVisual(option: string): ReactNode {
  const boxes = [10, 46, 82]
  return (
    <Sketch>
      {boxes.map((x) => {
        if (option === "ledger") {
          return (
            <g key={x}>
              <rect x={x} y="18" width="28" height="1.6" fill={INK} />
              <rect x={x} y="24" width="20" height="8" rx="1.5" fill={BRAND} />
              <rect x={x} y="36" width="24" height="2.4" rx="1.2" fill={LINE} />
            </g>
          )
        }
        const tiles = option === "tiles"
        return (
          <g key={x}>
            <rect x={x} y="14" width="28" height="36" rx="4"
                  fill={tiles ? BRAND : option === "outline" ? "#ffffff" : SOFT}
                  stroke={option === "outline" ? "#94a3b8" : "none"} />
            <rect x={x + 5} y="22" width="16" height="7" rx="1.5" fill={tiles ? "#ffffff" : BRAND} />
            <rect x={x + 5} y="34" width="18" height="2.4" rx="1.2" fill={tiles ? "#c7c7f1" : LINE} />
          </g>
        )
      })}
    </Sketch>
  )
}

/** Tables: four rows in each style. */
function tablesVisual(option: string): ReactNode {
  const rows = [22, 31, 40, 49]
  return (
    <Sketch background="#ffffff">
      {option === "minimal" ? (
        <text x="12" y="15" fontFamily="system-ui, sans-serif" fontWeight={700} fontSize="5.5" letterSpacing="1" fill="#64748b">ITEM   2025   2024</text>
      ) : (
        <rect x="12" y="11" width="96" height="5" rx="1" fill="#64748b" />
      )}
      <rect x="12" y="18" width="96" height={option === "minimal" ? 0.6 : 1.4} fill={INK} />
      {rows.map((y, index) => (
        <g key={y}>
          {option === "zebra" && index % 2 === 1 && <rect x="12" y={y - 3.5} width="96" height="9" fill="#eef2ff" />}
          <rect x="14" y={y} width="34" height="2.4" rx="1.2" fill={LINE} />
          <rect x="70" y={y} width="14" height="2.4" rx="1.2" fill="#94a3b8" />
          <rect x="90" y={y} width="14" height="2.4" rx="1.2" fill="#94a3b8" />
          {option === "lined" && <rect x="12" y={y + 5} width="96" height="0.6" fill={LINE} />}
        </g>
      ))}
    </Sketch>
  )
}

const DRAWERS: Record<DesignPartKey, (option: string) => ReactNode> = {
  fonts: fontsVisual,
  headings: headingsVisual,
  colour: colourVisual,
  shape: shapeVisual,
  spacing: spacingVisual,
  accent: accentVisual,
  cover: coverVisual,
  opener: openerVisual,
  navigation: navigationVisual,
  motion: motionVisual,
  figures: figuresVisual,
  tables: tablesVisual,
}

/**
 * The drawing for one option of one part.
 *
 * @param part the design part
 * @param option the option's key (an unknown key gets the part's default drawing)
 */
export function OptionVisual({ part, option }: { part: DesignPartKey; option: string }) {
  return <>{DRAWERS[part](option)}</>
}
