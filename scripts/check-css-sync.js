#!/usr/bin/env node
/*
 * Fails when the vendored stylesheet drifts from the pinned upstream build.
 *
 * space/css/muse-ai-ui.min.css is a byte-for-byte copy of
 * muse-ai-ui/dist/muse-ai-ui.min.css at the tag below. Bump PINNED_REF
 * deliberately when upgrading the vendored copy; never hand-edit the CSS.
 *
 * Line endings are normalised before hashing, so a Windows checkout with
 * core.autocrlf=true does not report a false drift.
 */
"use strict";
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const PINNED_REF = "v0.1.0";
const UPSTREAM_URL =
  "https://cdn.jsdelivr.net/gh/saulships/muse-ai-ui@" + PINNED_REF + "/dist/muse-ai-ui.min.css";
const VENDORED = path.join(__dirname, "..", "space", "css", "muse-ai-ui.min.css");

function normalize(buf) {
  return Buffer.from(buf.toString("latin1").replace(/\r\n/g, "\n"), "latin1");
}

function sha256(buf) {
  return crypto.createHash("sha256").update(normalize(buf)).digest("hex").toUpperCase();
}

async function main() {
  const local = fs.readFileSync(VENDORED);
  const res = await fetch(UPSTREAM_URL);
  if (!res.ok) {
    console.error("check-css-sync: upstream fetch failed: " + res.status + " " + UPSTREAM_URL);
    process.exit(1);
  }
  const remote = Buffer.from(await res.arrayBuffer());
  const localHash = sha256(local);
  const remoteHash = sha256(remote);
  if (localHash !== remoteHash) {
    console.error("check-css-sync: vendored stylesheet drifted from " + UPSTREAM_URL);
    console.error("  vendored " + local.length + " bytes sha256 " + localHash);
    console.error("  upstream " + remote.length + " bytes sha256 " + remoteHash);
    console.error("  refresh the copy from the pinned tag, or bump PINNED_REF if the upgrade is intended.");
    process.exit(1);
  }
  console.log(
    "check-css-sync: OK (" + local.length + " bytes, sha256 " + localHash + ", " + PINNED_REF + ")"
  );
}

main().catch((err) => {
  console.error("check-css-sync: " + (err && err.message ? err.message : err));
  process.exit(1);
});
