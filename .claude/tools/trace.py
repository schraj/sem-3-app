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
    """(classname, name) -> pass | fail | skipped, over every report. Vitest names a test `describe > title` and gives
    the file within its package as classname; Playwright names it `describe › title` with the file within its test
    root."""
    results = {}
    for g in globs:
        for f in glob.glob(g, recursive=True):
            for tc in ET.parse(f).iter("testcase"):
                failed = any(c.tag in ("failure", "error") for c in tc)
                skipped = any(c.tag == "skipped" for c in tc)
                key = (tc.get("classname", ""), tc.get("name", ""))
                prev = results.get(key)
                now = "skipped" if skipped else ("fail" if failed else "pass")
                results[key] = "fail" if "fail" in (prev, now) else now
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


# A `/` starts a regular expression, not a division, after one of these characters or words (enough for test files).
REGEX_AFTER_CHARS = "(,=:[!&|?{};+-*%<>~^"
REGEX_AFTER_WORDS = ("return", "typeof", "case", "in", "of", "new", "delete", "void", "throw", "else", "do", "yield", "await")


def starts_regex(text, i):
    """Whether the `/` at text[i] (not `//` or `/*`) opens a regular-expression literal."""
    j = i - 1
    while j >= 0 and text[j] in " \t":
        j -= 1
    if j < 0 or text[j] in "\r\n" or text[j] in REGEX_AFTER_CHARS:
        return True
    word = re.search(r"([A-Za-z_$][\w$]*)$", text[:j + 1])
    return bool(word) and word.group(1) in REGEX_AFTER_WORDS


def skip_regex(text, i):
    """Index just past the regular-expression literal that starts at text[i], flags included; a quote inside it is
    part of the pattern. It never runs past the end of its line."""
    i, in_class = i + 1, False
    while i < len(text) and text[i] not in "\r\n":
        c = text[i]
        if c == "\\":
            i += 2
            continue
        if c == "[":
            in_class = True
        elif c == "]":
            in_class = False
        elif c == "/" and not in_class:
            i += 1
            while i < len(text) and (text[i].isalnum() or text[i] == "_"):
                i += 1
            return i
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
        if c == "/" and starts_regex(text, i):
            i = skip_regex(text, i)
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
        # the title as the test runner sees it: an escaped quote or backslash stands for itself
        return re.sub(r"\\(['\"`\\])", r"\1", text[i + 1:end - 1])
    return None


def code_mask(text):
    """For each index, whether it is code (not inside a comment, a string literal or a regular-expression literal)."""
    mask = [True] * len(text)
    i = 0
    while i < len(text):
        if text.startswith("//", i):
            j = text.find("\n", i)
            j = len(text) if j < 0 else j
        elif text.startswith("/*", i):
            j = text.find("*/", i)
            j = len(text) if j < 0 else j + 2
        elif text[i] in "'\"`":
            j = skip_string(text, i)
        elif text[i] == "/" and starts_regex(text, i):
            j = skip_regex(text, i)
        else:
            i += 1
            continue
        for k in range(i, j):
            mask[k] = False
        i = j
    return mask


def calls(text):
    """Every test or describe call: (kind, title, start, end of the call, line, describe path). `.each(table)(title, …)`
    is read too; a call written inside a comment or a string is not a call."""
    out = []
    code = code_mask(text)
    for m in CALL.finditer(text):
        if not code[m.start()]:
            continue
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


# A line that opens with a test or describe call: each must be read as one, or be reported as not read.
BLOCK_COMMENT = re.compile(r"^[ \t]*/\*.*?\*/", re.M | re.S)


def block_comments(text):
    """Whether a position lies in a block comment that opens on its own line. The guard on unread calls uses this, and
    not `code_mask`, so that a call the reader's masking wrongly hides is still listed: a line that opens with a test
    call is code unless such a comment holds it."""
    spans = [(m.start(), m.end()) for m in BLOCK_COMMENT.finditer(text)]
    return lambda at: any(s <= at < e for s, e in spans)


LINE_CALL = re.compile(r"^[ \t]*(?:it|test|describe)(?:\.(?:only|skip|todo|fixme|fails|concurrent|sequential|serial|each|parallel|describe))*[ \t]*\(", re.M)


def find_tests(repo, ids):
    """For each id, the tests whose own title or an enclosing describe's title carries `[id]`; and the lines that open
    with a test or describe call the reader did not read (a title it cannot read, or a call its masking hid)."""
    hits = {k: [] for k in ids}
    unread = []
    for pat in TEST_GLOBS:
        for f in sorted(repo.glob(pat)):
            if "node_modules" in f.parts:
                continue
            text = f.read_text(errors="replace")
            found = calls(text)
            starts = {start for _, _, start, _, _ in found}
            in_comment = block_comments(text)
            for m in LINE_CALL.finditer(text):
                at = m.start() + len(m.group(0)) - len(m.group(0).lstrip())
                if not in_comment(at) and at not in starts:
                    unread.append(f"{f.relative_to(repo)}:{text.count(chr(10), 0, at) + 1}")
            describes = [(s, e, t) for k, t, s, e, _ in found if k == "describe"]
            for kind, title, start, _, line in found:
                if kind == "describe":
                    continue
                around = [t for s, e, t in describes if s < start <= e]  # outermost first (they are found in order)
                inherited = set().union(*[tags(t) for t in around]) if around else set()
                for tag in sorted(tags(title) | inherited):
                    # a split part (QR-02b) holds its row (QR-02) when the part has no row of its own
                    sid = tag if tag in hits else re.sub(r"^(QR-\d+)[a-z]$", r"\1", tag)
                    entry = (f"{f.relative_to(repo)}:{line}", title, str(f.relative_to(repo)), tuple(around))
                    if sid in hits and entry not in hits[sid]:
                        hits[sid].append(entry)
    return hits, unread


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
    hits, unread = find_tests(repo, rows)

    def pattern(text):
        # a template literal's ${…} stands for one value, as does an each-table's %s or $name
        p = re.escape(text)
        p = re.sub(r"\\\$\\\{.*?\\\}", ".+?", p)
        return re.sub(r"%[sdifjo#%]|\\\$\w+", ".+?", p)

    def result_of(path, around, title):
        # the report's file must be this file (its classname is the path within the package or the test root), and its
        # name the test's describe path and title, joined as Vitest (" > ") or Playwright (" › ") join them
        segs = [pattern(t) for t in (*around, title)]
        rx = re.compile("^(?:" + " > ".join(segs) + "|" + " › ".join(segs) + ")$")
        got = [v for (cls, name), v in results.items()
               if cls and (path == cls or path.endswith("/" + cls)) and rx.match(name)]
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
            cell = "<br>".join(f"`{loc}` {t.replace('|', '\\|')}" + (f" — **{r}**" if (r := result_of(path, around, t)) else "")
                               for loc, t, path, around in hits[sid]) or "**none**"
            short = text[:90] + ("…" if len(text) > 90 else "")
            out.append(f"| **{sid}** {short.replace('|', '\\|')} | {cell} | {bite_cell(sid)} |")
        out.append("")
    none = [s for s in rows if not hits[s]]
    not_bitten = [s for s in rows if s not in bites or not any(r["result"] == "bites" for r in bites[s])]
    out += [f"## Without a test ({len(none)})", ""] + [f"- **{s}**: {rows[s][:120]}" for s in none] + [""]
    out += [f"## Not shown to bite ({len(not_bitten)})", ""] + [f"- **{s}**" for s in not_bitten] + [""]
    out += [f"## Calls the tool could not read ({len(unread)})", "",
            "Lines that open with a test or describe call that was not read as one; their tags are not counted above.", ""]
    out += [f"- `{u}`" for u in unread] + [""]
    (repo / a.out).write_text("\n".join(out))
    print(f"{len(stmts)} statements and {len(qrs)} quality requirements; {len(rows) - len(none)} with tests, "
          f"{len(none)} without; {len(rows) - len(not_bitten)} shown to bite; {len(unread)} calls not read")


if __name__ == "__main__":
    sys.exit(main())
