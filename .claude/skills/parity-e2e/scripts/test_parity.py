#!/usr/bin/env python3
# /// script
# requires-python = ">=3.10"
# dependencies = ["pyyaml>=6"]
# ///
"""Tests of parity.py compare: uv run .agentic/skills/parity-e2e/scripts/test_parity.py"""
import argparse
import importlib.util
import pathlib
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('parity', pathlib.Path(__file__).with_name('parity.py'))
parity = importlib.util.module_from_spec(spec)
spec.loader.exec_module(parity)

CASE = '<testcase classname="specs/F-01.01-a.spec.ts" name="[S-01.01.01] A › [S-01.01.01/1] t" time="1"></testcase>'


def report(d: str, name: str, cases: list[str]) -> str:
    p = pathlib.Path(d, name)
    p.write_text(f'<?xml version="1.0"?><testsuites><testsuite name="s">{"".join(cases)}</testsuite></testsuites>')
    return str(p)


def compare(legacy: str, new: str) -> int:
    a = argparse.Namespace(result=[f'legacy={legacy}', f'new={new}'], baseline='legacy', exceptions=None,
                           pending_allowed=None, requirements=None, epics=None, exclude=None, summary=None, json=None)
    return parity.cmd_compare(a)


class Compare(unittest.TestCase):
    def test_a_test_in_parity_passes(self):
        with tempfile.TemporaryDirectory() as d:
            self.assertEqual(compare(report(d, 'l.xml', [CASE]), report(d, 'n.xml', [CASE])), 0)

    def test_a_comparison_of_no_tests_fails(self):
        with tempfile.TemporaryDirectory() as d:
            self.assertEqual(compare(report(d, 'l.xml', []), report(d, 'n.xml', [])), 1)

    def test_a_test_missing_on_the_new_side_fails(self):
        with tempfile.TemporaryDirectory() as d:
            self.assertEqual(compare(report(d, 'l.xml', [CASE]), report(d, 'n.xml', [])), 1)


if __name__ == '__main__':
    unittest.main()
