import { readFileSync } from "node:fs"
import { spawnSync } from "node:child_process"

const sourceDir = "build/firefox-mv2-prod"
let manifest
try {
  manifest = JSON.parse(readFileSync(`${sourceDir}/manifest.json`, "utf8"))
} catch {
  console.error("Build Firefox first: pnpm run build:firefox")
  process.exit(1)
}

const id = manifest.browser_specific_settings?.gecko?.id
if (!id || id === "mailcow-alias@example.tld") {
  console.error(
    "Set FIREFOX_EXT_ID in .env to your add-on ID (not the example), then rebuild Firefox."
  )
  process.exit(1)
}

// React DOM's bundled innerHTML warnings remain visible for review.
// web-ext exits nonzero for validation errors; warnings alone do not fail CI.
const result = spawnSync(
  "web-ext",
  ["lint", "--source-dir", sourceDir],
  { stdio: "inherit", shell: process.platform === "win32" }
)
if (result.error) console.error(result.error.message)
process.exit(result.status ?? 1)
