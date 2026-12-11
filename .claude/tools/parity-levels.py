#!/usr/bin/env python3
"""How each `required` criterion is held, at the three levels of the brief's stage 10.

  1  shown on both applications: a comparison test that carries the criterion's tag ran on both and passed
     (class `parity` in the comparison), or the comparison approved it (an exception). When the criterion is also
     named in an entry of the one-side-only list of `docs/differences.md`, the comparison shows it only in part: the
     rest is held on the new side, and the report says so ("1, in part");
  2  held on the new side only: no such comparison, but a passing test of the new application carries the tag;
  3  not shown: no passing test carries the tag, or a comparison test that carries it did not pass on both (a
     regression, divergence, broken or not-run test is not preservation, whatever else passes).

A test holds a criterion when its full title (with the titles of the `describe` blocks around it) carries the tag
`[<story>/<criterion>]` (for example `[S-02.01.01/3a]`), or `[<QR id>]` for a quality requirement, exactly. A test that
failed or was skipped holds nothing. Reads `docs/criteria-classes.tsv`, the comparison's JSON (`parity.py compare
--json`), the new application's JUnit reports of the same run (not legacy's) and `docs/differences.md`; writes a
markdown report.

  python3 .claude/tools/parity-levels.py --classes docs/criteria-classes.tsv --comparison parity.json \
      --differences docs/differences.md --junit 'reports/**/*.xml' --commit <sha> --runs '<run ids>' \
      -o docs/parity-final.md
"""
import argparse
import csv
import glob
import json
import re
import sys
import xml.etree.ElementTree as ET

TAG = re.compile(r"\[((?:S-\d{2}\.\d{2}\.\d{2}/[0-9a-z]+)|(?:QR-\d{2}[a-z]?))\]")
BARE = re.compile(r"\b((?:S-\d{2}\.\d{2}\.\d{2}/[0-9a-z]+)|(?:QR-\d{2}[a-z]?))\b")


def criterion_id(story: str, criterion: str) -> str:
    return criterion if story == 'QR' else f'{story}/{criterion}'


def required_rows(path):
    with open(path, newline='', encoding='utf-8') as f:
        rows = list(csv.DictReader(f, delimiter='\t'))
    return [r for r in rows if r['class'] == 'required']


def one_side_only(path):
    """The criteria each one-side-only entry names in its behaviour column: {criterion: [entry id]}."""
    out = {}
    section = False
    for line in open(path, encoding='utf-8'):
        if line.startswith('## '):
            section = line.lower().startswith('## one-side-only')
            continue
        cells = [c.strip() for c in line.strip().strip('|').split('|')] if section and line.startswith('| O-') else None
        if cells and len(cells) >= 2:
            for cid in BARE.findall(cells[1]):
                out.setdefault(cid, []).append(cells[0])
    return out


def junit_cases(patterns):
    """Every testcase across the reports: (file, title, passed, report path)."""
    out = []
    for pattern in patterns:
        for path in sorted(glob.glob(pattern, recursive=True)):
            root = ET.parse(path).getroot()
            for case in root.iter('testcase'):
                failed = any(case.find(t) is not None for t in ('failure', 'error', 'skipped'))
                out.append((case.get('classname', ''), case.get('name', ''), not failed, path))
    return out


def levels(required, comparison, cases, partial=None):
    partial = partial or {}
    shown = {}  # criterion -> comparison tests
    for row in comparison['rows']:
        ok = row['class'] == 'parity' or (row.get('approved') is not None and row['class'] != 'broken')
        for tag in TAG.findall(row['test']):
            shown.setdefault(tag, []).append((row['test'], ok, row['class']))
    held = {}  # criterion -> new-side tests
    compared_titles = {r['test'].split(' :: ', 1)[-1] for r in comparison['rows']}
    for cls, name, passed, _ in cases:
        for tag in TAG.findall(name):
            held.setdefault(tag, []).append((f'{cls} :: {name}', passed))
    result = []
    for r in required:
        cid = criterion_id(r['story'], r['criterion'])
        both = [t for t, ok, _ in shown.get(cid, []) if ok]
        failing = [f'{t} ({c})' for t, ok, c in shown.get(cid, []) if not ok]
        new_only = [t for t, ok in held.get(cid, []) if ok and t.split(' :: ', 1)[-1] not in compared_titles]
        level = 3 if failing else 1 if both else 2 if new_only else 3
        in_part = level == 1 and cid in partial
        result.append({'id': cid, 'story': r['story'], 'text': r['text'], 'level': level, 'in_part': in_part,
                       'entries': partial.get(cid, []), 'both': both, 'new_only': new_only, 'failing': failing})
    return result


def esc(s: str) -> str:
    return s.replace('|', '\\|').replace('\n', ' ')


def report(result, comparison, commit, runs):
    n = {1: 0, 2: 0, 3: 0}
    for r in result:
        n[r['level']] += 1
    in_part = [r for r in result if r['in_part']]
    in_part_unheld = [r for r in in_part if not r['new_only']]
    stories = {}
    for r in result:
        if r['story'] != 'QR':
            stories.setdefault(r['story'], []).append(r)
    whole = [s for s, rs in stories.items() if all(x['level'] <= 2 for x in rs)]
    on_two = [s for s in whole if any(x['level'] == 2 or x['in_part'] for x in stories[s])]
    c = comparison['counts']
    lines = [
        '# Parity: what is preserved',
        '',
        f'True at commit `{commit}`. Computed from {runs}.',
        '',
        'Generated by `.claude/tools/parity-levels.py` from `docs/criteria-classes.tsv`, the comparison of that run '
        '(`parity.py compare`), the JUnit reports of every test job of the same run, and the one-side-only list of '
        '`docs/differences.md`. A test holds a criterion when its title carries the criterion\'s tag; a test that failed '
        'or was skipped holds nothing.',
        '',
        '## The comparison',
        '',
        f"{sum(c.values())} comparison tests: {c['parity']} parity, {c['regression']} regression, "
        f"{c['divergence']} divergence, {c['broken']} broken, {c['not run']} not run, {c['pending']} pending; "
        f"{len(comparison['unapproved'])} unapproved, {len(comparison['stale_exceptions'])} stale exceptions, "
        f"{len(comparison['stale_pending_allowed'])} stale pending allowances.",
        '',
        '## `required` criteria, by level',
        '',
        f'Over {len(result)} `required` criteria and quality requirements of the build scope:',
        '',
        '| Level | Count |',
        '|---|---|',
        f'| 1. Shown on both applications (a comparison that passed on both, or an approved exception) | {n[1]} |',
        f'| &nbsp;&nbsp;of which shown on both in part, the rest held on the new side only (a one-side-only entry) | {len(in_part)} |',
        f'| 2. Held on the new side only (no page of legacy can show it; `docs/differences.md`, one-side-only) | {n[2]} |',
        f'| 3. Not shown (no passing test, or a comparison that did not pass on both) | {n[3]} |',
        '',
        f'**Stories** with `required` criteria: {len(stories)}. Stories whose `required` criteria are all at the first two '
        f'levels: **{len(whole)}**, of which {len(on_two)} rest in part on the second, or on a criterion shown on both '
        f"in part ({', '.join(sorted(on_two)) or 'none'}).",
        '',
    ]
    if in_part:
        lines += ['Shown on both in part (the comparison shows what a page can; the entry says what only the new side '
                  'holds, and by which tests):', '']
        lines += [f"- `{r['id']}` ({', '.join(r['entries'])}): "
                  f"{'held on the new side by ' + str(len(r['new_only'])) + ' test(s)' if r['new_only'] else '**no new-side test carries its tag**'}"
                  for r in in_part] + ['']
    if in_part_unheld:
        lines += [f'{len(in_part_unheld)} of them have no new-side test carrying the tag; see the list above.', '']
    if n[3]:
        lines += ['Not shown:', ''] + [f"- `{r['id']}` {esc(r['text'])}" for r in result if r['level'] == 3] + ['']
    failing = [r for r in result if r['failing']]
    if failing:
        lines += ['Comparison tests that did not pass on both:', '']
        lines += [f"- `{r['id']}`: {esc('; '.join(r['failing']))}" for r in failing] + ['']
    lines += ['## Each criterion', '', '| Criterion | Level | Tests |', '|---|---|---|']
    for r in result:
        tests = (r['both'] + r['new_only']) if r['in_part'] else r['both'] if r['level'] == 1 else r['new_only']
        shown = '<br>'.join(esc(t) for t in tests[:4]) + (f'<br>… and {len(tests) - 4} more' if len(tests) > 4 else '')
        lvl = f"1, in part ({', '.join(r['entries'])})" if r['in_part'] else str(r['level'])
        lines.append(f"| `{r['id']}` {esc(r['text'][:140])}{'…' if len(r['text']) > 140 else ''} | {lvl} | {shown or '—'} |")
    return '\n'.join(lines) + '\n'


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('--classes', required=True)
    p.add_argument('--comparison', required=True)
    p.add_argument('--differences', required=True, help='docs/differences.md, for its one-side-only entries')
    p.add_argument('--junit', action='append', required=True)
    p.add_argument('--commit', required=True)
    p.add_argument('--runs', required=True, help='the runs the figures come from, as text for the report')
    p.add_argument('-o', '--output', required=True)
    a = p.parse_args(argv)
    required = required_rows(a.classes)
    comparison = json.load(open(a.comparison, encoding='utf-8'))
    cases = junit_cases(a.junit)
    if not cases:
        sys.exit('no test cases in the JUnit reports')
    result = levels(required, comparison, cases, one_side_only(a.differences))
    open(a.output, 'w', encoding='utf-8').write(report(result, comparison, a.commit, a.runs))
    n = {k: sum(1 for r in result if r['level'] == k) for k in (1, 2, 3)}
    part = sum(1 for r in result if r['in_part'])
    print(f"{len(result)} required: {n[1]} shown on both ({part} in part), {n[2]} new side only, {n[3]} not shown")


if __name__ == '__main__':
    main()
