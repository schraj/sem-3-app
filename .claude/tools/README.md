# tools

Helper scripts the brief and the operator's scripts use. In a run they sit in `.claude/tools/` of the
agent's launch directory (see `../skills/README.md` for the layout). Python 3 standard library only.

All three are published as a reference from a working setup; they have not been run from this
repository as-is.

## req-view.py

Writes one self-contained HTML page that shows a run's requirements as a tree (epics, features,
stories), with the questions, suspected legacy bugs and discrepancies attached to each story, and a
count of the end-to-end tests that name each story. It is how the operator reads the requirements at
each gate: search, filter to stories with a question, a legacy bug, no test, or lower confidence.

```
python3 req-view.py <app-checkout> <out.html> [--repo OWNER/RUN-app]
```

- `<app-checkout>` must hold `requirements/requirements.json` (written by the `reconcile` skill) and
  Playwright specs under `e2e/specs/` whose test titles carry story ids in square brackets.
- `--repo` adds a link from each item to its GitHub issue; it needs `gh` signed in with read access.

The brief has the agent regenerate the page before each gate and at the end (stage 3.4). The page
carries whatever the requirements carry. For a legacy application that usually includes names and
hosts, so do not publish a generated page without reading it.

## trace.py

Traces the design's numbered statements (paragraphs of `docs/system-design.md` that open with `**<id> …**`, such as
`**S12 ★ Passwords.**`) and the quality requirements (rows of `docs/quality-requirements.md` that open with
`| QR-<n> |`) to the tests whose titles, or the titles of a `describe` around them, carry `[<id>]`; a split part's tag
(`[QR-02b]`) counts for its row. It writes `docs/trace.md`. The link comes from the test titles, never from what a
contract declares.

```
python3 trace.py [--repo .] [--design docs/system-design.md] [--qr docs/quality-requirements.md]
                 [--bites docs/bites.tsv] [--junit GLOB ...] [--commit SHA] [-o docs/trace.md]
```

It only shows that a test names a statement. Whether that test would fail if the statement were broken is what the
brief's bite check (stage 9.3) is for: its results, one row per break in `docs/bites.tsv` (`id`, `result`, `break`,
`evidence`), fill the bite column; a row with none reads `not shown to bite`.

With `--junit`, each test's result is taken from the report entry for the same file and the same full name (its
`describe` titles and its own, as Vitest joins them with ` > ` and Playwright with ` › `). Its tests:
`cd .claude/tools && python3 -m unittest test_trace`. A line that opens with a test or describe call the tool could not
read (a title in a variable, say) is listed at the end of the trace, so a call it misses is seen, not lost.

## gh_app_token.py

Lets the agent act on GitHub as a GitHub App's bot and not as a person: it mints installation tokens
from the App's private key, caches and refreshes them, and can set up a clone or a `gh` wrapper to
use them. It holds no identifiers; the App id and key path come from the environment or a config
file (see the top of the file). `operator/build.sh` calls it as `APP_TOKEN_TOOL`. Needs `openssl`.

## parity-levels.py

Counts the `required` criteria and quality requirements of `docs/criteria-classes.tsv` at the three levels of the
brief's stage 10, and writes `docs/parity-final.md`. A criterion is at level 1 when a comparison test that carries
its tag (`[S-02.01.01/3a]`, `[QR-04]`) passed on both applications, or was approved as an exception. It is at
level 2 when no such comparison exists but a passing test of the new application carries the tag. Otherwise, or
when a comparison test carrying the tag did not pass on both, it is not shown. A level-1 criterion that an entry of
the one-side-only list of `docs/differences.md` also names is shown on both only in part, and the report lists it
with the new-side tests that hold the rest. It reads the comparison's JSON (`parity.py compare --json`) and the new application's JUnit reports
(backend, frontend, the E2E suite and the checks) from the same CI run.

```
python3 .claude/tools/parity-levels.py --classes docs/criteria-classes.tsv --comparison parity.json \
    --differences docs/differences.md --junit '<run>/**/new-*.xml' --junit '<run>/**/checks.xml' --junit '<run>/**/backend/*.xml' \
    --junit '<run>/**/frontend/*.xml' --commit <sha> --runs '<the runs, as text>' -o docs/parity-final.md
```

Tests: `cd .claude/tools && python3 -m unittest test_parity_levels`.
