import { TestBed } from '@angular/core/testing';
import Papa from 'papaparse';
import { BackupService } from './backup.service';
import { StorageService } from './storage.service';
import { Delivery } from '../models/delivery.model';
import { createStorageWithMiniRoute } from '../../testing/test-db.utils';
import {
  CsvImportStateSeed,
  buildRosterImportState,
  rosterImportHeaders
} from '../../testing/fixtures/csv-fixture-builder';

type Totals = Map<string, { donation: number; dozens: number; taxable: number }>;
type CsvRecord = Record<string, string>;

// Backup CSV roster ("Delivery") rows must carry the CURRENT customer details,
// not the values from the first CSV import, and must include customers that
// were added after the import.
describe('BackupService roster rows use current customer details', () => {
  let backup: BackupService;
  let storage: StorageService;
  let baseline: CsvImportStateSeed;

  const exportCsv = async (
    importState: CsvImportStateSeed = baseline,
    deliveriesOverride?: Delivery[]
  ): Promise<string> => {
    const deliveries = deliveriesOverride ?? (await storage.getAllDeliveries());
    const runEntries = await storage.getAllRunEntries();
    const runs = await storage.getAllRuns();
    const totals = (backup as any).computeTotalsByBase(
      deliveries,
      runEntries,
      importState
    ) as Totals;
    return (backup as any).toCsvWithImportStateAndHistory(
      deliveries,
      importState,
      totals,
      runs,
      runEntries
    ) as string;
  };

  const deliveryRows = (csv: string): CsvRecord[] =>
    (Papa.parse<CsvRecord>(csv, { header: true, skipEmptyLines: true }).data).filter(
      (row) => row['RowType'] === 'Delivery'
    );

  const rowFor = (csv: string, baseRowId: string): CsvRecord[] =>
    deliveryRows(csv).filter((row) => row['BaseRowId'] === baseRowId);

  /** Raw CSV lines of Delivery rows keyed by BaseRowId (column 3 = BaseRowId). */
  const rawDeliveryLines = (csv: string): Map<string, string> => {
    const parsed = Papa.parse<string[]>(csv, { skipEmptyLines: true }).data;
    const header = parsed[0];
    const baseIdx = header.indexOf('BaseRowId');
    const map = new Map<string, string>();
    parsed.slice(1).forEach((cells) => {
      if (cells[0] !== 'Delivery') return;
      map.set(cells[baseIdx], Papa.unparse([cells]));
    });
    return map;
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      providers: [StorageService, BackupService]
    }).compileComponents();

    storage = await createStorageWithMiniRoute();
    backup = TestBed.inject(BackupService);
    baseline = buildRosterImportState(await storage.getAllDeliveries());
  });

  afterEach(async () => {
    await storage.clearAll();
  });

  it('writes an edited address into that customer\'s Delivery row', async () => {
    await storage.updateDeliveryFields('c2-r1', {
      address: '9 Oak Ave',
      city: 'Newtown',
      state: 'NT',
      zip: '54321'
    });

    const rows = rowFor(await exportCsv(), 'c2');
    expect(rows.length).toBe(1);
    expect(rows[0]['Name']).toBe('Bob');
    expect(rows[0]['Address']).toBe('9 Oak Ave');
    expect(rows[0]['City']).toBe('Newtown');
    expect(rows[0]['State']).toBe('NT');
    expect(rows[0]['ZIP']).toBe('54321');
  });

  it('uses the edited Delivery when a customer is on two routes and only one was edited', async () => {
    // c1 has deliveries c1-r1 (unedited) and c1-r2; edit only the second one.
    await storage.updateDeliveryFields('c1-r2', {
      name: 'Alice Smith',
      address: '55 Birch Rd',
      city: 'Lakeside',
      state: 'LK',
      zip: '11111'
    });

    const rows = rowFor(await exportCsv(), 'c1');
    expect(rows.length).toBe(1);
    expect(rows[0]['Name']).toBe('Alice Smith');
    expect(rows[0]['Address']).toBe('55 Birch Rd');
    expect(rows[0]['City']).toBe('Lakeside');
    expect(rows[0]['State']).toBe('LK');
    expect(rows[0]['ZIP']).toBe('11111');
  });

  it('uses the newest edit when several Deliveries of one customer were edited', async () => {
    const deliveries = await storage.getAllDeliveries();
    const older = deliveries.find((d) => d.id === 'c3-r1')!;
    const newer = deliveries.find((d) => d.id === 'c3-r2')!;
    older.address = '1 Old Edit Ln';
    older.updatedAt = '2025-03-01T00:00:00.000Z';
    newer.address = '2 New Edit Ln';
    newer.updatedAt = '2025-04-01T00:00:00.000Z';
    // Older edit comes first so a "first seen" choice would pick the wrong one.
    const ordered = [...deliveries.filter((d) => d.baseRowId !== 'c3'), older, newer];

    const rows = rowFor(await exportCsv(baseline, ordered), 'c3');
    expect(rows.length).toBe(1);
    expect(rows[0]['Address']).toBe('2 New Edit Ln');
  });

  it('writes edited notes into the Delivery row', async () => {
    await storage.updateDeliveryFields('c4-r1', { notes: 'Leave by side door' });

    const rows = rowFor(await exportCsv(), 'c4');
    expect(rows.length).toBe(1);
    expect(rows[0]['Notes']).toBe('Leave by side door');
  });

  it('adds exactly one Delivery row for a customer added after the import', async () => {
    const added = await storage.addDelivery('2025-01-01', {
      name: 'Erin',
      address: '7 Elm St',
      city: 'Hilltop',
      state: 'HT',
      zip: '22222',
      dozens: 3,
      notes: 'Ring bell'
    });
    // Same new customer also placed on a second route.
    await storage.addDelivery('2025-01-08', {
      baseRowId: added.baseRowId,
      name: 'Erin',
      address: '7 Elm St',
      city: 'Hilltop',
      state: 'HT',
      zip: '22222',
      dozens: 3
    });
    expect(added.baseRowId.startsWith('NEW_')).toBeTrue();
    expect(baseline.rowsByBaseRowId[added.baseRowId]).toBeUndefined();

    const rows = rowFor(await exportCsv(), added.baseRowId);
    expect(rows.length).toBe(1);
    const row = rows[0];
    expect(row['Name']).toBe('Erin');
    expect(row['Address']).toBe('7 Elm St');
    expect(row['City']).toBe('Hilltop');
    expect(row['State']).toBe('HT');
    expect(row['ZIP']).toBe('22222');
    expect(row['Dozens']).toBe('3');
    expect(['2025-01-01', '2025-01-08']).toContain(row['Schedule']);
    expect(row['Subscribed']).toBe('TRUE');
  });

  it('keeps unedited customers\' Delivery rows byte-identical', async () => {
    const before = rawDeliveryLines(await exportCsv());

    await storage.updateDeliveryFields('c2-r1', { address: '9 Oak Ave' });
    await storage.addDelivery('2025-01-01', { name: 'Erin', address: '7 Elm St', dozens: 1 });

    const after = rawDeliveryLines(await exportCsv());
    ['c1', 'c3', 'c4'].forEach((id) => {
      expect(after.get(id)).withContext(id).toBe(before.get(id)!);
    });
    expect(after.get('c2')).not.toBe(before.get('c2')!);

    // And unedited rows still carry the import baseline values exactly.
    const c1 = rowFor(await exportCsv(), 'c1')[0];
    rosterImportHeaders.forEach((header, i) => {
      if (header === 'Dozens') return; // dozens overlay is unchanged behaviour
      expect(c1[header]).withContext(header).toBe(baseline.rowsByBaseRowId['c1'][i]);
    });
  });
});
