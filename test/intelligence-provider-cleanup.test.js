import test from "node:test";
import assert from "node:assert/strict";
import { cancelUpstreamResponseBody } from "../api/intelligence.js";

test("failed upstream response bodies are cancelled", async () => {
  let cancelled = false;
  const body = new ReadableStream({
    cancel() {
      cancelled = true;
    }
  });
  await cancelUpstreamResponseBody({ body });
  assert.equal(cancelled, true);
});

test("missing or already-consumed upstream bodies do not mask provider errors", async () => {
  await assert.doesNotReject(() => cancelUpstreamResponseBody({ body: null }));
  await assert.doesNotReject(() => cancelUpstreamResponseBody(null));
});
