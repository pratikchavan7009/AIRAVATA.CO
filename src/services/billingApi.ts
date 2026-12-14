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
}): Promise<string> {
  const { notifyDownloadError, saveExcelBuffer } = await import(
    '../utils/fileDownload.ts'
  );
  const { safeFilename } = await import('../utils/excelClient.ts');

  try {
    const isPro = params.designMode === 'pro';
    const buffer = isPro
      ? await (
          await import('../utils/excelProExporter.ts')
        ).buildProLinkedBillingWorkbookBuffer(params.items, params.settings, {
          includeProforma: Boolean(params.includeProforma),
          showZeroQtyItems: Boolean(params.showZeroQtyItems),
          includeBbs: Boolean(params.includeBbs),
          bbs: params.bbs,
        })
      : await (
          await import('../server/excelExporter.ts')
        ).buildLinkedBillingWorkbookBuffer(params.items, params.settings, {
          includeProforma: Boolean(params.includeProforma),
          showZeroQtyItems: Boolean(params.showZeroQtyItems),
          includeBbs: Boolean(params.includeBbs),
          bbs: params.bbs,
        });

    const safeBillNo = (params.settings.raBillNo || 'RA-01').replace(
      /[^a-zA-Z0-9_-]/g,
      '_'
    );
    const safeInvNo = (params.settings.invoiceNo || 'INV').replace(
      /[^a-zA-Z0-9_-]/g,
      '_'
    );
    const filename = safeFilename(
      isPro
        ? `${safeInvNo}_${safeBillNo}_Pro_RA_Bill`
        : `${safeInvNo}_${safeBillNo}_Linked_RA_Bill`,
      '.xlsx'
    );
    const res = saveExcelBuffer(buffer, filename);
    return res.filename;
  } catch (err) {
    notifyDownloadError(err, 'RA Billing Excel');
    throw err;
  }
}

export async function downloadStandaloneBbsExcel(params: {
  settings: ProjectSettings;
  bbs: BbsDocument;
  syncedFlatRate?: number;
  designMode?: 'classic' | 'pro';
}): Promise<string> {
  const { notifyDownloadError, saveExcelBuffer } = await import(
    '../utils/fileDownload.ts'
  );
  const { safeFilename } = await import('../utils/excelClient.ts');

  try {
    const isPro = params.designMode === 'pro';
    const buffer = isPro
      ? await (
          await import('../utils/excelProExporter.ts')
        ).buildProStandaloneBbsWorkbookBuffer(
          params.settings,
          params.bbs,
          params.syncedFlatRate
        )
      : await (
          await import('../utils/bbsExcelBuilder.ts')
        ).buildStandaloneBbsWorkbookBuffer(
          params.settings,
          params.bbs,
          params.syncedFlatRate
        );

    const safeBillNo = (params.settings.raBillNo || 'RA-01').replace(
      /[^a-zA-Z0-9_-]/g,
      '_'
    );
    const safeProject = (params.settings.projectName || 'Project').replace(
      /[^a-zA-Z0-9_-]/g,
      '_'
    );
    const filename = safeFilename(
      isPro
        ? `${safeProject}_${safeBillNo}_Pro_BBS`
        : `${safeProject}_${safeBillNo}_BBS_Only`,
      '.xlsx'
    );
    const res = saveExcelBuffer(buffer, filename);
    return res.filename;
  } catch (err) {
    notifyDownloadError(err, 'BBS Excel');
    throw err;
  }
}

export async function downloadMasterPayrollExcel(params: {
  data: WorkforceData;
  monthKey: string;
  settings: ProjectSettings;
  includeArchived?: boolean;
}): Promise<string> {
  const { notifyDownloadError, saveExcelBuffer } = await import(
    '../utils/fileDownload.ts'
  );
  const { safeFilename } = await import('../utils/excelClient.ts');

  try {
    const { buildMasterPayrollWorkbookBuffer } = await import(
      '../utils/workerExcelExporter.ts'
    );
    const buffer = await buildMasterPayrollWorkbookBuffer(
      params.data,
      params.monthKey,
      params.settings,
      { includeArchived: Boolean(params.includeArchived) }
    );
    const safeMonth = params.monthKey.replace(/[^0-9-]/g, '');
    const filename = safeFilename(`Airavata_Payroll_${safeMonth}`, '.xlsx');
    const res = saveExcelBuffer(buffer, filename);
    return res.filename;
  } catch (err) {
    notifyDownloadError(err, 'Master Payroll Excel');
    throw err;
  }
}

export async function downloadWorkerMonthlyExcel(params: {
  worker: WorkerProfile;
  data: WorkforceData;
  monthKey: string;
  settings: ProjectSettings;
}): Promise<string> {
  const { notifyDownloadError, saveExcelBuffer } = await import(
    '../utils/fileDownload.ts'
  );
  const { safeFilename } = await import('../utils/excelClient.ts');

  try {
    const { buildWorkerMonthlyWorkbookBuffer } = await import(
      '../utils/workerExcelExporter.ts'
    );
    const buffer = await buildWorkerMonthlyWorkbookBuffer(
      params.worker,
      params.data,
      params.monthKey,
      params.settings
    );
    const safeWorker = (params.worker.name || 'Worker').replace(
      /[^a-zA-Z0-9_-]/g,
      '_'
    );
    const safeMonth = params.monthKey.replace(/[^0-9-]/g, '');
    const filename = safeFilename(`${safeWorker}_Payroll_${safeMonth}`, '.xlsx');
    const res = saveExcelBuffer(buffer, filename);
    return res.filename;
  } catch (err) {
    notifyDownloadError(err, 'Worker Monthly Excel');
    throw err;
  }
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
}): Promise<string> {
  const { notifyDownloadError, saveExcelBuffer } = await import(
    '../utils/fileDownload.ts'
  );
  const { safeFilename } = await import('../utils/excelClient.ts');

  try {
    const { buildSalarySlipWorkbookBuffer } = await import(
      '../utils/workerExcelExporter.ts'
    );
    const buffer = await buildSalarySlipWorkbookBuffer(params);
    const safeWorker = (params.worker.name || 'Worker').replace(
      /[^a-zA-Z0-9_-]/g,
      '_'
    );
    const safeMonth = params.monthKey.replace(/[^0-9-]/g, '');
    const suffix = params.isDraft ? 'Draft_Slip' : 'Salary_Slip';
    const filename = safeFilename(`${safeWorker}_${suffix}_${safeMonth}`, '.xlsx');
    const res = saveExcelBuffer(buffer, filename);
    return res.filename;
  } catch (err) {
    notifyDownloadError(err, 'Salary Slip Excel');
    throw err;
  }
}
