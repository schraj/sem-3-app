# /// script
# requires-python = ">=3.10"
# dependencies = ["pyyaml>=6"]
# ///
"""Tests of the evidence gate's reading of test titles: `uv run .agentic/skills/contract/scripts/test_evidence_gate.py`."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from evidence_gate import names_in_source  # noqa: E402


class NamesInSource(unittest.TestCase):
    def test_a_plain_title(self):
        self.assertTrue(names_in_source("it('refuses an empty name', () => {});", "refuses an empty name"))
        self.assertFalse(names_in_source("it('refuses an empty name', () => {});", "refuses a name"))

    def test_an_escaped_quote(self):
        src = "it('the list\\'s form: short names', () => {});\nit(\"say \\\"hi\\\"\", () => {});"
        self.assertTrue(names_in_source(src, "the list's form: short names"))
        self.assertTrue(names_in_source(src, 'say "hi"'))
        self.assertFalse(names_in_source(src, "the lists form: short names"))

    def test_a_template_title(self):
        src = "for (const p of pages) test(`accessibility: ${p.name}`, async () => {});"
        self.assertTrue(names_in_source(src, "accessibility: seminar list"))
        self.assertFalse(names_in_source(src, "usability: seminar list"))

    def test_a_parametrised_title(self):
        src = ("// the site's cases\n"
               "it.each(rows)('%s with Sec-Fetch-Site %s and Origin %s: %s', (m, s, o, ok) => {});\n"
               "it.each(objs)('$method is refused', () => {});")
        self.assertTrue(names_in_source(src, "POST with Sec-Fetch-Site undefined and Origin https://evil.example: false"))
        self.assertTrue(names_in_source(src, "PUT is refused"))
        self.assertFalse(names_in_source(src, "POST with Origin https://evil.example: false"))

    def test_a_bare_placeholder_matches_nothing(self):
        self.assertFalse(names_in_source("const f = format('%s', x);", "any title at all"))


if __name__ == "__main__":
    unittest.main()
