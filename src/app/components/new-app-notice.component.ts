import { Component, Input } from '@angular/core';

/** The day Tami moves to the new app (bep.fossum.me): 2026 closes here, 2027 starts there. */
export const NEW_APP_SWITCH_DATE = '2027-01-01';
export const NEW_APP_URL = 'https://bep.fossum.me';

/** Local calendar date as YYYY-MM-DD (not UTC: an evening on Dec 31 is still Dec 31). */
export function localIsoDate(now: Date): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isPastSwitchDate(now: Date): boolean {
  return localIsoDate(now) >= NEW_APP_SWITCH_DATE;
}

/**
 * From Jan 1, 2027 this old app is for looking things up only. Anything entered here
 * after the final export never reaches the new app or the tax letters, so a banner on
 * every screen says so and links to the new app. It blocks nothing: the final
 * Backup CSV must still work.
 */
@Component({
  selector: 'app-new-app-notice',
  standalone: true,
  template: `
    @if (show) {
      <div class="new-app-notice card" role="status">
        <div class="new-app-title">This app is now for looking things up only</div>
        <div class="text-muted new-app-body">
          Record deliveries and donations in the new app. Anything entered here will not reach the tax letters.
        </div>
        <a class="btn btn-primary new-app-link" [href]="url">Open the new app</a>
      </div>
    }
  `,
  styles: [
    `
      .new-app-notice {
        margin: 0.5rem 0.75rem;
        padding: 0.75rem 1rem;
        border-left: 4px solid #b45309;
        display: flex;
        flex-direction: column;
        gap: 0.4rem;
      }
      .new-app-title {
        font-weight: 700;
      }
      .new-app-link {
        align-self: flex-start;
      }
    `
  ]
})
export class NewAppNoticeComponent {
  /** Injectable clock for tests. */
  @Input() now: () => Date = () => new Date();
  readonly url = NEW_APP_URL;

  get show(): boolean {
    return isPastSwitchDate(this.now());
  }
}
