# Contributing to Mailcow Alias Generator

## Branches and reviews

- Start from an up-to-date `main`. Open one pull request per task or fix and keep it in draft while work is in progress.
- If your change depends on an open PR, branch from it, target its branch, and explain the dependency. Once it merges, rebase only your commits onto `origin/main` and retarget your PR to `main`.
- Explain what changed, why, and how you tested it. Include the browsers and versions you tried, any checks you skipped and why, and `Closes #N` when applicable.
- Resolve conflicts on your branch. After a rebase, use `git push --force-with-lease` only on your own branch. Never rewrite `main` or another contributor’s branch. Prefer follow-up commits once review starts.
- Resolve threads after addressing feedback and request another review. Once checks pass and review is complete, squash-merge and delete the feature branch.

## Commits

Keep each commit small and working. Separate formatting, renames, and refactoring from behavior changes. Commit `pnpm-lock.yaml` alongside dependency changes. Leave out `.env`, credentials, and generated files under `build/` and `.plasmo/`.

Use [Conventional Commits](https://www.conventionalcommits.org/) for commit subjects and PR titles. Use the imperative, keep the full subject within 72 characters, and omit the final period. A scope is optional, as in `fix(popup): keep the alias visible when copying fails`. Add a body when the reason needs explanation.

Use one of `build`, `chore`, `ci`, `docs`, `feat`, `fix`, `perf`, `refactor`, `revert`, `style`, or `test`. Add `!` before the colon for a breaking change.

## Local checks

Use Node.js 22 and pnpm 10.26.0 to match [CI](.github/workflows/test.yml). For a fresh clone, copy `.env.example` to `.env` and set `FIREFOX_EXT_ID`. For local testing you can use CI’s `mailcow-aliases-ci@example.invalid`.

Run these commands in order for code changes. The Firefox build generates the Plasmo declarations needed for type checking.

```sh
pnpm install --frozen-lockfile
pnpm format:check
pnpm run build:firefox
pnpm check
pnpm lint:firefox
pnpm build --zip
```

Run `pnpm hooks:install` once per clone to enable the [Git hooks](.githooks). This sets the repository’s `core.hooksPath`.

| Hook | Checks |
| --- | --- |
| `pre-commit` | Prettier in `src/`, `tests/`, and `scripts/`, then TypeScript and Jest via `pnpm check` |
| `commit-msg` | Conventional Commit subject format, length, and final punctuation |
| `pre-push` | Firefox build, Mozilla validation, and Chrome build |

The hooks check your working tree, including unstaged edits. Fix formatting with `pnpm exec prettier --write <file>` and stage the result. CI checks the PR title using the same rules as `commit-msg` and runs the full validation sequence on pull requests and pushes to `main`.

## Testing extension changes

- Add Jest coverage in `tests/` for new behavior. For a bug fix, include a regression test that fails before the fix. Mock browser APIs and Mailcow requests with synthetic data.
- For browser-facing changes, [load the extension](README.md#build-instructions) in each affected browser and try the changed flow. For example, after changing clipboard handling, verify that a failed copy leaves the new alias available in the popup for retry.
- Explain any new browser or host permission in the PR. Redact mailbox addresses, private hosts, cookies, and session details from logs and screenshots.
- Update the [README](README.md) in the same PR when usage, setup, or build steps change.
