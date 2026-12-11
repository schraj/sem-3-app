"""Tests of trace.py on a throwaway repository: python3 -m unittest .claude/tools/test_trace.py"""
import sys, tempfile, textwrap, unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import trace as tr  # noqa: E402  (this directory's trace.py, ahead of the standard library's)

DESIGN = """# Design

**S1 ★ Rules live in the core.** Text.

**S2 One rule per fact.** Text.
"""
QR = """| Id | Requirement | Seen | Test |
|---|---|---|---|
| QR-01 | **Lockout values.** Five. | x | y |
| QR-02 | **Locked attempts.** Not counted. | x | y |
"""
CORE_TEST = """
import { describe, it } from 'vitest';
// it('[S2] a call in a comment is not a test', () => {});
const s = "it('[S2] nor is one in a string', () => {})";
describe('[S1] outer', () => {
  describe('inner', () => {
    it('same title', () => {});
  }, 5_000);
  it.each(['a', 'b'])('%s is [QR-01] limited', () => {});
});
it('[QR-02b] a split part', () => {});
it('[S2] after the describe', () => {});
it('[S2] twin', () => {});
it('[S2] the site\\'s zone', () => {});
"""
OTHER_TEST = """
import { describe, it } from 'vitest';
describe('[S2] elsewhere', () => {
  it('same title', () => {});
});
it('[S2] twin', () => {});
"""
SPEC = """
import { test } from '../fixtures.ts';
const nonce = (csp: string) => /'nonce-([^']+)'/.exec(csp)?.[1];
const half = 4 / 2, other = half / 1; // a division is not a pattern
test.describe('[S1] a page', () => {
  test.use({ javaScriptEnabled: false });
  test.beforeEach(async () => {});
  test(`shows ${'x'}`, async () => {});
});
test.describe('[S2] after a pattern with a quote', () => {
  test('is read', async () => {});
});
const title = 'from a variable';
test(title, async () => {});
"""
JUNIT = """<testsuites>
<testsuite name="test/a.test.ts"><testcase classname="test/a.test.ts" name="[S1] outer &gt; inner &gt; same title"/>
<testcase classname="test/a.test.ts" name="[S1] outer &gt; a is [QR-01] limited"/>
<testcase classname="test/a.test.ts" name="[S1] outer &gt; b is [QR-01] limited"><failure/></testcase>
<testcase classname="test/a.test.ts" name="[QR-02b] a split part"/>
<testcase classname="test/a.test.ts" name="[S2] after the describe"/>
<testcase classname="test/a.test.ts" name="[S2] twin"/>
<testcase classname="test/a.test.ts" name="[S2] the site's zone"/></testsuite>
<testsuite name="test/b.test.ts"><testcase classname="test/b.test.ts" name="[S2] elsewhere &gt; same title"><failure/></testcase>
<testcase classname="test/b.test.ts" name="[S2] twin"><failure/></testcase></testsuite>
<testsuite name="checks/p.spec.ts"><testcase classname="checks/p.spec.ts" name="[S1] a page › shows one"/></testsuite>
</testsuites>
"""


class TraceTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        r = self.repo = Path(self.dir.name)
        (r / "docs").mkdir()
        (r / "docs/system-design.md").write_text(DESIGN)
        (r / "docs/quality-requirements.md").write_text(QR)
        (r / "packages/core/test").mkdir(parents=True)
        (r / "packages/core/test/a.test.ts").write_text(textwrap.dedent(CORE_TEST))
        (r / "packages/core/test/b.test.ts").write_text(textwrap.dedent(OTHER_TEST))
        (r / "e2e/checks").mkdir(parents=True)
        (r / "e2e/checks/p.spec.ts").write_text(textwrap.dedent(SPEC))
        (r / "junit.xml").write_text(JUNIT)
        tr.main(["--repo", str(r), "--junit", str(r / "junit.xml"), "-o", "docs/trace.md"])
        self.out = (r / "docs/trace.md").read_text()

    def tearDown(self):
        self.dir.cleanup()

    def row(self, sid):
        return next(l for l in self.out.splitlines() if l.startswith(f"| **{sid}**"))

    def test_statements_and_requirements_are_read_with_the_commitment_mark(self):
        self.assertIn("★ Rules live in the core.", self.row("S1"))
        self.assertIn("Lockout values.", self.row("QR-01"))

    def test_a_describe_passes_its_ids_to_nested_tests_and_ends_at_its_bracket(self):
        self.assertIn("same title — **pass**", self.row("S1"))        # a.test.ts's, not b.test.ts's failure
        self.assertNotIn("after the describe", self.row("S1"))       # the describe closed with `}, 5_000)` ended

    def test_same_title_in_another_file_keeps_its_own_result(self):
        self.assertIn("same title — **fail**", self.row("S2"))        # b.test.ts's own failure
        row = self.row("S2")
        self.assertIn("a.test.ts:13` [S2] twin — **pass**", row)     # the same full name in two files: each its own
        self.assertIn("b.test.ts:6` [S2] twin — **fail**", row)

    def test_an_escaped_quote_is_read_as_the_runner_reads_it(self):
        self.assertIn("[S2] the site's zone — **pass**", self.row("S2"))

    def test_each_tables_and_placeholders(self):
        self.assertIn("%s is [QR-01] limited — **fail**", self.row("QR-01"))  # one value of the table failed

    def test_playwright_describe_and_template_titles(self):
        self.assertIn("shows ${'x'} — **pass**", self.row("S1"))
        self.assertNotIn("javaScriptEnabled", self.out)

    def test_a_quote_inside_a_pattern_hides_nothing(self):
        self.assertIn("p.spec.ts:11` is read", self.row("S2"))

    def test_a_call_whose_title_cannot_be_read_is_reported(self):
        self.assertIn("Calls the tool could not read (1)", self.out)
        self.assertIn("`e2e/checks/p.spec.ts:14`", self.out)

    def test_a_call_the_masking_hides_is_still_reported(self):
        real = tr.code_mask
        tr.code_mask = lambda text: [False] * (len(text) + 1)   # a masking that hides every call
        try:
            hits, unread = tr.find_tests(self.repo, {"S1": None})
        finally:
            tr.code_mask = real
        self.assertEqual(hits["S1"], [])
        self.assertIn("packages/core/test/a.test.ts:5", unread)   # the outer describe

    def test_a_call_in_a_block_comment_is_not_reported(self):
        (self.repo / "packages/core/test/c.test.ts").write_text("/*\nit('[S1] commented out', () => {});\n*/\n")
        _, unread = tr.find_tests(self.repo, {"S1": None})
        self.assertFalse([u for u in unread if "c.test.ts" in u])

    def test_split_part_counts_for_its_row(self):
        self.assertIn("a split part — **pass**", self.row("QR-02"))

    def test_calls_in_comments_or_strings_are_not_tests(self):
        self.assertNotIn("in a comment", self.out)
        self.assertNotIn("nor is one in a string", self.out)

    def test_bites_default_to_not_shown(self):
        self.assertIn("not shown to bite", self.row("S2"))


if __name__ == "__main__":
    unittest.main()
