"""Tests of parity-levels.py: cd .claude/tools && python3 -m unittest test_parity_levels"""
import importlib.util
import pathlib
import unittest

spec = importlib.util.spec_from_file_location('parity_levels', pathlib.Path(__file__).with_name('parity-levels.py'))
pl = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pl)

REQUIRED = [
    {'story': 'S-01.01.01', 'criterion': '1', 'text': 'signs in'},
    {'story': 'S-01.01.01', 'criterion': '1a', 'text': 'a part'},
    {'story': 'S-02.02.03', 'criterion': '1', 'text': 'stores'},
    {'story': 'QR', 'criterion': 'QR-04', 'text': 'never deleted'},
]


def comparison(*rows):
    return {'rows': [{'test': t, 'class': c, 'approved': a} for t, c, a in rows]}


def levels(cmp, cases):
    return {r['id']: r['level'] for r in pl.levels(REQUIRED, cmp, cases)}


class Levels(unittest.TestCase):
    def test_a_comparison_that_passed_on_both_is_level_one(self):
        cmp = comparison(('specs/a.spec.ts :: [S-01.01.01] Sign in › [S-01.01.01/1] signs in', 'parity', None))
        self.assertEqual(levels(cmp, [])['S-01.01.01/1'], 1)

    def test_tags_match_exactly(self):
        cmp = comparison(('specs/a.spec.ts :: [S-01.01.01] Sign in › [S-01.01.01/1] signs in', 'parity', None))
        got = levels(cmp, [('x.test.ts', '[S-01.01.01/1ab] near miss', True, 'core.xml')])
        self.assertEqual(got['S-01.01.01/1a'], 3)

    def test_a_regression_is_not_level_one_and_does_not_count_as_new_side(self):
        cmp = comparison(('specs/a.spec.ts :: [S-01.01.01] Sign in › [S-01.01.01/1] signs in', 'regression', None))
        cases = [('specs/a.spec.ts', '[S-01.01.01] Sign in › [S-01.01.01/1] signs in', True, 'new-1.xml')]
        self.assertEqual(levels(cmp, cases)['S-01.01.01/1'], 3)

    def test_an_approved_exception_is_level_one(self):
        cmp = comparison(('specs/a.spec.ts :: X › [S-01.01.01/1] signs in', 'divergence', {'kind': 'legacy-bug'}))
        self.assertEqual(levels(cmp, [])['S-01.01.01/1'], 1)

    def test_a_passing_new_side_test_is_level_two_and_a_failing_one_holds_nothing(self):
        cases = [('test/b.test.ts', 'booking > [S-02.02.03/1] stores the name', True, 'core.xml'),
                 ('test/b.test.ts', '[QR-04] never deleted', False, 'core.xml')]
        got = levels(comparison(), cases)
        self.assertEqual((got['S-02.02.03/1'], got['QR-04']), (2, 3))

    def test_the_report_counts_stories_resting_on_level_two(self):
        cmp = comparison(('specs/a.spec.ts :: S › [S-01.01.01/1] [S-01.01.01/1a] x', 'parity', None))
        cases = [('test/b.test.ts', '[S-02.02.03/1] stores', True, 'core.xml')]
        result = pl.levels(REQUIRED, cmp, cases)
        cmp['counts'] = {'parity': 1, 'regression': 0, 'divergence': 0, 'broken': 0, 'not run': 0, 'pending': 0}
        cmp.update(unapproved=0, stale_exceptions=[], stale_pending_allowed=[])
        text = pl.report(result, cmp, 'abc1234', 'run 1')
        self.assertIn('all at the first two levels: **2**, of which 1 rest in part on the second (S-02.02.03)', text)
        self.assertIn('| 3. Not tested | 1 |', text)


if __name__ == '__main__':
    unittest.main()
