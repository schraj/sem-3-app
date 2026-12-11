# Generators of documents

Python 3, standard library only. Run them from the repository root. Each document they write says the commit it is true at; regenerate it after the code it describes changes.

## trace.py → `docs/trace.md`

Lists, for each numbered statement of `docs/system-design.md` (paragraphs that open `**S12 ★ …**`) and each quality requirement of `docs/quality-requirements.md` (rows that open `| QR-<n> |`), the tests whose title, or the title of a `describe` around them, carries `[<id>]`. A split part's tag (`[QR-02b]`) counts for its row. The link comes from the test titles alone.

```
python3 scripts/docs/trace.py --junit 'reports/**/*.xml' --commit "$(git rev-parse HEAD)" -o docs/trace.md
```

- `--junit` adds each test's result from JUnit reports of one run (Vitest's and Playwright's).
- The bite column comes from `docs/bites.tsv` (`id`, `result` = `bites` or `does not bite`, `break`, `evidence`): one row per time someone broke the rule in one place and ran its check. A statement with no row reads `not shown to bite`. Add a row when you show a check bites.
- A test call it could not read (a title held in a variable) is listed at the end, so nothing is silently missed.

Use it to check your tags before a pull request: a test you meant to hold a statement should appear in that statement's row.

Tests: `python3 -m unittest scripts/docs/test_trace.py`.

## parity-levels.py → `docs/parity-final.md`

Counts the `required` criteria and quality requirements of `docs/criteria-classes.tsv` at three levels: shown on both applications (a comparison test carrying the tag passed on both, or an approved exception), held on the new side only (a passing new-application test carries the tag), not tested. It reads the comparison's JSON (`parity.py compare --json`) and the JUnit reports of the same CI run (download the run's artifacts first).

```
python3 scripts/docs/parity-levels.py --classes docs/criteria-classes.tsv --comparison parity.json \
    --differences docs/differences.md --junit '<run>/**/new-*.xml' --junit '<run>/**/checks.xml' \
    --junit '<run>/**/backend/*.xml' --junit '<run>/**/frontend/*.xml' \
    --commit <sha> --runs '<the runs, as text>' -o docs/parity-final.md
```

Tests: `cd scripts/docs && python3 -m unittest test_parity_levels`.

## req-view.py → `docs/requirements.html`

One self-contained page showing the requirements as a tree (epics, features, stories) with their questions, suspected legacy bugs and discrepancies, and a count of the comparison tests that name each story. It reads `requirements/requirements.json` and the specs under `e2e/specs/`; `--repo` links each item to its issue (needs `gh` signed in).

```
python3 scripts/docs/req-view.py . docs/requirements.html --repo schraj/sem-3-app
```
