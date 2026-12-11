import { describe, expect, it } from 'vitest';

import { checkBloodPressure, checkBloodSugar } from './vitals-rules';

describe('checkBloodPressure', () => {
  it('calls a normal reading normal', () => {
    expect(checkBloodPressure(118, 76).band).toBe('bp_normal');
    expect(checkBloodPressure(118, 76).severity).toBe('normal');
  });

  it('splits the raised bands the way the AHA categories do', () => {
    expect(checkBloodPressure(125, 75).band).toBe('bp_elevated');
    expect(checkBloodPressure(132, 78).band).toBe('bp_stage1');
    expect(checkBloodPressure(120, 85).band).toBe('bp_stage1');
    expect(checkBloodPressure(150, 95).band).toBe('bp_stage2');
    expect(checkBloodPressure(118, 92).band).toBe('bp_stage2');
  });

  it('treats a reading above 180/120 as urgent and says what to do', () => {
    const check = checkBloodPressure(185, 110);
    expect(check.severity).toBe('urgent');
    expect(check.emergencyKey).not.toBe('');
    expect(check.adviceKeys.length).toBeGreaterThan(1);
  });

  it('flags a low pressure', () => {
    expect(checkBloodPressure(85, 55).band).toBe('bp_low');
    expect(checkBloodPressure(85, 55).severity).toBe('low');
  });
});

describe('checkBloodSugar', () => {
  it('reads a fasting reading against the fasting bands', () => {
    expect(checkBloodSugar(88, 'fasting').band).toBe('sugar_normal');
    expect(checkBloodSugar(110, 'fasting').band).toBe('sugar_prediabetes');
    expect(checkBloodSugar(130, 'fasting').band).toBe('sugar_diabetes');
  });

  it('reads a non-fasting reading against the after-meal bands', () => {
    expect(checkBloodSugar(120, 'after_meal').band).toBe('sugar_normal');
    expect(checkBloodSugar(160, 'after_meal').band).toBe('sugar_high');
    expect(checkBloodSugar(230, 'after_meal').band).toBe('sugar_very_high');
  });

  it('flags a low sugar whatever the context', () => {
    expect(checkBloodSugar(65, 'random').band).toBe('sugar_low');
    expect(checkBloodSugar(65, 'fasting').severity).toBe('low');
  });

  it('treats a very low sugar as urgent and carries the emergency line', () => {
    const check = checkBloodSugar(48, 'fasting');
    expect(check.severity).toBe('urgent');
    expect(check.emergencyKey).not.toBe('');
  });

  it('always gives the reader at least one line to act on', () => {
    for (const value of [48, 65, 88, 110, 130, 160, 230]) {
      for (const context of ['fasting', 'after_meal', 'random'] as const) {
        expect(checkBloodSugar(value, context).adviceKeys.length).toBeGreaterThan(0);
      }
    }
  });
});
