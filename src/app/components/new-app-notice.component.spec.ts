import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NewAppNoticeComponent, isPastSwitchDate, localIsoDate } from './new-app-notice.component';

describe('NewAppNoticeComponent', () => {
  let fixture: ComponentFixture<NewAppNoticeComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [NewAppNoticeComponent] }).compileComponents();
    fixture = TestBed.createComponent(NewAppNoticeComponent);
  });

  function render(now: Date): HTMLElement {
    fixture.componentInstance.now = () => now;
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('is hidden on the last evening of 2026 (local time)', () => {
    expect(render(new Date(2026, 11, 31, 23, 30)).querySelector('.new-app-notice')).toBeNull();
  });

  it('shows from Jan 1, 2027 with a link to the new app', () => {
    const el = render(new Date(2027, 0, 1, 0, 5));
    expect(el.querySelector('.new-app-notice')).not.toBeNull();
    const link = el.querySelector('a.new-app-link') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('https://bep.fossum.me');
  });

  it('uses the local calendar date, not UTC', () => {
    expect(localIsoDate(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31');
    expect(isPastSwitchDate(new Date(2026, 11, 31, 23, 59))).toBeFalse();
    expect(isPastSwitchDate(new Date(2027, 5, 1))).toBeTrue();
  });
});
