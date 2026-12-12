import { readFileSync } from "node:fs"

const subject = process.argv[2]
  ? readFileSync(process.argv[2], "utf8").split(/\r?\n/, 1)[0]
  : process.env.PR_TITLE

const pattern =
  /^(build|chore|ci|docs|feat|fix|perf|refactor|revert|style|test)(\([\w./-]+\))?!?: \S.*$/u

if (
  !subject ||
  !pattern.test(subject) ||
  subject.trimEnd() !== subject ||
  subject.endsWith(".") ||
  [...subject].length > 72
) {
  console.error(
    "Use type(scope): summary, at most 72 characters with no final period.\n" +
      "Example: fix(popup): keep the alias visible when copying fails"
  )
  process.exit(1)
}
