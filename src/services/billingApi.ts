import type { BOQItem, ProjectSettings } from '../types/billing.ts';
import type {
  BbsDocument,
  BbsMemberGroup,
  BbsShapeDef,
} from '../types/bbs.ts';
import type { PaymentMode, WorkerProfile, WorkforceData } from '../types/workers.ts';

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Failed to read uploaded image file.'));
    reader.readAsDataURL(file);
  });
}

export async function parseMeasurementsWithGemini(params: {
  rawText: string;
  defaultSacCode: string;
  defaultProjectName: string;
  imageFile?: File | null;
}): Promise<BOQItem[]> {
  let imageBase64: string | undefined;
  let imageMimeType: string | undefined;

  if (params.imageFile) {
    imageBase64 = await fileToBase64(params.imageFile);
    imageMimeType = params.imageFile.type || 'image/jpeg';
  }

  const res = await fetch('/api/parse-measurements', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      rawText: params.rawText,
      defaultSacCode: params.defaultSacCode,
      defaultProjectName: params.defaultProjectName,
      imageBase64,
      imageMimeType,
    }),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    items?: BOQItem[];
    error?: string;
  };

  if (!res.ok) {
    throw new Error(
      payload.error || 'Could not parse site measurements. Please try again.'
    );
  }

  return Array.isArray(payload.items) ? payload.items : [];
}

export async function parseBbsWithGemini(params: {
  rawText: string;
  shapes: BbsShapeDef[];
  imageFile?: File | null;
}): Promise<BbsMemberGroup[]> {
  let imageBase64: string | undefined;
  let imageMimeType: string | undefined;

  if (params.imageFile) {
    imageBase64 = await fileToBase64(params.imageFile);
    imageMimeType = params.imageFile.type || 'image/jpeg';
  }

  const res = await fetch('/api/parse-bbs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      rawText: params.rawText,
      shapes: params.shapes,
      imageBase64,
      imageMimeType,
    }),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    memberGroups?: BbsMemberGroup[];
    error?: string;
  };

  if (!res.ok) {
    throw new Error(
      payload.error || 'Could not parse BBS notes. Please try again.'
    );
  }

  return Array.isArray(payload.memberGroups) ? payload.memberGroups : [];
}

export async function downloadLinkedExcelWorkbook(params: {
  items: BOQItem[];
  settings: ProjectSettings;
  includeProforma: boolean;
  showZeroQtyItems: boolean;
  includeBbs?: boolean;
  bbs?: BbsDocument;
  designMode?: 'classic' | 'pro';
}): Promise<void> {
  const res = await fetch('/api/export-excel', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });

  if (!res.ok) {
    const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(
      errPayload.error || 'Failed to generate linked Excel workbook.'
    );
  }

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  const safeBillNo = (params.settings.raBillNo || 'RA-01').replace(
    /[^a-zA-Z0-9_-]/g,
    '_'
  );
  const safeInvNo = (params.settings.invoiceNo || 'INV').replace(
    /[^a-zA-Z0-9_-]/g,
    '_'
  );
  anchor.href = url;
  anchor.download =
    params.designMode === 'pro'
      ? `${safeInvNo}_${safeBillNo}_Pro_RA_Bill.xlsx`
      : `${safeInvNo}_${safeBillNo}_Linked_RA_Bill.xlsx`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export async function downloadStandaloneBbsExcel(params: {
  settings: ProjectSettings;
  bbs: BbsDocument;
  syncedFlatRate?: number;
  designMode?: 'classic' | 'pro';
}): Promise<void> {
  const res = await fetch('/api/export-bbs-excel', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });

  if (!res.ok) {
    const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(
      errPayload.error || 'Failed to generate standalone BBS workbook.'
    );
  }

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  const safeBillNo = (params.settings.raBillNo || 'RA-01').replace(
    /[^a-zA-Z0-9_-]/g,
    '_'
  );
  const safeProject = (params.settings.projectName || 'Project').replace(
    /[^a-zA-Z0-9_-]/g,
    '_'
  );
  anchor.href = url;
  anchor.download =
    params.designMode === 'pro'
      ? `${safeProject}_${safeBillNo}_Pro_BBS.xlsx`
      : `${safeProject}_${safeBillNo}_BBS_Only.xlsx`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export async function downloadMasterPayrollExcel(params: {
  data: WorkforceData;
  monthKey: string;
  settings: ProjectSettings;
  includeArchived?: boolean;
}): Promise<void> {
  const res = await fetch('/api/export-workers-master-excel', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errPayload.error || 'Failed to generate master payroll Excel workbook.');
  }
  const blob = await res.blob();
  const safeMonth = params.monthKey.replace(/[^0-9-]/g, '');
  triggerBlobDownload(blob, `Airavata_Payroll_${safeMonth}.xlsx`);
}

export async function downloadWorkerMonthlyExcel(params: {
  worker: WorkerProfile;
  data: WorkforceData;
  monthKey: string;
  settings: ProjectSettings;
}): Promise<void> {
  const res = await fetch('/api/export-worker-monthly-excel', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errPayload.error || 'Failed to generate worker monthly Excel workbook.');
  }
  const blob = await res.blob();
  const safeWorker = (params.worker.name || 'Worker').replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeMonth = params.monthKey.replace(/[^0-9-]/g, '');
  triggerBlobDownload(blob, `${safeWorker}_Payroll_${safeMonth}.xlsx`);
}

export async function downloadWorkerSalarySlipExcel(params: {
  worker: WorkerProfile;
  monthKey: string;
  selectedDates: string[];
  attendanceMap: WorkforceData['attendance'];
  advanceDeducted: number;
  mode: PaymentMode;
  note?: string;
  isDraft?: boolean;
  remainingBalanceAfterSlip: number;
  settings: ProjectSettings;
  allowAlreadyPaid?: boolean;
}): Promise<void> {
  const res = await fetch('/api/export-worker-slip-excel', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errPayload.error || 'Failed to generate salary slip Excel workbook.');
  }
  const blob = await res.blob();
  const safeWorker = (params.worker.name || 'Worker').replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeMonth = params.monthKey.replace(/[^0-9-]/g, '');
  const suffix = params.isDraft ? 'Draft_Slip' : 'Salary_Slip';
  triggerBlobDownload(blob, `${safeWorker}_${suffix}_${safeMonth}.xlsx`);
}
