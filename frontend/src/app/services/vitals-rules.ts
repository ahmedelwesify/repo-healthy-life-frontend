/**
 * Which band a blood-pressure or blood-sugar reading falls into, and the lines
 * that tell the reader what to do about it.
 *
 * The bands come from the published categories, not from a guess:
 *
 *   blood pressure - American Heart Association, "Understanding Blood Pressure
 *   Readings" (reviewed Aug 2025): normal under 120/80, elevated 120-129 over
 *   under 80, stage 1 130-139 or 80-89, stage 2 140+ or 90+, and a reading
 *   above 180/120 that needs a second check and a doctor the same day.
 *
 *   blood sugar - American Diabetes Association diagnosis page (fasting under
 *   100 normal, 100-125 pre-diabetes, 126+ diabetes; two hours after a meal
 *   under 140 expected, 140-199 raised, 200+ high) and the hypoglycemia page
 *   (under 70 is low, treated with 15 g of fast carbohydrate and a recheck
 *   after 15 minutes).
 *
 * A home meter is not a lab measurement, so a band here is a prompt to check,
 * never a diagnosis, and the card says so on screen.
 */

export type VitalsSeverity = 'normal' | 'watch' | 'high' | 'urgent' | 'low';

export type SugarContext = 'fasting' | 'after_meal' | 'random' | undefined;

/** One band: what it is called, how loud it is, and what to do about it. */
export interface VitalsCheck {
  /** Stable band name, for tests and for telling two warnings apart. */
  band: string;
  severity: VitalsSeverity;
  /** i18n key of the band label shown in the chip. */
  labelKey: string;
  /** i18n keys of the "what to do" lines, in reading order. */
  adviceKeys: readonly string[];
  /** i18n key of the one line that means call for help; '' when there is none. */
  emergencyKey: string;
}

const NO_EMERGENCY = '';

/** The band for one blood-pressure reading. */
export function checkBloodPressure(systolic: number, diastolic: number): VitalsCheck {
  if (systolic > 180 || diastolic > 120) {
    return {
      band: 'bp_crisis',
      severity: 'urgent',
      labelKey: 'vitalsBand_bp_crisis',
      adviceKeys: ['adviceBpCrisisRepeat', 'adviceBpCrisisToday'],
      emergencyKey: 'emergencyBpCrisis',
    };
  }

  if (systolic >= 140 || diastolic >= 90) {
    return {
      band: 'bp_stage2',
      severity: 'high',
      labelKey: 'vitalsBand_bp_stage2',
      adviceKeys: ['adviceBpStage2Repeat', 'adviceBpStage2Day', 'adviceBpStage2Doctor'],
      emergencyKey: NO_EMERGENCY,
    };
  }

  if (systolic >= 130 || diastolic >= 80) {
    return {
      band: 'bp_stage1',
      severity: 'high',
      labelKey: 'vitalsBand_bp_stage1',
      adviceKeys: ['adviceBpStage1Repeat', 'adviceBpStage1Habits', 'adviceBpStage1Week'],
      emergencyKey: NO_EMERGENCY,
    };
  }

  if (systolic >= 120) {
    return {
      band: 'bp_elevated',
      severity: 'watch',
      labelKey: 'vitalsBand_bp_elevated',
      adviceKeys: ['adviceBpElevatedAlone', 'adviceBpElevatedHabits'],
      emergencyKey: NO_EMERGENCY,
    };
  }

  if (systolic < 90 || diastolic < 60) {
    return {
      band: 'bp_low',
      severity: 'low',
      labelKey: 'vitalsBand_bp_low',
      adviceKeys: ['adviceBpLowSymptoms', 'adviceBpLowMedicine'],
      emergencyKey: NO_EMERGENCY,
    };
  }

  return {
    band: 'bp_normal',
    severity: 'normal',
    labelKey: 'vitalsBand_normal',
    adviceKeys: ['adviceBpNormal'],
    emergencyKey: NO_EMERGENCY,
  };
}

/** The band for one blood-sugar reading; the context changes the fasting bands. */
export function checkBloodSugar(value: number, context: SugarContext): VitalsCheck {
  if (value < 54) {
    return {
      band: 'sugar_very_low',
      severity: 'urgent',
      labelKey: 'vitalsBand_sugar_very_low',
      adviceKeys: ['adviceSugarLowEat', 'adviceSugarLowRepeat'],
      emergencyKey: 'emergencySugarVeryLow',
    };
  }

  if (value < 70) {
    return {
      band: 'sugar_low',
      severity: 'low',
      labelKey: 'vitalsBand_sugar_low',
      adviceKeys: ['adviceSugarLowEat', 'adviceSugarLowAfter', 'adviceSugarLowDoctor'],
      emergencyKey: NO_EMERGENCY,
    };
  }

  if (context === 'fasting') {
    if (value <= 99) {
      return {
        band: 'sugar_normal',
        severity: 'normal',
        labelKey: 'vitalsBand_normal',
        adviceKeys: ['adviceSugarNormal'],
        emergencyKey: NO_EMERGENCY,
      };
    }

    if (value <= 125) {
      return {
        band: 'sugar_prediabetes',
        severity: 'watch',
        labelKey: 'vitalsBand_sugar_prediabetes',
        adviceKeys: ['adviceSugarPrediabetesLab', 'adviceSugarPrediabetesHabits', 'adviceSugarPrediabetesConfirm'],
        emergencyKey: NO_EMERGENCY,
      };
    }

    return {
      band: 'sugar_diabetes',
      severity: 'high',
      labelKey: 'vitalsBand_sugar_diabetes',
      adviceKeys: ['adviceSugarDiabetesLab', 'adviceSugarDiabetesDoctor'],
      emergencyKey: NO_EMERGENCY,
    };
  }

  if (value < 140) {
    return {
      band: 'sugar_normal',
      severity: 'normal',
      labelKey: 'vitalsBand_normal',
      adviceKeys: ['adviceSugarNormal'],
      emergencyKey: NO_EMERGENCY,
    };
  }

  if (value < 200) {
    return {
      band: 'sugar_high',
      severity: 'watch',
      labelKey: 'vitalsBand_sugar_high',
      adviceKeys: ['adviceSugarHighExpected', 'adviceSugarHighRepeat'],
      emergencyKey: NO_EMERGENCY,
    };
  }

  return {
    band: 'sugar_very_high',
    severity: 'high',
    labelKey: 'vitalsBand_sugar_very_high',
    adviceKeys: ['adviceSugarVeryHighSymptoms', 'adviceSugarVeryHighLab'],
    emergencyKey: NO_EMERGENCY,
  };
}
