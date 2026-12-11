#!/usr/bin/env python3
"""Trace the design's numbered statements and the quality requirements to the tests that name them.

Statements: paragraphs of docs/system-design.md that open with `**<id> …**`, where the id is the design's prefix and a
number (`S12`, `A3`; a ★ after the id marks a commitment). Quality requirements: table rows of
docs/quality-requirements.md that open with `| QR-<n> |`. Tests: test titles (`it(`/`test(`/`describe(` with a
string) in test files whose title carries `[<id>]`; a test inside a `describe` whose title carries the id counts too,
and a split part's tag (`[QR-02b]`) counts for its row (`QR-02`) when the part has no row of its own.
The link comes from the tests themselves, never from what a contract declares. Optional --junit reports add whether
each test passed in that run.

The bite column comes from --bites, a TSV the part review (stage 9.3) writes: `id`, `result` (`bites` or
`does not bite`), `break` (what was broken), `evidence` (the run or commit that shows it). A row with no entry reads
`not shown to bite`.

usage: trace.py [--repo .] [--design docs/system-design.md] [--qr docs/quality-requirements.md]
                [--bites docs/bites.tsv] [--junit GLOB ...] [--commit SHA] [-o docs/trace.md]
"""
import argparse, csv, glob, re, sys
from pathlib import Path
import xml.etree.ElementTree as ET

TEST_GLOBS = ["apps/**/*.test.ts", "apps/**/*.test.tsx", "packages/**/*.test.ts", "e2e/**/*.spec.ts", "e2e/**/*.test.ts", "tools/*.test.ts"]
STATEMENT = re.compile(r"^\*\*([A-Z]\d+′?)\s*(★)?\s*(.+?)\*\*\s*(.*)$")
QR_ROW = re.compile(r"^\|\s*(QR-\d+[a-z]?)\s*\|\s*(.+?)\s*\|")


def read_statements(text):
    stmts = {}
    for line in text.splitlines():
        m = STATEMENT.match(line)
        if m:
            stmts[m.group(1)] = (("★ " if m.group(2) else "") + m.group(3)).strip()
    return stmts


def read_qrs(text):
    qrs = {}
    for line in text.splitlines():
        m = QR_ROW.match(line)
        if m and m.group(1) not in qrs:
            qrs[m.group(1)] = re.sub(r"\*\*", "", m.group(2))
    return qrs


def junit_results(globs):
    results = {}
    for g in globs:
        for f in glob.glob(g, recursive=True):
            for tc in ET.parse(f).iter("testcase"):
                failed = any(c.tag in ("failure", "error") for c in tc)
                skipped = any(c.tag == "skipped" for c in tc)
                name = tc.get("name", "")
                prev = results.get(name)
                now = "skipped" if skipped else ("fail" if failed else "pass")
                results[name] = "fail" if "fail" in (prev, now) else now
    return results


CALL = re.compile(r"\b(it|test|describe)((?:\.\w+)*)\(")


def skip_string(text, i):
    """Index just past the string literal that starts at text[i] (a quote or backtick)."""
    q, i = text[i], i + 1
    while i < len(text):
        c = text[i]
        if c == "\\":
            i += 2
            continue
        if q == "`" and text.startswith("${", i):
            i = match_close(text, i + 1) + 1
            continue
        if c == q:
            return i + 1
        i += 1
    return i


def match_close(text, i):
    """Index of the bracket that closes the one at text[i], skipping strings and comments."""
    pairs = {"(": ")", "{": "}", "[": "]"}
    stack = [pairs[text[i]]]
    i += 1
    while i < len(text) and stack:
        c = text[i]
        if c in "'\"`":
            i = skip_string(text, i)
            continue
        if text.startswith("//", i):
            i = text.find("\n", i)
            i = len(text) if i < 0 else i
            continue
        if text.startswith("/*", i):
            i = text.find("*/", i)
            i = len(text) if i < 0 else i + 2
            continue
        if c in pairs:
            stack.append(pairs[c])
        elif stack and c == stack[-1]:
            stack.pop()
            if not stack:
                return i
        i += 1
    return len(text) - 1


def read_title(text, i):
    """The string literal at text[i] (after spaces), or None."""
    while i < len(text) and text[i].isspace():
        i += 1
    if i < len(text) and text[i] in "'\"`":
        end = skip_string(text, i)
        return text[i + 1:end - 1]
    return None


def calls(text):
    """Every test or describe call: (kind, title, start, end of the call, line). `.each(table)(title, …)` is read too."""
    out = []
    for m in CALL.finditer(text):
        kind, chain = m.group(1), m.group(2)
        if kind == "test" and chain.startswith(".describe"):  # Playwright's test.describe(…)
            kind = "describe"
        elif chain and not re.fullmatch(r"(?:\.(?:only|skip|todo|fixme|fails|concurrent|sequential|serial|each|parallel))*", chain):
            continue  # test.use(…), test.beforeEach(…), expect.poll and the like are not tests
        if ".each" in chain:  # it.each(rows)('title', fn): the title follows the table
            close = match_close(text, m.end() - 1)
            j = close + 1
            while j < len(text) and text[j].isspace():
                j += 1
            if j >= len(text) or text[j] != "(":
                continue
            title, open_at = read_title(text, j + 1), j
        else:
            title, open_at = read_title(text, m.end()), m.end() - 1
        if title is None:
            continue
        end = match_close(text, open_at)
        out.append((kind, title, m.start(), end, text.count("\n", 0, m.start()) + 1))
    return out


def tags(title):
    return set(re.findall(r"\[([A-Z]+-?\d+[a-z]?′?)\]", title))


def find_tests(repo, ids):
    """For each id, the tests whose own title or an enclosing describe's title carries `[id]`."""
    hits = {k: [] for k in ids}
    for pat in TEST_GLOBS:
        for f in sorted(repo.glob(pat)):
            if "node_modules" in f.parts:
                continue
            text = f.read_text(errors="replace")
            found = calls(text)
            describes = [(s, e, tags(t)) for k, t, s, e, _ in found if k == "describe"]
            for kind, title, start, _, line in found:
                if kind == "describe":
                    continue
                inherited = set().union(*[t for s, e, t in describes if s < start <= e]) if describes else set()
                for tag in sorted(tags(title) | inherited):
                    # a split part (QR-02b) holds its row (QR-02) when the part has no row of its own
                    sid = tag if tag in hits else re.sub(r"^(QR-\d+)[a-z]$", r"\1", tag)
                    entry = (f"{f.relative_to(repo)}:{line}", title)
                    if sid in hits and entry not in hits[sid]:
                        hits[sid].append(entry)
    return hits


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo", default=".")
    ap.add_argument("--design", default="docs/system-design.md")
    ap.add_argument("--qr", default="docs/quality-requirements.md")
    ap.add_argument("--bites", default="docs/bites.tsv")
    ap.add_argument("--junit", nargs="*", default=[])
    ap.add_argument("--commit", default="")
    ap.add_argument("-o", "--out", default="docs/trace.md")
    a = ap.parse_args(argv)
    repo = Path(a.repo)
    stmts = read_statements((repo / a.design).read_text())
    qrs = read_qrs((repo / a.qr).read_text()) if (repo / a.qr).exists() else {}
    rows = {**stmts, **qrs}
    bites = {}
    if (repo / a.bites).exists():
        with open(repo / a.bites, newline="") as fh:
            for r in csv.DictReader(fh, delimiter="\t"):
                bites.setdefault(r["id"], []).append(r)
    results = junit_results(a.junit)
    hits = find_tests(repo, rows)

    def result_of(title):
        # exact: the report's name is the title, or ends with it after a describe (Vitest " > ", Playwright " › ");
        # a template literal's ${…} stands for at least one character, an each-table's %s/$name for one value
        pat = re.escape(title)
        pat = re.sub(r"\\\$\\\{.*?\\\}", ".+", pat)
        pat = re.sub(r"%[sdifjo#%]|\\\$\w+", ".+", pat)
        rx = re.compile(r"(?:^|.* > |.* › )" + pat + r"$")
        got = [v for k, v in results.items() if rx.match(k)]
        if not got:
            return None
        return "fail" if "fail" in got else ("pass" if "pass" in got else "skipped")

    def bite_cell(sid):
        b = bites.get(sid)
        if not b:
            return "not shown to bite"
        return "<br>".join(f"**{r['result']}**: {r['break']} ({r['evidence']})" for r in b)

    out = ["# Trace: design statements and quality requirements → tests", ""]
    if a.commit:
        out += [f"True at commit `{a.commit}`.", ""]
    out += ["Generated by `.claude/tools/trace.py` from the test titles (a test holds an id when its title, or the title of a "
            "`describe` around it, carries `[<id>]`), not from contracts; the bite column from `docs/bites.tsv` (stage 9.3). "
            "Do not edit by hand.", ""]
    for heading, ids in (("Statements of the design", stmts), ("Quality requirements", qrs)):
        out += [f"## {heading}", "", "| Id | Tests (file:line, title, result) | Bite check |", "|---|---|---|"]
        for sid, text in ids.items():
            cell = "<br>".join(f"`{loc}` {t.replace('|', '\\|')}" + (f" — **{r}**" if (r := result_of(t)) else "")
                               for loc, t in hits[sid]) or "**none**"
            short = text[:90] + ("…" if len(text) > 90 else "")
            out.append(f"| **{sid}** {short.replace('|', '\\|')} | {cell} | {bite_cell(sid)} |")
        out.append("")
    none = [s for s in rows if not hits[s]]
    not_bitten = [s for s in rows if s not in bites or not any(r["result"] == "bites" for r in bites[s])]
    out += [f"## Without a test ({len(none)})", ""] + [f"- **{s}**: {rows[s][:120]}" for s in none] + [""]
    out += [f"## Not shown to bite ({len(not_bitten)})", ""] + [f"- **{s}**" for s in not_bitten] + [""]
    (repo / a.out).write_text("\n".join(out))
    print(f"{len(stmts)} statements and {len(qrs)} quality requirements; {len(rows) - len(none)} with tests, "
          f"{len(none)} without; {len(rows) - len(not_bitten)} shown to bite")


if __name__ == "__main__":
    sys.exit(main())
