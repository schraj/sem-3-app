import { describe, expect, it } from 'vitest';
import { dietaryNeeds } from '../../src/rules/text.ts';

describe('[S21] [QR-07] [S-02.02.04/2] [S-02.02.04/3a] [B-08] dietary needs as stored', () => {
  it('are trimmed of legacy\'s trim characters only', () => {
    expect(dietaryNeeds(' \t\n no nuts \r\n\0\x0B')).toBe('no nuts');
    expect(dietaryNeeds(' no nuts')).toBe(' no nuts');
    expect(dietaryNeeds('   ')).toBe('');
  });

  it('[S-02.02.04/3b] [S-02.02.04/4] keep the first 200 code points, never splitting a character', () => {
    expect(dietaryNeeds('a'.repeat(250))).toBe('a'.repeat(200));
    const thai = 'ก'.repeat(150);
    expect(dietaryNeeds(thai)).toBe(thai);
    const emoji = '🥜'.repeat(201);
    const kept = dietaryNeeds(emoji);
    expect([...kept]).toHaveLength(200);
    expect(kept).toBe('🥜'.repeat(200));
    expect(kept.isWellFormed()).toBe(true);
  });

  it('the limit is applied after trimming', () => {
    expect(dietaryNeeds(`${' '.repeat(10)}${'x'.repeat(200)}`)).toBe('x'.repeat(200));
  });
});
