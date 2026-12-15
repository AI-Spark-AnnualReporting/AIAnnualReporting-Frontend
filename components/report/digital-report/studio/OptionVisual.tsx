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
  if (option === "slab") return <FontSample family="Rockwell, 'Roboto Slab', 'Courier New', serif" weight={700} />
  if (option === "condensed") return <FontSample family="'Arial Narrow', 'Helvetica Neue Condensed', 'Roboto Condensed', sans-serif" weight={700} tracking={-0.4} />
  if (option === "contrast") return <FontSample family="Didot, 'Bodoni 72', 'Playfair Display', Georgia, serif" weight={700} />
  if (option === "rounded") return <FontSample family="'Arial Rounded MT Bold', 'Nunito', 'Trebuchet MS', sans-serif" weight={700} />
  if (option === "typewriter") return <FontSample family="ui-monospace, 'Courier New', monospace" weight={700} tracking={-1.4} />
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
  if (option === "mono") {
    return (
      <Sketch background="#ffffff">
        <rect width="120" height="30" fill={BRAND} />
        <rect x="12" y="11" width="44" height="7" rx="2" fill="#ffffff" />
        <rect x="12" y="38" width="30" height="16" rx="3" fill="#2a2a8a" />
        <rect x="46" y="38" width="30" height="16" rx="3" fill="#8f8fdc" />
        <rect x="80" y="38" width="28" height="16" rx="3" fill="#d4d4f3" />
      </Sketch>
    )
  }
  if (option === "paper") {
    return (
      <Sketch background="#f6f1e7">
        <rect x="12" y="12" width="50" height="7" rx="1" fill="#1f1a14" />
        <TextLines x={12} y={26} widths={[92, 86, 64]} colour="#cfc4ae" />
        <rect x="12" y="46" width="22" height="3" fill={BRAND} />
      </Sketch>
    )
  }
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
  } else if (option === "dot") {
    detail = <circle cx="17" cy="26" r="3" fill={BRAND} />
    titleX = 24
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
  if (option === "panel") {
    return (
      <Sketch background={ground}>
        <circle cx="96" cy="20" r="12" fill={WARM} opacity="0.85" />
        <rect x="8" y="22" width="64" height="34" rx="5" fill="#33407a" opacity="0.95" stroke="#4b5a9a" />
        <rect x="14" y="30" width="46" height="6" rx="1.5" fill="#ffffff" />
        <rect x="14" y="44" width="20" height="6" rx="3" fill={WARM} />
      </Sketch>
    )
  }
  if (option === "minimal") {
    return (
      <Sketch background={ground}>
        <rect x="10" y="18" width="22" height="1.5" fill="#ffffff" />
        <rect x="10" y="24" width="78" height="11" rx="1.5" fill="#ffffff" />
        <rect x="10" y="39" width="56" height="11" rx="1.5" fill="#ffffff" />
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
  if (option === "band") {
    return (
      <Sketch background={ground}>
        <circle cx="86" cy="18" r="9" fill={WARM} />
        <rect y="34" width="120" height="20" fill="#33407a" />
        <rect x="10" y="40" width="52" height="7" rx="1.5" fill="#ffffff" />
      </Sketch>
    )
  }
  if (option === "index") {
    return (
      <Sketch background={ground}>
        <text x="8" y="52" fontFamily="system-ui, sans-serif" fontWeight={800} fontSize="30" fill={WARM}>01</text>
        <rect x="58" y="34" width="52" height="7" rx="1.5" fill="#ffffff" />
        <rect x="58" y="45" width="34" height="5" rx="1.5" fill="#ffffff" opacity="0.6" />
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
  if (option === "minimal") {
    return (
      <Sketch>
        <rect x="92" y="6" width="20" height="9" rx="4.5" fill="#ffffff" stroke={LINE} />
        <rect x="97" y="9.5" width="10" height="1.2" fill={INK} />
        <TextLines x={12} y={24} widths={[70, 80, 74, 50]} />
      </Sketch>
    )
  }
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
  if (option === "boxed") {
    return (
      <Sketch background="#ffffff">
        <rect x="12" y="8" width="96" height="10" rx="2" fill="#1e2a5a" />
        <rect x="16" y="11.5" width="30" height="3" rx="1" fill="#ffffff" />
        <rect x="70" y="11.5" width="14" height="3" rx="1" fill={WARM} />
        <rect x="90" y="11.5" width="14" height="3" rx="1" fill="#ffffff" />
        {rows.map((y, index) => (
          <g key={y}>
            {index % 2 === 1 && <rect x="12" y={y - 3.5} width="96" height="9" fill="#f1f3fa" />}
            <rect x="16" y={y} width="34" height="2.4" rx="1.2" fill={LINE} />
            <rect x="70" y={y} width="14" height="2.4" rx="1.2" fill="#94a3b8" />
            <rect x="90" y={y} width="14" height="2.4" rx="1.2" fill="#94a3b8" />
          </g>
        ))}
      </Sketch>
    )
  }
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

/** Heading style: the same title set four ways. */
function titlesVisual(option: string): ReactNode {
  const text = option === "caps" ? "ANNUAL" : option === "smallcaps" ? "Annual" : "Annual"
  return (
    <Sketch>
      <text x="12" y="34" fontFamily="Georgia, serif" fontSize={option === "caps" ? 17 : 21}
            fontWeight={option === "light" ? 400 : 700} letterSpacing={option === "caps" ? 2.4 : option === "smallcaps" ? 1.2 : -0.4}
            fill={INK} style={option === "smallcaps" ? { fontVariantCaps: "all-small-caps" } : undefined}>{text}</text>
      <TextLines x={12} y={44} widths={[92, 70]} />
    </Sketch>
  )
}

/** Home page: what follows the cover. */
function homeVisual(option: string): ReactNode {
  const cover = <rect width="120" height="18" fill="#1e2a5a" />
  if (option === "figures") {
    return (
      <Sketch>
        {cover}
        <rect x="8" y="23" width="50" height="35" rx="3" fill="#1e2a5a" />
        <rect x="14" y="44" width="26" height="7" rx="1.5" fill={WARM} />
        {[[62, 23], [91, 23], [62, 42], [91, 42]].map(([x, y]) => (
          <g key={`${x}-${y}`}>
            <rect x={x} y={y} width="25" height="16" rx="2.5" fill="#ffffff" stroke={SOFT} />
            <rect x={x + 4} y={y + 5} width="13" height="4" rx="1" fill={BRAND} />
          </g>
        ))}
      </Sketch>
    )
  }
  if (option === "index") {
    return (
      <Sketch>
        {cover}
        {[25, 34, 43, 52].map((y, index) => (
          <g key={y}>
            <text x="10" y={y + 4} fontFamily="system-ui, sans-serif" fontWeight={700} fontSize="5" fill={BRAND}>{`0${index + 1}`}</text>
            <rect x="24" y={y} width={[60, 72, 48, 66][index]} height="4.5" rx="1" fill={INK} />
            <rect x="10" y={y + 7} width="100" height="0.6" fill={LINE} />
          </g>
        ))}
      </Sketch>
    )
  }
  if (option === "story") {
    return (
      <Sketch>
        {cover}
        <rect y="20" width="120" height="44" fill="#26357a" />
        <text x="10" y="40" fontFamily="system-ui, sans-serif" fontWeight={800} fontSize="15" fill="none" stroke="#ffffff" strokeOpacity="0.4" strokeWidth="0.6">01</text>
        <rect x="10" y="45" width="50" height="7" rx="1.5" fill="#ffffff" />
        <circle cx="94" cy="36" r="9" fill={WARM} />
      </Sketch>
    )
  }
  return (
    <Sketch>
      {cover}
      {[8, 38, 68, 98].map((x) => <rect key={x} x={x} y="23" width="16" height="7" rx="1.5" fill={WARM} opacity="0.9" />)}
      {[8, 46, 84].map((x) => <rect key={x} x={x} y="36" width="30" height="22" rx="3" fill="#1e2a5a" />)}
    </Sketch>
  )
}

/** Chapter list: four chapters in each look. */
function contentsVisual(option: string): ReactNode {
  if (option === "list" || option === "bigtype") {
    const big = option === "bigtype"
    return (
      <Sketch>
        {[10, 26, 42].map((y, index) => (
          <g key={y}>
            <rect x="10" y={y} width="100" height="0.7" fill={LINE} />
            {big ? (
              <>
                <rect x="10" y={y + 3} width="8" height="2.5" rx="1" fill={BRAND} />
                <rect x="10" y={y + 7} width={[78, 92, 60][index]} height="7" rx="1.5" fill={INK} />
              </>
            ) : (
              <>
                <text x="10" y={y + 10} fontFamily="system-ui, sans-serif" fontWeight={700} fontSize="6" fill={BRAND}>{`0${index + 1}`}</text>
                <rect x="26" y={y + 5.5} width={[56, 70, 44][index]} height="5" rx="1" fill={INK} />
              </>
            )}
          </g>
        ))}
      </Sketch>
    )
  }
  if (option === "tiles") {
    return (
      <Sketch>
        {[[8, 6], [62, 6], [8, 35], [62, 35]].map(([x, y], index) => (
          <g key={`${x}-${y}`}>
            <rect x={x} y={y} width="50" height="24" rx="3" fill={["#1e2a5a", "#26357a", "#2c4a6e", "#1b2544"][index]} />
            <text x={x + 5} y={y + 11} fontFamily="system-ui, sans-serif" fontWeight={800} fontSize="8" fill={WARM}>{`0${index + 1}`}</text>
            <rect x={x + 5} y={y + 16} width="26" height="3" rx="1" fill="#ffffff" />
          </g>
        ))}
      </Sketch>
    )
  }
  return (
    <Sketch>
      {[[8, 6], [62, 6], [8, 35], [62, 35]].map(([x, y]) => (
        <g key={`${x}-${y}`}>
          <rect x={x} y={y} width="50" height="24" rx="3" fill="#1e2a5a" />
          <circle cx={x + 36} cy={y + 9} r="5" fill={WARM} />
          <rect x={x + 5} y={y + 16} width="24" height="3" rx="1" fill="#ffffff" />
        </g>
      ))}
    </Sketch>
  )
}

/** Page layout: one page of text in each arrangement. */
function layoutVisual(option: string): ReactNode {
  if (option === "editorial") {
    return (
      <Sketch>
        <rect x="10" y="12" width="26" height="6" rx="1.5" fill={INK} />
        <TextLines x={46} y={12} widths={[62, 58, 62, 50, 60, 40]} gap={7} />
      </Sketch>
    )
  }
  if (option === "magazine") {
    return (
      <Sketch>
        <rect x="38" y="8" width="44" height="6" rx="1.5" fill={INK} />
        <TextLines x={10} y={22} widths={[46, 42, 46, 30]} gap={7} />
        <rect x="59.5" y="22" width="0.6" height="26" fill={LINE} />
        <TextLines x={64} y={22} widths={[46, 44, 40, 46]} gap={7} />
      </Sketch>
    )
  }
  if (option === "bands") {
    return (
      <Sketch background="#ffffff">
        <rect y="0" width="120" height="20" fill="#ffffff" />
        <TextLines x={14} y={7} widths={[80, 64]} />
        <rect y="21" width="120" height="21" fill="#e5e7f7" />
        <TextLines x={14} y={28} widths={[86, 58]} colour="#b9bce6" />
        <rect y="43" width="120" height="21" fill="#1e2a5a" />
        <rect x="14" y="50" width="46" height="6" rx="1.5" fill="#ffffff" />
      </Sketch>
    )
  }
  return (
    <Sketch>
      <rect x="32" y="12" width="56" height="6" rx="1.5" fill={INK} />
      <TextLines x={26} y={24} widths={[68, 62, 68, 50, 64]} gap={7} />
    </Sketch>
  )
}

/** Buttons: the same button four ways. */
function buttonsVisual(option: string): ReactNode {
  const shared = { x: 30, y: 24, width: 60, height: 16 }
  if (option === "text") {
    return (
      <Sketch>
        <rect x="36" y="28" width="40" height="5" rx="1" fill={BRAND} />
        <rect x="36" y="37" width="48" height="1.6" fill={BRAND} />
        <path d="M80 30.5h6m-2.5-2.5 2.5 2.5-2.5 2.5" stroke={BRAND} strokeWidth="1.4" fill="none" />
      </Sketch>
    )
  }
  return (
    <Sketch>
      <rect {...shared} rx={option === "square" ? 2 : 8}
            fill={option === "outline" ? "none" : BRAND} stroke={option === "outline" ? BRAND : "none"} strokeWidth="1.6" />
      <rect x="44" y="30" width="26" height="4" rx="1" fill={option === "outline" ? BRAND : "#ffffff"} />
    </Sketch>
  )
}

/** Header: the bar over the cover. */
function headerVisual(option: string): ReactNode {
  const ground = "#1e2a5a"
  if (option === "capsule") {
    return (
      <Sketch background={ground}>
        <rect x="8" y="6" width="104" height="13" rx="6.5" fill="#ffffff" opacity="0.92" />
        <rect x="13" y="9.5" width="16" height="6" rx="3" fill={INK} opacity="0.85" />
        <rect x="94" y="9.5" width="14" height="6" rx="3" fill="none" stroke={INK} />
        <rect x="10" y="38" width="56" height="8" rx="1.5" fill="#ffffff" />
      </Sketch>
    )
  }
  if (option === "solid") {
    return (
      <Sketch background={ground}>
        <rect width="120" height="17" fill="#ffffff" />
        <rect x="8" y="5.5" width="16" height="6" rx="1.5" fill={INK} opacity="0.85" />
        <rect x="96" y="5.5" width="16" height="6" rx="3" fill="none" stroke={INK} />
        <rect x="10" y="38" width="56" height="8" rx="1.5" fill="#ffffff" />
      </Sketch>
    )
  }
  return (
    <Sketch background={ground}>
      <rect x="8" y="6" width="16" height="7" rx="1.5" fill="#ffffff" />
      {option === "minimal"
        ? <g><rect x="102" y="8" width="10" height="1.4" fill="#ffffff" /><rect x="102" y="11" width="10" height="1.4" fill="#ffffff" /></g>
        : <rect x="94" y="5.5" width="18" height="8" rx="4" fill="none" stroke="#ffffff" />}
      <rect x="10" y="38" width="56" height="8" rx="1.5" fill="#ffffff" />
    </Sketch>
  )
}

/** Up next: the end of a page. */
function nextVisual(option: string): ReactNode {
  if (option === "card") {
    return (
      <Sketch>
        <rect x="10" y="14" width="100" height="36" rx="5" fill="#ffffff" stroke={SOFT} />
        <rect x="18" y="22" width="16" height="3" rx="1" fill="#94a3b8" />
        <rect x="18" y="30" width="54" height="8" rx="1.5" fill={INK} />
        <circle cx="96" cy="32" r="7" fill="none" stroke={WARM} strokeWidth="1.6" />
      </Sketch>
    )
  }
  if (option === "minimal") {
    return (
      <Sketch>
        <rect x="10" y="26" width="100" height="0.8" fill={LINE} />
        <rect x="10" y="33" width="44" height="6" rx="1.5" fill={INK} />
        <circle cx="104" cy="36" r="4.5" fill="none" stroke={WARM} strokeWidth="1.4" />
      </Sketch>
    )
  }
  return (
    <Sketch>
      <rect x="10" y="12" width="16" height="3" rx="1" fill="#94a3b8" />
      <rect x="10" y="22" width="78" height="16" rx="2" fill={INK} />
      <circle cx="102" cy="30" r="11" fill="none" stroke={WARM} strokeWidth="2" />
    </Sketch>
  )
}

/** Dividers: what sits between two blocks. */
function dividersVisual(option: string): ReactNode {
  return (
    <Sketch>
      <TextLines x={14} y={8} widths={[92, 80, 60]} />
      {option === "line" && <rect x="14" y="31.5" width="92" height="0.8" fill="#94a3b8" />}
      {option === "ornament" && [54, 60, 66].map((x) => <circle key={x} cx={x} cy="32" r="1.6" fill={BRAND} />)}
      {option === "numbered" && (
        <text x="14" y="44" fontFamily="system-ui, sans-serif" fontWeight={700} fontSize="5.5" letterSpacing="1" fill={BRAND}>02</text>
      )}
      <TextLines x={14} y={option === "numbered" ? 50 : 42} widths={[88, 70]} />
    </Sketch>
  )
}

// ── Variety parts (2026-12-15, third batch) ────────────────────────────────
// Plan: Centriton/.claude/plans/digital-report-design-variety.md

const TEAL = "#2e8b7a"

/** Text size: the same text, smaller and tighter or larger and looser. */
function readingVisual(option: string): ReactNode {
  const height = option === "compact" ? 2 : option === "large" ? 3.6 : 2.6
  const gap = option === "compact" ? 5 : option === "large" ? 8.5 : 6.5
  const widths = option === "compact" ? [92, 86, 90, 70, 84, 60] : option === "large" ? [92, 84, 88, 56] : [92, 86, 90, 70, 58]
  return (
    <Sketch background="#ffffff">
      <rect x="14" y="9" width="40" height="5" rx="1.5" fill={INK} />
      {widths.map((width, index) => (
        <rect key={index} x={14} y={20 + index * gap} width={width} height={height} rx={height / 2} fill={LINE} />
      ))}
    </Sketch>
  )
}

/** Palette: the brand's colours, as given, swapped, muted or deep. */
function paletteVisual(option: string): ReactNode {
  const sets: Record<string, string[]> = {
    brand: [BRAND, TEAL, WARM],
    swapped: [TEAL, BRAND, WARM],
    muted: ["#6b6b9e", "#5d7f78", "#c9a979"],
    deep: ["#262680", "#1c5a4f", "#b67618"],
  }
  const [lead, second, accent] = sets[option] ?? sets.brand
  return (
    <Sketch background="#ffffff">
      <rect width="120" height="30" fill={lead} />
      <rect x="12" y="11" width="44" height="7" rx="2" fill="#ffffff" />
      <circle cx="96" cy="15" r="7" fill={accent} />
      <circle cx="22" cy="46" r="8" fill={lead} />
      <circle cx="42" cy="46" r="8" fill={second} />
      <circle cx="62" cy="46" r="8" fill={accent} />
      <TextLines x={78} y={41} widths={[30, 22]} />
    </Sketch>
  )
}

/** Surface: the background behind a page card. */
function surfaceVisual(option: string): ReactNode {
  const grain = [[8, 6], [20, 14], [33, 4], [47, 12], [61, 5], [74, 15], [88, 7], [101, 13], [113, 4], [6, 26], [16, 40],
    [9, 55], [24, 58], [104, 28], [112, 41], [99, 56], [111, 59], [40, 60], [58, 61], [77, 59], [90, 61]]
  return (
    <Sketch background={option === "grain" ? "#f3efe8" : "#f8fafc"}>
      {option === "grid" && [10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110].map((x) => (
        <rect key={`v${x}`} x={x} y="0" width="0.6" height="64" fill="#dbe2ea" />
      ))}
      {option === "grid" && [10, 20, 30, 40, 50, 60].map((y) => <rect key={`h${y}`} x="0" y={y} width="120" height="0.6" fill="#dbe2ea" />)}
      {option === "grain" && grain.map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="0.9" fill="#b8ad9c" />)}
      {option === "wash" && <circle cx="112" cy="2" r="40" fill={WARM} opacity="0.22" />}
      {option === "wash" && <circle cx="4" cy="66" r="38" fill={BRAND} opacity="0.14" />}
      <rect x="28" y="14" width="64" height="36" rx="4" fill="#ffffff" stroke={option === "plain" ? LINE : "none"} />
      <rect x="36" y="21" width="30" height="5" rx="1.5" fill={INK} />
      <TextLines x={36} y={31} widths={[46, 40, 30]} />
    </Sketch>
  )
}

/** Depth: two cards, with soft, no, deep shadows or a crisp outline. */
function depthVisual(option: string): ReactNode {
  const cards = [12, 64]
  return (
    <Sketch>
      {cards.map((x) => (
        <g key={x}>
          {option === "soft" && <rect x={x + 1} y={15} width="44" height="40" rx="5" fill="#0f172a" opacity="0.07" />}
          {option === "raised" && <rect x={x + 2} y={18} width="44" height="40" rx="5" fill="#0f172a" opacity="0.16" />}
          <rect x={x} y={option === "raised" ? 10 : 12} width="44" height="40" rx="5" fill="#ffffff"
                stroke={option === "outlined" ? INK : "none"} strokeWidth={option === "outlined" ? 1.1 : 0} />
          <rect x={x + 7} y={option === "raised" ? 18 : 20} width="20" height="5" rx="1.5" fill={INK} />
          <TextLines x={x + 7} y={option === "raised" ? 28 : 30} widths={[30, 24]} />
        </g>
      ))}
    </Sketch>
  )
}

/** Page width: how much of a wide screen the content uses. */
function widthVisual(option: string): ReactNode {
  const column = option === "narrow" ? 46 : option === "wide" ? 100 : 74
  const left = (120 - column) / 2
  return (
    <Sketch background="#ffffff">
      <rect x="0" y="0" width="120" height="8" fill={SOFT} />
      <rect x={left} y="8" width={column} height="56" fill="#f8fafc" />
      <rect x={left + 4} y="15" width={column * 0.5} height="5" rx="1.5" fill={INK} />
      <TextLines x={left + 4} y={26} widths={[column - 8, column - 14, column - 8, column * 0.6]} />
    </Sketch>
  )
}

/** Labels: the small words above a title. */
function kickersVisual(option: string): ReactNode {
  return (
    <Sketch background="#ffffff">
      {option === "pill" && <rect x="12" y="9" width="32" height="10" rx="5" fill={BRAND} opacity="0.14" />}
      <rect x={option === "pill" ? 18 : 12} y="12.6" width="20" height="2.8" rx="1.4" fill={BRAND} />
      {option === "underline" && <rect x="12" y="19" width="20" height="1.2" fill={BRAND} />}
      <rect x="12" y="25" width="62" height="8" rx="2" fill={INK} />
      <TextLines x={12} y={40} widths={[92, 84, 60]} />
    </Sketch>
  )
}

/** Section titles: how a section starts inside a page. */
function sectionsVisual(option: string): ReactNode {
  if (option === "banner") {
    return (
      <Sketch background="#ffffff">
        <rect x="0" y="6" width="120" height="26" fill={BRAND} />
        <rect x="12" y="15.5" width="56" height="7" rx="2" fill="#ffffff" />
        <TextLines x={12} y={42} widths={[92, 76, 54]} />
      </Sketch>
    )
  }
  if (option === "number") {
    return (
      <Sketch background="#ffffff">
        <text x="12" y="24" fontFamily="system-ui, sans-serif" fontWeight={800} fontSize="20" fill="none"
              stroke={WARM} strokeWidth="0.9">01</text>
        <rect x="12" y="29" width="58" height="7" rx="2" fill={INK} />
        <TextLines x={12} y={44} widths={[92, 70]} />
      </Sketch>
    )
  }
  const centred = option === "centred"
  return (
    <Sketch background="#ffffff">
      <rect x={centred ? 31 : 12} y="12" width="58" height="7" rx="2" fill={INK} />
      <rect x={centred ? 52 : 12} y="24" width="16" height="2.4" rx="1.2" fill={WARM} />
      <TextLines x={14} y={36} widths={[92, 84, 60]} />
    </Sketch>
  )
}

/** Footer: the end of the website. */
function footerVisual(option: string): ReactNode {
  const band = option === "compact" ? 12 : option === "signature" ? 34 : 30
  const top = 64 - band
  return (
    <Sketch background="#ffffff">
      <TextLines x={12} y={8} widths={[92, 80, 86, 54].slice(0, option === "compact" ? 4 : 3)} />
      <rect x="0" y={top} width="120" height={band} fill="#1e293b" />
      {option === "full" && (
        <>
          <rect x="10" y={top + 7} width="26" height="4" rx="1.5" fill="#ffffff" />
          {[50, 73, 96].map((x) => <TextLines key={x} x={x} y={top + 7} widths={[16, 12, 14]} gap={5} colour="#64748b" />)}
        </>
      )}
      {option === "compact" && (
        <>
          <rect x="10" y={top + 4.6} width="22" height="2.8" rx="1.4" fill="#ffffff" />
          <rect x="36" y={top + 4.6} width="30" height="2.8" rx="1.4" fill="#64748b" />
        </>
      )}
      {option === "signature" && (
        <>
          <rect x="10" y={top + 7} width="92" height="13" rx="2" fill="#ffffff" />
          <rect x="10" y={top + 25} width="100" height="0.6" fill="#475569" />
        </>
      )}
    </Sketch>
  )
}

/** Charts: bar weight and colour, and a ring. */
function chartsVisual(option: string): ReactNode {
  const height = option === "fine" ? 2.4 : option === "bold" ? 9 : 5.5
  const ring = option === "fine" ? 2.2 : option === "bold" ? 7 : 4.4
  const colours = option === "mono" ? [BRAND, "#7b7bd9", "#b3b3eb"] : [BRAND, WARM, TEAL]
  const bars = [52, 38, 26]
  const shares = [45, 30, 25]
  let offset = 0
  return (
    <Sketch background="#ffffff">
      {bars.map((width, index) => (
        <g key={width}>
          <rect x="10" y={14 + index * 15} width="56" height={height} rx={height / 2} fill={SOFT} />
          <rect x="10" y={14 + index * 15} width={width} height={height} rx={height / 2}
                fill={option === "mono" ? colours[index] : index === 0 ? BRAND : "#a5a5e6"} />
        </g>
      ))}
      {shares.map((share, index) => {
        const segment = (
          <circle key={share + index} cx="94" cy="32" r="14" fill="none" stroke={colours[index]} strokeWidth={ring}
                  pathLength="100" strokeDasharray={`${share - 1.5} ${100 - share + 1.5}`} strokeDashoffset={-offset}
                  transform="rotate(-90 94 32)" />
        )
        offset += share
        return segment
      })}
    </Sketch>
  )
}

const DRAWERS: Record<DesignPartKey, (option: string) => ReactNode> = {
  reading: readingVisual,
  palette: paletteVisual,
  surface: surfaceVisual,
  depth: depthVisual,
  width: widthVisual,
  kickers: kickersVisual,
  sections: sectionsVisual,
  footer: footerVisual,
  charts: chartsVisual,
  buttons: buttonsVisual,
  header: headerVisual,
  next: nextVisual,
  dividers: dividersVisual,
  fonts: fontsVisual,
  headings: headingsVisual,
  titles: titlesVisual,
  home: homeVisual,
  contents: contentsVisual,
  layout: layoutVisual,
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
