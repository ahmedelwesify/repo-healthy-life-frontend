import { Component, inject } from '@angular/core';

import { TranslationService } from '../../services/translation.service';
import { HlIcon } from '../../shared/hl-icon';
import { LabResultCard } from '../../components/lab-result-card/lab-result-card';
import { VitalsCard } from '../../components/vitals-card/vitals-card';
import { MedicalHistoryCard } from '../../components/medical-history-card/medical-history-card';
import { MedicationsCard } from '../../components/medications-card/medications-card';
import { MedicineGuideCard } from '../../components/medicine-guide-card/medicine-guide-card';

/**
 * The medical page: a lab result to read, vitals to follow, and a medicine guide.
 *
 * Each card carries its own safety line, and this page adds the one sentence
 * that covers all three: the app explains, a doctor decides.
 */
@Component({
  selector: 'app-medical',
  standalone: true,
  imports: [HlIcon, LabResultCard, VitalsCard, MedicalHistoryCard, MedicationsCard, MedicineGuideCard],
  templateUrl: './medical.html',
  styleUrl: './medical.css',
})
export class Medical {
  readonly translation = inject(TranslationService);

  t(key: string): string {
    return this.translation.translate(key);
  }
}
