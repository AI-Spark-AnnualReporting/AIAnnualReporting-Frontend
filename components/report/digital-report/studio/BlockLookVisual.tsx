/**
 * The small drawing on a block-look card: what this one block (its text,
 * figures, quote, table or people) looks like in each look, in a 120 × 64
 * sketch, so the PM sees the look before choosing it.
 *
 * Plain SVG, the studio's own colours (never the report's).
 * Plan: Centriton/.claude/plans/digital-report-even-more-designs.md
 */

import type { ReactNode } from "react"

import type { SceneType } from "@/lib/api/digitalReport"

const INK = "#0f172a"
const LINE = "#cbd5e1"
const SOFT = "#e2e8f0"
const BRAND = "#4040c8"
const WARM = "#f2a541"
const GROUND = "#1e2a5a"

/** A few grey text lines from (x, y). */
function Lines({ x, y, widths, gap = 6, colour = LINE }: { x: number; y: number; widths: number[]; gap?: number; colour?: string }) {
  return (
    <>
      {widths.map((width, index) => (
        <rect key={index} x={x} y={y + index * gap} width={width} height={2.6} rx={1.3} fill={colour} />
      ))}
    </>
  )
}

/** The sketch frame. */
function Sketch({ children, background = "#f8fafc" }: { children: ReactNode; background?: string }) {
  return (
    <svg viewBox="0 0 120 64" className="h-full w-full" aria-hidden focusable="false">
      <rect width="120" height="64" fill={background} />
      {children}
    </svg>
  )
}

/** A heading bar. */
function Heading({ x, y, width = 34, height = 5 }: { x: number; y: number; width?: number; height?: number }) {
  return <rect x={x} y={y} width={width} height={height} rx="1.5" fill={INK} />
}

function proseLook(look: string): ReactNode {
  if (look === "columns") {
    return (
      <Sketch>
        <Heading x={10} y={8} width={46} />
        <Lines x={10} y={20} widths={[46, 42, 46, 30, 44]} />
        <rect x="59.5" y="20" width="0.6" height="26" fill={LINE} />
        <Lines x={64} y={20} widths={[46, 44, 40, 46, 26]} />
      </Sketch>
    )
  }
  if (look === "focus") {
    return (
      <Sketch>
        <Heading x={40} y={8} width={40} />
        <Lines x={30} y={20} widths={[60, 56, 60, 44, 58]} gap={7} />
      </Sketch>
    )
  }
  if (look === "lead") {
    return (
      <Sketch>
        <rect x="10" y="7" width="22" height="3" rx="1" fill={BRAND} />
        <rect x="10" y="15" width="86" height="6" rx="1.5" fill={INK} />
        <rect x="10" y="24" width="70" height="6" rx="1.5" fill={INK} />
        <Lines x={10} y={38} widths={[100, 92, 64]} />
      </Sketch>
    )
  }
  if (look === "card") {
    return (
      <Sketch background="#eef1f6">
        <rect x="10" y="7" width="100" height="50" rx="4" fill="#ffffff" stroke={SOFT} />
        <rect x="10" y="7" width="3" height="50" rx="1.5" fill={WARM} />
        <Heading x={19} y={14} width={40} />
        <Lines x={19} y={26} widths={[80, 76, 82, 50]} />
      </Sketch>
    )
  }
  return (
    <Sketch>
      <Heading x={10} y={12} width={30} height={6} />
      <Lines x={50} y={12} widths={[60, 56, 60, 48, 58, 36]} gap={7} />
    </Sketch>
  )
}

function figuresLook(look: string): ReactNode {
  if (look === "spotlight") {
    return (
      <Sketch background={GROUND}>
        <rect x="10" y="8" width="70" height="16" rx="2" fill={WARM} />
        {[10, 47, 84].map((x) => <rect key={x} x={x} y="34" width="30" height="20" rx="3" fill="#2c3b7a" />)}
      </Sketch>
    )
  }
  if (look === "stack") {
    return (
      <Sketch background="#eef1f6">
        {[0, 1, 2].map((index) => (
          <rect key={index} x={22 + index * 6} y={10 + index * 8} width="64" height="34" rx="4"
                fill={["#c7cbe6", "#9aa2d6", GROUND][index]} />
        ))}
        <rect x="40" y="36" width="30" height="7" rx="1.5" fill={WARM} />
      </Sketch>
    )
  }
  if (look === "band") {
    return (
      <Sketch background={GROUND}>
        {[-14, 22, 58, 94].map((x) => <rect key={x} x={x} y="14" width="32" height="36" rx="3" fill="#2c3b7a" />)}
        <path d="M30 58h60" stroke={WARM} strokeWidth="1.6" strokeLinecap="round" />
      </Sketch>
    )
  }
  if (look === "row") {
    return (
      <Sketch>
        <rect x="8" y="16" width="104" height="1.4" fill={INK} />
        {[8, 36, 64, 92].map((x, index) => (
          <g key={x}>
            {index > 0 && <rect x={x - 3} y="21" width="0.6" height="26" fill={LINE} />}
            <rect x={x} y="24" width="20" height="7" rx="1.5" fill={INK} />
            <rect x={x} y="35" width="18" height="2.4" rx="1.2" fill={LINE} />
          </g>
        ))}
      </Sketch>
    )
  }
  if (look === "list") {
    return (
      <Sketch>
        <rect x="10" y="10" width="100" height="1.2" fill={INK} />
        {[16, 27, 38, 49].map((y) => (
          <g key={y}>
            <rect x="10" y={y + 2} width="40" height="3" rx="1" fill={LINE} />
            <rect x="86" y={y} width="24" height="6" rx="1.5" fill={INK} />
            <rect x="10" y={y + 9} width="100" height="0.6" fill={LINE} />
          </g>
        ))}
      </Sketch>
    )
  }
  if (look === "big") {
    return (
      <Sketch background={GROUND}>
        <rect x="10" y="10" width="58" height="16" rx="2" fill={WARM} />
        <rect x="76" y="16" width="34" height="3" rx="1" fill="#ffffff" opacity="0.8" />
        <rect x="10" y="31" width="100" height="0.6" fill="#ffffff" opacity="0.25" />
        <rect x="10" y="38" width="46" height="16" rx="2" fill={WARM} />
        <rect x="76" y="44" width="30" height="3" rx="1" fill="#ffffff" opacity="0.8" />
      </Sketch>
    )
  }
  return (
    <Sketch background={GROUND}>
      {[[10, 10], [47, 10], [84, 10], [10, 37], [47, 37], [84, 37]].map(([x, y]) => (
        <g key={`${x}-${y}`}>
          <rect x={x} y={y} width="30" height="20" rx="3" fill="#2c3b7a" />
          <rect x={x + 4} y={y + 5} width="16" height="5" rx="1" fill={WARM} />
        </g>
      ))}
    </Sketch>
  )
}

const QUOTE_PATH = "M0 12V7C0 3 2 .5 6 0l.5 1.8C4.2 2.6 3.2 4 3.2 6H6v6zm9.5 0V7c0-4 2-6.5 6-7l.5 1.8c-2.3.8-3.3 2.2-3.3 4.2h2.8v6z"

function statementLook(look: string): ReactNode {
  if (look === "poster") {
    return (
      <Sketch background={GROUND}>
        <path d={QUOTE_PATH} transform="translate(8 6) scale(2.2)" fill={WARM} opacity="0.35" />
        <rect x="14" y="28" width="92" height="7" rx="1.5" fill="#ffffff" />
        <rect x="14" y="39" width="70" height="7" rx="1.5" fill="#ffffff" />
      </Sketch>
    )
  }
  if (look === "centred") {
    return (
      <Sketch>
        <path d={QUOTE_PATH} transform="translate(52 6) scale(1)" fill={WARM} />
        <rect x="20" y="24" width="80" height="6" rx="1.5" fill={INK} />
        <rect x="30" y="33" width="44" height="6" rx="1.5" fill={INK} />
        <rect x="74" y="33" width="18" height="6" rx="1.5" fill={WARM} opacity="0.55" />
        <rect x="44" y="47" width="32" height="2.6" rx="1.3" fill={LINE} />
      </Sketch>
    )
  }
  if (look === "split") {
    return (
      <Sketch>
        <rect x="10" y="10" width="30" height="1.2" fill={WARM} />
        <path d={QUOTE_PATH} transform="translate(10 16) scale(1.3)" fill={WARM} />
        <rect x="10" y="38" width="26" height="2.6" rx="1.3" fill={LINE} />
        <rect x="48" y="12" width="62" height="6" rx="1.5" fill={INK} />
        <rect x="48" y="21" width="58" height="6" rx="1.5" fill={INK} />
        <rect x="48" y="30" width="40" height="6" rx="1.5" fill={INK} />
      </Sketch>
    )
  }
  return (
    <Sketch>
      <path d={QUOTE_PATH} transform="translate(10 8) scale(1.1)" fill={WARM} />
      <rect x="10" y="26" width="92" height="6" rx="1.5" fill={INK} />
      <rect x="10" y="35" width="60" height="6" rx="1.5" fill="#cbd0e6" />
      <rect x="10" y="49" width="30" height="2.6" rx="1.3" fill={LINE} />
    </Sketch>
  )
}

function tableLook(look: string): ReactNode {
  if (look === "chart") {
    return (
      <Sketch>
        {[14, 28, 42, 56, 70, 84].map((x, index) => (
          <rect key={x} x={x} y={50 - (index + 2) * 5} width="9" height={(index + 2) * 5} rx="1.5" fill={index === 5 ? WARM : BRAND} opacity={index === 5 ? 1 : 0.75} />
        ))}
        <rect x="10" y="50" width="96" height="0.8" fill={LINE} />
      </Sketch>
    )
  }
  if (look === "timeline") {
    return (
      <Sketch>
        <rect x="14" y="31" width="92" height="1.4" fill={LINE} />
        {[20, 46, 72, 98].map((x, index) => (
          <g key={x}>
            <circle cx={x} cy="31.7" r="3" fill={index === 3 ? WARM : BRAND} />
            <rect x={x - 8} y={index % 2 ? 40 : 14} width="18" height="9" rx="2" fill="#ffffff" stroke={SOFT} />
          </g>
        ))}
      </Sketch>
    )
  }
  return (
    <Sketch background="#ffffff">
      <rect x="10" y="10" width="100" height="1.4" fill={INK} />
      {[18, 27, 36, 45].map((y) => (
        <g key={y}>
          <rect x="12" y={y} width="34" height="2.4" rx="1.2" fill={LINE} />
          <rect x="70" y={y} width="14" height="2.4" rx="1.2" fill="#94a3b8" />
          <rect x="92" y={y} width="14" height="2.4" rx="1.2" fill="#94a3b8" />
          <rect x="10" y={y + 5} width="100" height="0.5" fill={SOFT} />
        </g>
      ))}
    </Sketch>
  )
}

function peopleLook(look: string): ReactNode {
  if (look === "list") {
    return (
      <Sketch>
        {[12, 28, 44].map((y) => (
          <g key={y}>
            <circle cx="18" cy={y + 4} r="5" fill={GROUND} />
            <rect x="28" y={y + 1} width="40" height="3.4" rx="1.2" fill={INK} />
            <rect x="28" y={y + 7} width="26" height="2.4" rx="1.2" fill={LINE} />
            <rect x="10" y={y + 12} width="100" height="0.5" fill={SOFT} />
          </g>
        ))}
      </Sketch>
    )
  }
  if (look === "wall") {
    return (
      <Sketch>
        {[0, 1, 2, 3, 4, 5, 6, 7].map((index) => {
          const x = 14 + (index % 4) * 28
          const y = 12 + Math.floor(index / 4) * 26
          return (
            <g key={index}>
              <circle cx={x + 6} cy={y + 5} r="5" fill={GROUND} />
              <rect x={x} y={y + 13} width="12" height="2.2" rx="1" fill={INK} />
            </g>
          )
        })}
      </Sketch>
    )
  }
  return (
    <Sketch>
      {[10, 47, 84].map((x) => (
        <g key={x}>
          <rect x={x} y="10" width="28" height="44" rx="4" fill="#ffffff" stroke={SOFT} />
          <circle cx={x + 9} cy="22" r="5.5" fill={GROUND} />
          <rect x={x + 4} y="33" width="20" height="3" rx="1" fill={INK} />
          <rect x={x + 4} y="39" width="14" height="2.4" rx="1" fill={LINE} />
        </g>
      ))}
    </Sketch>
  )
}

const DRAWERS: Record<SceneType, (look: string) => ReactNode> = {
  prose: proseLook,
  figures: figuresLook,
  statement: statementLook,
  table: tableLook,
  people: peopleLook,
}

/**
 * The drawing for one look of one kind of block.
 *
 * @param type the kind of block
 * @param look the look's key (an unknown key gets the kind's first look)
 */
export function BlockLookVisual({ type, look }: { type: SceneType; look: string }) {
  return <>{DRAWERS[type](look)}</>
}
