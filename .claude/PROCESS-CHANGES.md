# Process changes made during the sem-3 run

Each change to the process kit under `.claude/`, with its reason. The kit was committed unchanged in the first commit (931e675).

| # | What changed | Why |
|---|---|---|
| 1 | `tools/req-view.py`: each acceptance criterion shows its class from `docs/criteria-classes.tsv` (split criteria show their parts), with a warning for rows that match no criterion and criteria with no row; a tab lists the quality requirements of `docs/quality-requirements.md` with their classes; tests waiting in `e2e/pending/` are counted apart. | The brief makes this page how the operator reads the requirements at each gate, and requires classes for every criterion and quality requirement; the tool showed neither, so he would have had to read a TSV. |
