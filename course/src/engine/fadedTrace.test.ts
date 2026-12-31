import { describe, expect, it } from 'vitest';
import { FADED_EXPECTED, gradeFaded } from '../components/TraceExercises';

describe('faded trace grading', () => {
  it('expected values match the simulator trace arithmetic', () => {
    expect(FADED_EXPECTED).toEqual({
      'ssp-after-jal-fib2': '0x1ff0',
      'shadow-top-after-fib2-sspush2': '0x4058',
      'ssp-after-fib2-return': '0x1ff8',
    });
  });

  it('exact hex answers grade true', () => {
    expect(gradeFaded({ ...FADED_EXPECTED })).toEqual({
      'ssp-after-jal-fib2': true,
      'shadow-top-after-fib2-sspush2': true,
      'ssp-after-fib2-return': true,
    });
  });

  it('accepts uppercase hex, surrounding whitespace, bare hex, and decimal equivalents', () => {
    expect(gradeFaded({
      'ssp-after-jal-fib2': '0X1FF0',
      'shadow-top-after-fib2-sspush2': ' 0x4058 ',
      'ssp-after-fib2-return': '1ff8',
    })).toEqual({
      'ssp-after-jal-fib2': true,
      'shadow-top-after-fib2-sspush2': true,
      'ssp-after-fib2-return': true,
    });
    // 0x1ff0 = 8176, 0x4058 = 16472, 0x1ff8 = 8184.
    expect(gradeFaded({
      'ssp-after-jal-fib2': '8176',
      'shadow-top-after-fib2-sspush2': '16472',
      'ssp-after-fib2-return': '8184',
    })).toEqual({
      'ssp-after-jal-fib2': true,
      'shadow-top-after-fib2-sspush2': true,
      'ssp-after-fib2-return': true,
    });
  });

  it('wrong values grade false, per cell', () => {
    const graded = gradeFaded({
      'ssp-after-jal-fib2': '0x1ff8',
      'shadow-top-after-fib2-sspush2': '0x4058',
      'ssp-after-fib2-return': '0x2000',
    });
    expect(graded['ssp-after-jal-fib2']).toBe(false);
    expect(graded['shadow-top-after-fib2-sspush2']).toBe(true);
    expect(graded['ssp-after-fib2-return']).toBe(false);
  });

  it('missing answers grade false (never throw)', () => {
    expect(gradeFaded({})).toEqual({
      'ssp-after-jal-fib2': false,
      'shadow-top-after-fib2-sspush2': false,
      'ssp-after-fib2-return': false,
    });
    const partial = gradeFaded({ 'ssp-after-jal-fib2': '0x1ff0' });
    expect(partial['ssp-after-jal-fib2']).toBe(true);
    expect(partial['shadow-top-after-fib2-sspush2']).toBe(false);
  });
});
