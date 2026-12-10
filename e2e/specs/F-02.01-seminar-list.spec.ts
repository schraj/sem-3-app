import { test, expect } from '../fixtures.ts';

// F-02.01: the list of seminars (S-02.01.01, S-02.01.02).
test.describe('[S-02.01.01] See the coming seminars', () => {
  test('[S-02.01.01/1] a visitor who is not signed in can open the list of seminars @smoke', async ({ driver }) => {
    const list = await driver.openList();
    expect(list.askedToSignIn).toBe(false);
    expect(list.heading).toBe('Upcoming seminars');
  });
});
