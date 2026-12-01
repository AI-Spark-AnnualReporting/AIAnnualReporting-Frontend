/**
 * Self-check for the client upload helpers. No framework — run it with:
 *   node lib/clientUpload.test.ts
 */

import assert from "node:assert/strict"
import { fileTooBigMessage, uploadErrorMessage } from "./clientUpload.ts"

const MB = 1024 * 1024

// The limit comes from the server; 20 here stands for whatever it sends.
const LIMIT = 20

// Size check before sending: 14 MB passes (the F19 case), over the limit is stopped.
assert.equal(fileTooBigMessage({ name: "brief.pdf", size: 14 * MB }, LIMIT), null)
assert.equal(fileTooBigMessage({ name: "brief.pdf", size: LIMIT * MB }, LIMIT), null)
assert.equal(
  fileTooBigMessage({ name: "Infra AR 2025.pdf", size: 57 * MB }, LIMIT),
  "Infra AR 2025.pdf is 57.0 MB. Each file can be up to 20 MB — please upload a smaller or compressed version.",
)
// A different server setting changes the check and the message.
assert.equal(fileTooBigMessage({ name: "big.pdf", size: 30 * MB }, 50), null)
// Limit not loaded yet: no early check (the server still checks).
assert.equal(fileTooBigMessage({ name: "Infra AR 2025.pdf", size: 57 * MB }, undefined), null)

// The server's reason wins (wrong language, wrong type, too big).
assert.equal(
  uploadErrorMessage({ response: { status: 400, data: { detail: "This document doesn't appear to be in Arabic." } } }, "a.pdf", LIMIT),
  "This document doesn't appear to be in Arabic.",
)

// Timeout and no connection each say what happened — never "up to 20 MB" for a 14 MB file.
assert.equal(
  uploadErrorMessage({ code: "ECONNABORTED" }, "brief.pdf", LIMIT),
  "Uploading brief.pdf took too long. Check your connection and try again.",
)
assert.equal(
  uploadErrorMessage({ code: "ERR_NETWORK" }, "brief.pdf", LIMIT),
  "We couldn't reach the server to upload brief.pdf. Check your connection and try again.",
)
assert.equal(
  uploadErrorMessage({ response: { status: 413, data: {} } }, "big.pdf", LIMIT),
  "big.pdf is too large. Each file can be up to 20 MB.",
)
assert.equal(
  uploadErrorMessage({ response: { status: 500, data: { detail: "" } } }, "a.pdf", LIMIT),
  "Couldn't upload a.pdf. Please try again.",
)
assert.equal(
  uploadErrorMessage({ response: { status: 413, data: {} } }, "big.pdf", undefined),
  "big.pdf is too large.",
)
assert.equal(uploadErrorMessage(undefined, "a.pdf", LIMIT), "We couldn't reach the server to upload a.pdf. Check your connection and try again.")

console.log("clientUpload: all checks passed")
