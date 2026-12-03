import { ComponentFixture, TestBed } from '@angular/core/testing';
import { RouterTestingModule } from '@angular/router/testing';
import Papa from 'papaparse';
import { HomeComponent } from './home.component';
import { StorageService } from '../services/storage.service';
import { BackupService } from '../services/backup.service';
import { ReleaseNotesService } from '../services/release-notes.service';
import { CsvImportState } from '../models/csv-import-state.model';
import { miniRouteFixture } from '../../testing/fixtures/mini-route.fixture';
import {
  CsvImportStateSeed,
  buildRosterImportState
} from '../../testing/fixtures/csv-fixture-builder';

class ReleaseNotesServiceStub {
  async load() {
    return [];
  }
}

// Backup export -> restore -> export must keep edited addresses and customers
// added after the first import, without duplicating anyone.
describe('HomeComponent backup round trip', () => {
  let component: HomeComponent;
  let fixture: ComponentFixture<HomeComponent>;
  let storage: StorageService;
  let backup: BackupService;

  beforeEach(async () => {
    localStorage.clear();

    await TestBed.configureTestingModule({
      imports: [HomeComponent, RouterTestingModule],
      providers: [
        { provide: ReleaseNotesService, useClass: ReleaseNotesServiceStub }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(HomeComponent);
    component = fixture.componentInstance;
    spyOn(component as any, 'importSampleDataIfAvailable').and.returnValue(
      Promise.resolve()
    );
    storage = TestBed.inject(StorageService);
    backup = TestBed.inject(BackupService);
    await storage.clearAll();
  });

  afterEach(async () => {
    await storage.clearAll();
    localStorage.clear();
  });

  it('round-trips edited and newly added customers through backup export and restore', async () => {
    await storage.importDeliveries(miniRouteFixture());
    const baseline = buildRosterImportState(await storage.getAllDeliveries());
    await storage.updateDeliveryFields('c2-r1', {
      address: '9 Oak Ave',
      city: 'Newtown',
      state: 'NT',
      zip: '54321'
    });
    const added = await storage.addDelivery('2025-01-01', {
      name: 'Erin',
      address: '7 Elm St',
      city: 'Hilltop',
      state: 'HT',
      zip: '22222',
      dozens: 3
    });

    const exportCsv = async (
      importState: CsvImportState | CsvImportStateSeed
    ): Promise<string> => {
      const deliveries = await storage.getAllDeliveries();
      const runEntries = await storage.getAllRunEntries();
      const runs = await storage.getAllRuns();
      const totals = (backup as any).computeTotalsByBase(deliveries, runEntries, importState);
      return (backup as any).toCsvWithImportStateAndHistory(
        deliveries,
        importState,
        totals,
        runs,
        runEntries
      ) as string;
    };
    const identity = (csv: string): string[] =>
      Papa.parse<Record<string, string>>(csv, { header: true, skipEmptyLines: true })
        .data.filter((row) => row['RowType'] === 'Delivery')
        .map((row) =>
          ['BaseRowId', 'Name', 'Address', 'City', 'State', 'ZIP', 'Dozens', 'Notes']
            .map((h) => row[h] ?? '')
            .join('|')
        )
        .sort();

    const firstCsv = await exportCsv(baseline);
    await (component as any).restoreFromBackupFile(
      new File([firstCsv], 'backup.csv', { type: 'text/csv' })
    );

    const restored = await storage.getAllDeliveries();
    const baseIds = restored.map((d) => d.baseRowId);
    expect(new Set(baseIds).size).withContext('no duplicate customers').toBe(baseIds.length);
    expect(baseIds.filter((id) => id === added.baseRowId).length).toBe(1);
    const bob = restored.find((d) => d.baseRowId === 'c2');
    expect(bob?.address).toBe('9 Oak Ave');
    expect(bob?.city).toBe('Newtown');
    expect(bob?.state).toBe('NT');
    expect(bob?.zip).toBe('54321');
    const erin = restored.find((d) => d.baseRowId === added.baseRowId);
    expect(erin?.address).toBe('7 Elm St');
    expect(erin?.routeDate).toBe('2025-01-01');
    expect(erin?.dozens).toBe(3);

    const restoredState = await storage.getImportState('default');
    expect(restoredState).toBeTruthy();
    const secondCsv = await exportCsv(restoredState!);
    expect(identity(secondCsv)).toEqual(identity(firstCsv));
  });
});
