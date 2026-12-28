"use client"

import { useState } from "react"
import { AlertTriangle, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import type { DepartmentAnswerSource, DepartmentClaim, DepartmentClaimInput } from "@/lib/api/pm"
import { isPlainNumber, sentenceHasNumber } from "@/lib/departmentFacts"

/** Add a fact, or correct one next to the answer it was read from. */
export function FactDialog({
  fact, sources, isSaving, onSave, onClose,
}: {
  /** The fact to correct. Left out = add a new one. */
  fact?: DepartmentClaim
  sources: DepartmentAnswerSource[]
  isSaving: boolean
  onSave: (input: DepartmentClaimInput) => void
  onClose: () => void
}) {
  const [text, setText] = useState(fact?.text ?? "")
  const [metric, setMetric] = useState(fact?.metric ?? "")
  const [value, setValue] = useState(fact?.value ?? "")
  const [unit, setUnit] = useState(fact?.unit ?? "")
  const [period, setPeriod] = useState(fact?.period ?? "")
  const [scope, setScope] = useState(fact?.scope ?? "department")

  const source = fact && sources.find((s) => s.question_id === fact.question_id)
  const badNumber = value.trim() !== "" && !isPlainNumber(value)
  const numberDiffers = !badNumber && value.trim() !== "" && !sentenceHasNumber(text, value)
  const canSave = text.trim() !== "" && !badNumber && !isSaving

  const save = () =>
    onSave({
      text: text.trim(),
      metric: metric.trim() || null,
      value: value.trim() || null,
      unit: unit.trim() || null,
      period: period.trim() || null,
      scope,
      question_id: fact?.question_id ?? null,
    })

  return (
    <Dialog open onOpenChange={(open) => !open && !isSaving && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{fact ? "Edit fact" : "Add fact"}</DialogTitle>
          <DialogDescription>
            {fact
              ? "Compare it with the department's answer. This changes the fact, not the answer."
              : "Write a fact the AI missed."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {source && (
            <div className="space-y-1.5">
              <p className="text-sm font-medium">Department&apos;s answer</p>
              <div dir="auto" className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-lg border bg-muted/30 p-3 text-sm">
                <p className="mb-1 text-xs text-muted-foreground">{source.question}</p>
                {source.answer}
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="fact-text">Fact</Label>
            <Textarea id="fact-text" dir="auto" rows={3} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} />
            {fact?.original_text && fact.original_text !== text && (
              <p dir="auto" className="text-xs text-muted-foreground">The AI wrote: {fact.original_text}</p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="fact-metric" label="What is measured" value={metric} onChange={setMetric} placeholder="e.g. total headcount" maxLength={200} />
            <Field id="fact-value" label="Number" value={value} onChange={setValue} placeholder="e.g. 2400" maxLength={50} />
            <Field id="fact-unit" label="Unit" value={unit} onChange={setUnit} placeholder="e.g. employees, SAR, %" maxLength={100} />
            <Field id="fact-period" label="Year" value={period} onChange={setPeriod} placeholder="e.g. FY2026" maxLength={50} />
          </div>
          {badNumber && (
            <p className="text-xs text-red-600">Enter a plain number, for example 2400 or 12.5. Put words like &quot;million&quot; in Unit.</p>
          )}
          {numberDiffers && (
            <p className="flex items-center gap-1.5 text-xs text-amber-700">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              The number is not in the sentence above. Check that they match.
            </p>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="fact-scope">This fact is about</Label>
            <Select value={scope} onValueChange={setScope}>
              <SelectTrigger id="fact-scope"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="company">The whole company</SelectItem>
                <SelectItem value="department">This department only</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isSaving}>Cancel</Button>
          <Button onClick={save} disabled={!canSave}>
            {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {fact ? "Save" : "Add fact"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** One labelled text box. */
function Field({
  id, label, value, onChange, placeholder, maxLength,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  placeholder: string
  maxLength: number
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} value={value} placeholder={placeholder} maxLength={maxLength} onChange={(e) => onChange(e.target.value)} />
    </div>
  )
}
