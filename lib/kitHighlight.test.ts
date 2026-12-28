/** Self-check: node --test --experimental-strip-types lib/kitHighlight.test.ts */
import assert from "node:assert/strict"
import { test } from "node:test"

import { isKitRow, onPoint, pointAt } from "./kitHighlight.ts"

test("everyone listening hears a point, and stops hearing it after leaving", () => {
  const heard: string[] = []
  const stop = onPoint(({ target, expand }) => heard.push(`${target}:${expand}`))
  pointAt("fonts", true)
  pointAt("kit")
  stop()
  pointAt("pages")
  assert.deepEqual(heard, ["fonts:true", "kit:false"])
})

test("a listener that stops itself while hearing does not break the others", () => {
  const heard: string[] = []
  const stopFirst = onPoint(() => { heard.push("first"); stopFirst() })
  const stopSecond = onPoint(() => heard.push("second"))
  pointAt("chat")
  pointAt("chat")
  stopSecond()
  assert.deepEqual(heard, ["first", "second", "second"])
})

test("kit rows are told apart from areas", () => {
  assert.equal(isKitRow("brand_guideline"), true)
  assert.equal(isKitRow("report_content"), true)
  assert.equal(isKitRow("kit"), false)
  assert.equal(isKitRow("pages"), false)
})
