/** Self-check for the transcript rules. Run: node lib/meetingTranscripts.test.ts */

import assert from "node:assert/strict"
import type { MeetingTranscript } from "./api/meetingTranscripts.ts"
import { isTranscriptFile, waitUntilRead } from "./meetingTranscripts.ts"

function transcript(status: MeetingTranscript["status"]): MeetingTranscript {
  return { id: status, filename: "t.txt", status, error_message: null, nothing_useful: false }
}

assert.equal(isTranscriptFile("Call.VTT"), true)
assert.equal(isTranscriptFile("old.doc"), false)

const never = () => false

// No transcripts: one check, no waiting.
let checks = 0
assert.deepEqual(await waitUntilRead(async () => { checks += 1; return [] }, never, 0), [])
assert.equal(checks, 1)

// Waits for the slowest one, and hands back the failed one.
const answers = [[transcript("processing"), transcript("failed")], [transcript("ready"), transcript("failed")]]
const read = await waitUntilRead(async () => answers.shift()!, never, 0)
assert.deepEqual(read?.map((item) => item.status), ["ready", "failed"])

// A short connection problem is ridden out; a lasting one is reported.
let tries = 0
assert.deepEqual(await waitUntilRead(async () => { tries += 1; if (tries < 3) throw new Error("x"); return [] }, never, 0), [])
await assert.rejects(waitUntilRead(async () => { throw new Error("down") }, never, 0), /down/)

// Leaving the page stops it, even when the last answer says everything is read.
let left = false
assert.equal(await waitUntilRead(async () => { left = true; return [transcript("ready")] }, () => left, 0), null)

console.log("meetingTranscripts: ok")
