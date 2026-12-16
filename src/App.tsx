import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileCheck2,
  Loader2,
  Lock,
  Menu,
  Moon,
  Plus,
  Printer,
  Save,
  Sparkles,
  Sun,
} from 'lucide-react';
import type { BOQItem, PreviewTab, ProjectSettings } from './types/billing.ts';
import type { BbsDocument } from './types/bbs.ts';
import type { AppModule, WorkforceData } from './types/workers.ts';
import type { SiteExpensesData } from './types/expenses.ts';
import type { VendorDeleteMode, VendorProfile } from './types/vendors.ts';
import type {
  RaBillSnapshot,
  RaBillType,
  SavedRaBill,
  SiteProfile,
} from './types/sites.ts';
import { DEFAULT_SETTINGS, INITIAL_BOQ_ITEMS } from './data/sampleData.ts';
import {
  DEFAULT_BBS_SETTINGS,
  DEFAULT_BBS_SHAPES,
  INITIAL_BBS_DOCUMENT,
} from './data/bbsShapes.ts';
import { computeBillingSummary } from './utils/billingCalculator.ts';
import { computeBbsDocument } from './utils/bbsCalculator.ts';
import { formatINR } from './utils/indianWords.ts';
import {
  downloadAbstractPdf,
  downloadCumulativePdf,
  downloadMeasurementSheetPdf,
  downloadTaxInvoicePdf,
} from './utils/billingPdfBuilder.ts';
import { downloadBbsA4LandscapePdf } from './utils/bbsPdfBuilder.ts';
import {
  downloadLinkedExcelWorkbook,
  parseMeasurementsWithGemini,
} from './services/billingApi.ts';
import { LockScreen } from './components/LockScreen.tsx';
import { SettingsPanel } from './components/SettingsPanel.tsx';
import { InputPanel } from './components/InputPanel.tsx';
import { PreviewTabs } from './components/PreviewTabs.tsx';
import { ProPdfReport } from './components/ProPdfReport.tsx';
import { AppMenuDrawer } from './components/navigation/AppMenuDrawer.tsx';
import { WorkersModule } from './components/workers/WorkersModule.tsx';
import { SiteExpensesModule } from './components/expenses/SiteExpensesModule.tsx';
import { GlobalSiteBar } from './components/sites/GlobalSiteBar.tsx';
import { SiteFormModal } from './components/sites/SiteFormModal.tsx';
import { SiteProfilePage } from './components/sites/SiteProfilePage.tsx';
import {
  FloatingGlassDock,
  TelemetryStatusDot,
} from './components/ui/TelemetryPrimitives.tsx';
import { ModalPortal } from './components/common/ModalPortal.tsx';
import {
  RebarBbsWireframe,
  TowerElevationWireframe,
} from './components/ui/ArchitecturalWireframes.tsx';
import {
  SiteProvider,
  useSiteContext,
  type NewSiteInput,
} from './context/SiteContext.tsx';
import { migrateExpensesSiteLinks } from './utils/siteStorage.ts';
import { migrateWorkforceSiteLinks } from './utils/workerCalculator.ts';
import { loadWorkforceData, saveWorkforceData } from './utils/workerStorage.ts';
import {
  deleteVendorFromData,
  loadVendorProfiles,
  renameVendorAcrossExpensesData,
  saveVendorProfiles,
  upsertVendorProfile,
  type UpsertVendorInput,
} from './utils/vendorStorage.ts';
import {
  loadSiteExpensesData,
  saveSiteExpensesData,
} from './utils/expenseStorage.ts';
import {
  loadCustomSiteBg,
  saveCustomSiteBg,
} from './utils/siteBackgroundStorage.ts';
import { ExcelDownloadToast } from './components/common/ExcelDownloadToast.tsx';
import {
  AIRAVATA_EXCEL_READY_EVENT,
  AIRAVATA_PDF_READY_EVENT,
} from './utils/fileDownload.ts';
import {
  createUnifiedBackupPayload,
  downloadUnifiedBackupJson,
  validateUnifiedBackupJson,
} from './utils/unifiedBackup.ts';

const STORAGE_KEY_SETTINGS = 'civil_ra_billing_settings_v1';
const STORAGE_KEY_ITEMS = 'civil_ra_billing_items_v1';
const STORAGE_KEY_THEME = 'airavata_theme_v1';
const STORAGE_KEY_UNLOCK = 'airavata_unlocked_v1';
const STORAGE_KEY_INCLUDE_BBS = 'airavata_include_bbs_v1';
const STORAGE_KEY_BBS = 'airavata_bbs_doc_v1';
const STORAGE_KEY_BBS_SHAPES = 'airavata_bbs_shapes_v1';
const STORAGE_KEY_EXPORT_DESIGN = 'airavata_export_design_v1';
const STORAGE_KEY_ENABLE_RETENTION = 'airavata_enable_retention_v1';
const STORAGE_KEY_ENABLE_TDS = 'airavata_enable_tds_v1';

type ExportDesignMode = 'classic' | 'pro';

const BASE_NAV_SHEETS: Array<{ label: string; tab: PreviewTab }> = [
  { label: 'Measurement', tab: 'MEASUREMENT SHEET' },
  { label: 'Cumulative', tab: 'CUMULATIVE' },
  { label: 'Abstract', tab: 'Abstract' },
  { label: 'Tax Invoice', tab: 'Tax Invoice' },
];

function loadSavedTheme(): boolean {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_THEME);
    return saved !== 'light';
  } catch {
    return true;
  }
}

function loadInitialUnlockState(): boolean {
  try {
    return (
      localStorage.getItem(STORAGE_KEY_UNLOCK) === 'true' ||
      sessionStorage.getItem(STORAGE_KEY_UNLOCK) === 'true'
    );
  } catch {
    return false;
  }
}

function loadSavedSettings(): ProjectSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SETTINGS);
    const savedRetention = localStorage.getItem(STORAGE_KEY_ENABLE_RETENTION);
    const savedTds = localStorage.getItem(STORAGE_KEY_ENABLE_TDS);
    const parsed = raw ? (JSON.parse(raw) as Partial<ProjectSettings>) : {};
    const base: ProjectSettings = {
      ...DEFAULT_SETTINGS,
      ...parsed,
    };
    delete base.includeDeductions;
    if (savedRetention === 'true' || savedRetention === 'false') {
      base.enableRetention = savedRetention === 'true';
    } else if (typeof parsed.enableRetention === 'boolean') {
      base.enableRetention = parsed.enableRetention;
    } else {
      base.enableRetention = false;
    }
    if (savedTds === 'true' || savedTds === 'false') {
      base.enableTds = savedTds === 'true';
    } else if (typeof parsed.enableTds === 'boolean') {
      base.enableTds = parsed.enableTds;
    } else {
      base.enableTds = false;
    }
    return base;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function loadSavedItems(): BOQItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_ITEMS);
    if (!raw) return INITIAL_BOQ_ITEMS;
    const parsed = JSON.parse(raw) as BOQItem[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : INITIAL_BOQ_ITEMS;
  } catch {
    return INITIAL_BOQ_ITEMS;
  }
}

function loadSavedIncludeBbs(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY_INCLUDE_BBS) === 'true';
  } catch {
    return false;
  }
}

function loadSavedExportDesign(): ExportDesignMode {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_EXPORT_DESIGN);
    return saved === 'pro' ? 'pro' : 'classic';
  } catch {
    return 'classic';
  }
}

function loadSavedBbsDocument(): BbsDocument {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_BBS);
    const savedShapesRaw = localStorage.getItem(STORAGE_KEY_BBS_SHAPES);
    const fallbackShapes = savedShapesRaw
      ? (JSON.parse(savedShapesRaw) as BbsDocument['shapes'])
      : DEFAULT_BBS_SHAPES;

    if (!raw) {
      return {
        ...INITIAL_BBS_DOCUMENT,
        shapes:
          Array.isArray(fallbackShapes) && fallbackShapes.length > 0
            ? fallbackShapes
            : DEFAULT_BBS_SHAPES,
      };
    }

    const parsed = JSON.parse(raw) as Partial<BbsDocument>;
    return {
      project_id: parsed.project_id || INITIAL_BBS_DOCUMENT.project_id,
      floor_id: parsed.floor_id || INITIAL_BBS_DOCUMENT.floor_id,
      ra_bill_id: parsed.ra_bill_id || INITIAL_BBS_DOCUMENT.ra_bill_id,
      linkedBoqItemId:
        parsed.linkedBoqItemId !== undefined
          ? parsed.linkedBoqItemId
          : INITIAL_BBS_DOCUMENT.linkedBoqItemId,
      hideZeroDiaInMeasurement:
        typeof parsed.hideZeroDiaInMeasurement === 'boolean'
          ? parsed.hideZeroDiaInMeasurement
          : true,
      settings: {
        ...DEFAULT_BBS_SETTINGS,
        ...(parsed.settings || {}),
        diaRatesPerMt: {
          ...DEFAULT_BBS_SETTINGS.diaRatesPerMt,
          ...(parsed.settings?.diaRatesPerMt || {}),
        },
      },
      shapes:
        Array.isArray(parsed.shapes) && parsed.shapes.length > 0
          ? parsed.shapes
          : Array.isArray(fallbackShapes) && fallbackShapes.length > 0
          ? fallbackShapes
          : DEFAULT_BBS_SHAPES,
      memberGroups:
        Array.isArray(parsed.memberGroups) && parsed.memberGroups.length > 0
          ? parsed.memberGroups
          : INITIAL_BBS_DOCUMENT.memberGroups,
    };
  } catch {
    return INITIAL_BBS_DOCUMENT;
  }
}

function AppWorkspace() {
  const {
    sites,
    activeSiteId,
    activeSite,
    siteBills,
    setActiveSiteId,
    addSite,
    updateSite,
    activeSiteBills,
    activeBillId,
    activeBill,
    saveBillForSite,
    createNextRaBillForSite,
    loadBillIntoBilling,
    registerBillingBridge,
    replaceMultiSiteStore,
  } = useSiteContext();

  const [isDark, setIsDark] = useState<boolean>(loadSavedTheme);
  const [isUnlocked, setIsUnlocked] = useState<boolean>(loadInitialUnlockState);
  const [customSiteBg, setCustomSiteBg] = useState<string | null>(loadCustomSiteBg);

  const [settings, setSettings] = useState<ProjectSettings>(() =>
    activeBill?.snapshot.projectSettings
      ? {
          ...activeBill.snapshot.projectSettings,
          enableRetention: activeBill.snapshot.enableRetention,
          retentionPercent: activeBill.snapshot.retentionPercent,
          retentionBase: activeBill.snapshot.retentionBase,
          enableTds: activeBill.snapshot.enableTds,
          tdsPercent: activeBill.snapshot.tdsPercent,
        }
      : loadSavedSettings()
  );
  const [items, setItems] = useState<BOQItem[]>(() =>
    activeBill?.snapshot.boqItems ? activeBill.snapshot.boqItems : loadSavedItems()
  );
  const [activeTab, setActiveTab] = useState<PreviewTab>('MEASUREMENT SHEET');
  const [includeProforma, setIncludeProforma] = useState<boolean>(() =>
    activeBill ? activeBill.snapshot.includeProforma : true
  );
  const [showZeroQtyItems, setShowZeroQtyItems] = useState<boolean>(false);
  const [includeBbs, setIncludeBbs] = useState<boolean>(() =>
    activeBill ? activeBill.snapshot.includeBbs : loadSavedIncludeBbs()
  );
  const [bbs, setBbs] = useState<BbsDocument>(() =>
    activeBill?.snapshot.bbsItems ? activeBill.snapshot.bbsItems : loadSavedBbsDocument()
  );
  const [designMode, setDesignMode] = useState<ExportDesignMode>(
    loadSavedExportDesign
  );
  const [proPdfModalOpen, setProPdfModalOpen] = useState<boolean>(false);
  const [activeModule, setActiveModule] = useState<AppModule>('billing');
  const [menuOpen, setMenuOpen] = useState<boolean>(false);
  const [siteModalOpen, setSiteModalOpen] = useState<boolean>(false);
  const [editingSite, setEditingSite] = useState<SiteProfile | null>(null);
  const [workforceData, setWorkforceData] = useState<WorkforceData>(() => {
    const loaded = loadWorkforceData();
    const defaultSiteId = sites[0]?.id;
    return defaultSiteId ? migrateWorkforceSiteLinks(loaded, defaultSiteId).data : loaded;
  });
  const [siteExpensesData, setSiteExpensesData] = useState<SiteExpensesData>(
    () => migrateExpensesSiteLinks(loadSiteExpensesData(activeSite.name), sites).nextData
  );
  const [vendors, setVendors] = useState<VendorProfile[]>(() =>
    loadVendorProfiles(siteExpensesData.expenses)
  );

  const [isParsing, setIsParsing] = useState<boolean>(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const isHydratingBillRef = useRef<boolean>(false);
  const activeTabRef = useRef<PreviewTab>(activeTab);
  activeTabRef.current = activeTab;

  const buildCurrentSnapshot = (): RaBillSnapshot => ({
    projectSettings: settings,
    boqItems: items,
    bbsItems: bbs,
    includeBbs,
    includeProforma,
    enableRetention: Boolean(settings.enableRetention),
    retentionPercent: settings.retentionPercent ?? 5,
    retentionBase: settings.retentionBase ?? 'BASIC',
    enableTds: Boolean(settings.enableTds),
    tdsPercent: settings.tdsPercent ?? 1,
  });

  const latestSnapshotRef = useRef<RaBillSnapshot>(buildCurrentSnapshot());
  latestSnapshotRef.current = buildCurrentSnapshot();

  // Register RA Billing workspace bridge for safe zero-overwrite site/bill switching
  useEffect(() => {
    registerBillingBridge({
      applyBillSnapshot: (bill) => {
        isHydratingBillRef.current = true;
        const snap = bill.snapshot;
        setSettings({
          ...snap.projectSettings,
          enableRetention: snap.enableRetention,
          retentionPercent: snap.retentionPercent,
          retentionBase: snap.retentionBase,
          enableTds: snap.enableTds,
          tdsPercent: snap.tdsPercent,
        });
        setItems(snap.boqItems);
        setBbs(snap.bbsItems);
        setIncludeBbs(snap.includeBbs);
        setIncludeProforma(snap.includeProforma);
        if (!snap.includeBbs && activeTabRef.current === 'BBS SHEET') {
          setActiveTab('MEASUREMENT SHEET');
        }
        window.setTimeout(() => {
          isHydratingBillRef.current = false;
        }, 280);
      },
      getCurrentWorkspaceSnapshot: () => latestSnapshotRef.current,
    });
    return () => registerBillingBridge(null);
  }, [registerBillingBridge]);

  // Debounced auto-save of the currently loaded RA Bill into SiteContext
  useEffect(() => {
    if (isHydratingBillRef.current || !activeBillId) return;
    const timer = window.setTimeout(() => {
      if (isHydratingBillRef.current) return;
      saveBillForSite({
        siteId: activeSiteId,
        billId: activeBillId,
        snapshot: latestSnapshotRef.current,
      });
    }, 240);
    return () => window.clearTimeout(timer);
  }, [
    settings,
    items,
    bbs,
    includeBbs,
    includeProforma,
    activeSiteId,
    activeBillId,
    saveBillForSite,
  ]);

  // Keep unlinked site expenses automatically associated with managed sites
  useEffect(() => {
    setSiteExpensesData((prev) => {
      const { nextData, changed } = migrateExpensesSiteLinks(prev, sites);
      return changed ? nextData : prev;
    });
  }, [sites]);

  // Keep unlinked legacy workers & attendance automatically assigned to Site #1
  useEffect(() => {
    const defaultSiteId = sites[0]?.id;
    if (!defaultSiteId) return;
    setWorkforceData((prev) => {
      const { data, changed } = migrateWorkforceSiteLinks(prev, defaultSiteId);
      return changed ? data : prev;
    });
  }, [sites]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    const themeColor = isDark ? '#050706' : '#FFFFFF';
    let metaThemeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!metaThemeColor) {
      metaThemeColor = document.createElement('meta');
      metaThemeColor.name = 'theme-color';
      document.head.appendChild(metaThemeColor);
    }
    metaThemeColor.setAttribute('content', themeColor);
    try {
      localStorage.setItem(STORAGE_KEY_THEME, isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage errors
    }
  }, [isDark]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(settings));
      localStorage.setItem(
        STORAGE_KEY_ENABLE_RETENTION,
        settings.enableRetention ? 'true' : 'false'
      );
      localStorage.setItem(
        STORAGE_KEY_ENABLE_TDS,
        settings.enableTds ? 'true' : 'false'
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_ITEMS, JSON.stringify(items));
    } catch {
      // Ignore storage quota errors
    }
  }, [items]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_INCLUDE_BBS, includeBbs ? 'true' : 'false');
    } catch {
      // Ignore storage errors
    }
  }, [includeBbs]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_BBS, JSON.stringify(bbs));
      localStorage.setItem(STORAGE_KEY_BBS_SHAPES, JSON.stringify(bbs.shapes));
    } catch {
      // Ignore storage quota errors
    }
  }, [bbs]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_EXPORT_DESIGN, designMode);
    } catch {
      // Ignore storage errors
    }
  }, [designMode]);

  // Optimized debounced persistence for Workforce & Attendance module
  useEffect(() => {
    const timer = window.setTimeout(() => {
      saveWorkforceData(workforceData);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [workforceData]);

  // Optimized debounced persistence for Site Expenses module
  useEffect(() => {
    const timer = window.setTimeout(() => {
      saveSiteExpensesData(siteExpensesData);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [siteExpensesData]);

  // Optimized debounced persistence for Vendor Master directory
  useEffect(() => {
    const timer = window.setTimeout(() => {
      saveVendorProfiles(vendors);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [vendors]);

  const handleUpsertVendor = useCallback(
    (input: UpsertVendorInput): VendorProfile => {
      const result = upsertVendorProfile(vendors, input);
      setVendors(result.vendors);
      if (result.wasRenamed && result.previousName) {
        const oldName = result.previousName;
        const newName = result.saved.name;
        setSiteExpensesData((prev) => {
          const { nextData, updatedExpensesCount } = renameVendorAcrossExpensesData(
            prev,
            oldName,
            newName
          );
          showToast(
            updatedExpensesCount > 0
              ? `Renamed "${oldName}" to "${newName}" (${updatedExpensesCount} linked ${
                  updatedExpensesCount === 1 ? 'bill' : 'bills'
                } updated)`
              : `Renamed vendor "${oldName}" to "${newName}"`
          );
          return nextData;
        });
      } else {
        showToast(
          input.id
            ? `Updated vendor "${result.saved.name}"`
            : `Added vendor "${result.saved.name}" to Vendor Master`
        );
      }
      return result.saved;
    },
    [vendors]
  );

  const handleDeleteVendor = useCallback(
    (target: { vendorId?: string; vendorName: string }, mode: VendorDeleteMode) => {
      const res = deleteVendorFromData(vendors, siteExpensesData, target, mode);
      setVendors(res.nextVendors);
      if (mode === 'WITH_LINKED_BILLS') {
        setSiteExpensesData(res.nextExpensesData);
        showToast(
          `Deleted "${target.vendorName}" and ${res.removedBillsCount} linked ${
            res.removedBillsCount === 1 ? 'bill' : 'bills'
          }`
        );
      } else {
        showToast(`Removed "${target.vendorName}" from Vendor Master (past bills kept)`);
      }
    },
    [vendors, siteExpensesData]
  );

  const handleCustomSiteBgChange = (nextBg: string | null) => {
    setCustomSiteBg(nextBg);
    saveCustomSiteBg(nextBg);
    showToast(
      nextBg ? 'Custom site background updated' : 'Restored default architectural photography'
    );
  };

  const handleIncludeBbsChange = (next: boolean) => {
    setIncludeBbs(next);
    if (!next && activeTab === 'BBS SHEET') {
      setActiveTab('MEASUREMENT SHEET');
    }
  };

  const linkedSteelBoqItem = useMemo(
    () =>
      includeBbs && bbs.linkedBoqItemId
        ? items.find((i) => i.id === bbs.linkedBoqItemId)
        : undefined,
    [includeBbs, bbs.linkedBoqItemId, items]
  );

  const computedBbs = useMemo(
    () => computeBbsDocument(bbs, linkedSteelBoqItem?.rate),
    [bbs, linkedSteelBoqItem?.rate]
  );

  const summary = useMemo(
    () =>
      computeBillingSummary(
        items,
        settings,
        includeBbs ? { enabled: true, bbs, computedBbs } : undefined
      ),
    [items, settings, includeBbs, bbs, computedBbs]
  );

  const toggleTheme = () => setIsDark((prev) => !prev);

  const handleUnlock = (rememberOnDevice: boolean) => {
    try {
      if (rememberOnDevice) {
        localStorage.setItem(STORAGE_KEY_UNLOCK, 'true');
        sessionStorage.removeItem(STORAGE_KEY_UNLOCK);
      } else {
        sessionStorage.setItem(STORAGE_KEY_UNLOCK, 'true');
        localStorage.removeItem(STORAGE_KEY_UNLOCK);
      }
    } catch {
      // Ignore storage errors
    }
    setIsUnlocked(true);
  };

  const handleLock = () => {
    try {
      localStorage.removeItem(STORAGE_KEY_UNLOCK);
      sessionStorage.removeItem(STORAGE_KEY_UNLOCK);
    } catch {
      // Ignore storage errors
    }
    setIsUnlocked(false);
  };

  const lastFileReadyAtRef = useRef<number>(0);

  useEffect(() => {
    const onFileReady = () => {
      lastFileReadyAtRef.current = Date.now();
      setToast(null);
    };
    window.addEventListener(AIRAVATA_PDF_READY_EVENT, onFileReady);
    window.addEventListener(AIRAVATA_EXCEL_READY_EVENT, onFileReady);
    return () => {
      window.removeEventListener(AIRAVATA_PDF_READY_EVENT, onFileReady);
      window.removeEventListener(AIRAVATA_EXCEL_READY_EVENT, onFileReady);
    };
  }, []);

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    if (
      type === 'success' &&
      Date.now() - lastFileReadyAtRef.current < 3000 &&
      /(\bpdf\b|\bexcel\b|\.xlsx\b|\.pdf\b)/i.test(text)
    ) {
      return;
    }
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((current) => (current?.text === text ? null : current));
    }, 3500);
  };

  const handleCreateAndLinkSteelBoq = () => {
    const newId = `bbs-steel-${Date.now()}`;
    const newItem: BOQItem = {
      id: newId,
      srNo: String(items.length + 1),
      description:
        'Supply, cutting, bending, binding & placing Reinforcement Steel Fe500D (As per BBS)',
      sacCode: settings.defaultSacCode || '995411',
      unit: 'MT',
      woQty: 50,
      rate: bbs.settings.flatRatePerMt || 11500,
      previousQty: 0,
      remarks: 'Linked to BBS Sheet',
      measurements: [],
    };
    setItems((prev) => [...prev, newItem]);
    setBbs((prev) => ({ ...prev, linkedBoqItemId: newId }));
    showToast(`Created & linked BOQ Item ${newItem.srNo} (MT) to BBS Sheet`);
  };

  const handleSyncLinkedBoqRate = (rate: number) => {
    if (!bbs.linkedBoqItemId) return;
    setItems((prev) =>
      prev.map((item) =>
        item.id === bbs.linkedBoqItemId ? { ...item, rate } : item
      )
    );
  };

  const handleParseAI = async (rawText: string, imageFile: File | null) => {
    setIsParsing(true);
    setParseError(null);
    try {
      const parsedItems = await parseMeasurementsWithGemini({
        rawText,
        defaultSacCode: settings.defaultSacCode,
        defaultProjectName: settings.projectName,
        imageFile,
      });
      setItems(parsedItems);
      showToast(
        `Parsed ${parsedItems.length} BOQ ${
          parsedItems.length === 1 ? 'item' : 'items'
        } with Gemini AI`
      );
    } catch (err) {
      setParseError(
        err instanceof Error
          ? err.message
          : 'Failed to parse measurements with Gemini AI.'
      );
    } finally {
      setIsParsing(false);
    }
  };

  const handleDownloadExcel = async () => {
    setIsExporting(true);
    try {
      await downloadLinkedExcelWorkbook({
        items,
        settings,
        includeProforma,
        showZeroQtyItems,
        includeBbs,
        bbs: includeBbs ? bbs : undefined,
        designMode,
      });
      const prefix = designMode === 'pro' ? 'Pro Design ' : '';
      showToast(
        includeBbs
          ? `${prefix}Linked Excel workbook with BBS sheets (.xlsx) downloaded`
          : `${prefix}Linked Excel workbook (.xlsx) downloaded`
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to export Excel workbook',
        'error'
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleHeaderPdfClick = () => {
    if (designMode === 'pro') {
      setProPdfModalOpen(true);
      return;
    }
    try {
      switch (activeTab) {
        case 'MEASUREMENT SHEET':
          downloadMeasurementSheetPdf(settings, summary);
          break;
        case 'CUMULATIVE':
          downloadCumulativePdf(settings, summary);
          break;
        case 'Abstract':
          downloadAbstractPdf(settings, summary);
          break;
        case 'Tax Invoice':
          downloadTaxInvoicePdf(settings, summary, showZeroQtyItems);
          break;
        case 'BBS SHEET':
          downloadBbsA4LandscapePdf(settings, bbs, computedBbs);
          break;
      }
      showToast(`${activeTab} A4 PDF downloaded`);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to generate A4 PDF',
        'error'
      );
    }
  };

  const handleResetSample = () => {
    setSettings(DEFAULT_SETTINGS);
    setItems(INITIAL_BOQ_ITEMS);
    setParseError(null);
    showToast('Restored Tower 2 Sub-Structure sample bill');
  };

  const handleSaveSiteModal = useCallback(
    (
      input: NewSiteInput,
      options: { isEdit: boolean; siteId?: string; switchToNew: boolean }
    ) => {
      if (options.isEdit && options.siteId) {
        updateSite(options.siteId, input);
        showToast(`Updated site profile "${input.name}"`);
      } else {
        const { site } = addSite(input, { switchToNew: options.switchToNew });
        showToast(
          options.switchToNew
            ? `Created "${site.name}" (${site.code}) and switched workspace`
            : `Added "${site.name}" (${site.code}) to sites portfolio`
        );
      }
      setSiteModalOpen(false);
      setEditingSite(null);
    },
    [addSite, updateSite]
  );

  const handleManualSaveBill = () => {
    const saved = saveBillForSite({
      siteId: activeSiteId,
      billId: activeBillId,
      snapshot: latestSnapshotRef.current,
    });
    showToast(`Saved ${saved.billNumber} for ${activeSite.name}`);
  };

  const handleCreateNextBill = (billType: RaBillType) => {
    const created = createNextRaBillForSite(
      activeSiteId,
      billType,
      latestSnapshotRef.current
    );
    if (!created) return;
    setActiveModule('billing');
    setActiveTab('MEASUREMENT SHEET');
    showToast(
      `Created ${created.billNumber} for ${activeSite.name} — previous cumulative qty carried forward`
    );
  };

  const handleOpenBillInBilling = (bill: SavedRaBill) => {
    loadBillIntoBilling(bill.id);
    setActiveModule('billing');
    showToast(`Loaded ${bill.billNumber} (${activeSite.name})`);
  };

  const handleDownloadFullBackup = () => {
    try {
      // Flush active bill snapshot into siteBills copy so latest edits are always captured
      const currentSnapshot = latestSnapshotRef.current;
      const mergedBills = activeBillId
        ? siteBills.map((bill) =>
            bill.id === activeBillId
              ? {
                  ...bill,
                  snapshot: currentSnapshot,
                  updatedAt: new Date().toISOString(),
                }
              : bill
          )
        : siteBills;
      const payload = createUnifiedBackupPayload({
        sites,
        activeSiteId,
        siteBills: mergedBills,
        projectSettings: settings,
        boqItems: items,
        bbsDocument: bbs,
        includeBbs,
        workforce: workforceData,
        siteExpenses: siteExpensesData,
        vendors,
      });
      const filename = downloadUnifiedBackupJson(payload);
      setMenuOpen(false);
      showToast(`Full Suite Backup saved (${filename})`);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to create Full Suite Backup',
        'error'
      );
    }
  };

  const handleRestoreFullBackupFile = async (file: File) => {
    try {
      const text = await file.text();
      const { payload, multiSiteStore, summary: restoredSummary } =
        validateUnifiedBackupJson(text);

      // Apply validated payload atomically only after full schema validation succeeds
      replaceMultiSiteStore(multiSiteStore);
      setSettings(payload.projectSettings);
      setItems(payload.boqItems);
      setBbs(payload.bbsDocument);
      setIncludeBbs(payload.includeBbs);
      setWorkforceData(payload.workforce);
      setSiteExpensesData(payload.siteExpenses);
      setVendors(payload.vendors);
      setMenuOpen(false);

      showToast(
        `Restored ${restoredSummary.sitesCount} sites, ${restoredSummary.billsCount} RA bills, ${restoredSummary.workersCount} workers & ${restoredSummary.expensesCount} expenses`
      );
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : 'Invalid backup file. Existing records were not changed.',
        'error'
      );
    }
  };

  if (!isUnlocked) {
    return (
      <LockScreen
        isDark={isDark}
        onToggleTheme={toggleTheme}
        onUnlock={handleUnlock}
        customPhotoUrl={customSiteBg}
      />
    );
  }

  const navSheets = includeBbs
    ? [...BASE_NAV_SHEETS, { label: 'BBS Sheet', tab: 'BBS SHEET' as PreviewTab }]
    : BASE_NAV_SHEETS;
  const isFullWidthBbs = includeBbs && activeTab === 'BBS SHEET';
  const activeWorkerCount = workforceData.workers.filter((w) => w.active).length;

  const ambientCustomPhoto = activeSite.coverPhotoDataUrl || customSiteBg;

  return (
    <div className="min-h-screen bg-[#EFEFED] text-[#121614] dark:bg-[#050706] dark:text-[#F3F5F4] print:bg-white print:text-black">
      {/* Solid Edge-to-Edge iPadOS-Seamless Sticky Header (ZERO Blur Scrim, Exact Safe-Area Inset) */}
      <header
        data-testid="app-top-header"
        className="no-print sticky top-0 left-0 right-0 z-30 w-full border-b border-black/[0.08] bg-[#FFFFFF] pt-[env(safe-area-inset-top,0px)] dark:border-white/[0.09] dark:bg-[#050706]"
      >
        <div className="mx-auto flex h-14 max-w-[1680px] items-center justify-between gap-2 px-4 sm:gap-4 sm:px-5">
          <a
            href="#workspace"
            onClick={(e) => {
              e.preventDefault();
              setActiveModule('billing');
              setActiveTab('MEASUREMENT SHEET');
            }}
            className="flex min-w-0 items-center gap-2 text-[14px] font-medium tracking-[-0.02em] text-[#121614] dark:text-[#F3F5F4] whitespace-nowrap sm:gap-2.5 sm:text-[15px]"
          >
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border border-black/[0.12] bg-[#121614] text-[12px] font-semibold text-white dark:border-white/[0.18] dark:bg-white dark:text-[#050706]">
              A
            </span>
            <span className="truncate">Airavata Business Suite</span>
          </a>

          {activeModule === 'billing' ? (
            <nav
              aria-label="Workbook sheets"
              className="hidden items-center gap-1 rounded-full border border-black/[0.07] bg-black/[0.035] p-1 text-xs font-medium dark:border-white/[0.10] dark:bg-white/[0.05] lg:flex"
            >
              {navSheets.map(({ label, tab }) => {
                const active = activeTab === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setActiveTab(tab)}
                    className={`rounded-full px-3.5 py-1.5 transition-all whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#121614] text-white shadow-xs dark:bg-white dark:text-[#050706]'
                        : 'text-[#5F6964] hover:text-[#121614] dark:text-[#8B9490] dark:hover:text-[#F3F5F4]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </nav>
          ) : (
            <nav
              aria-label="Workforce sections"
              className="hidden items-center gap-1 rounded-full border border-black/[0.07] bg-black/[0.035] p-1 text-xs font-medium dark:border-white/[0.10] dark:bg-white/[0.05] lg:flex"
            >
              <button
                type="button"
                onClick={() => setActiveModule('site_profile')}
                className={`rounded-full px-3.5 py-1.5 transition-all whitespace-nowrap shrink-0 ${
                  activeModule === 'site_profile'
                    ? 'bg-[#121614] text-white shadow-xs dark:bg-white dark:text-[#050706]'
                    : 'text-[#5F6964] hover:text-[#121614] dark:text-[#8B9490] dark:hover:text-[#F3F5F4]'
                }`}
              >
                Sites
              </button>
              <button
                type="button"
                onClick={() => setActiveModule('billing')}
                className="rounded-full px-3.5 py-1.5 text-[#5F6964] transition-all hover:text-[#121614] dark:text-[#8B9490] dark:hover:text-[#F3F5F4] whitespace-nowrap shrink-0"
              >
                RA Billing &amp; BBS
              </button>
              <button
                type="button"
                onClick={() => setActiveModule('workers')}
                className={`rounded-full px-3.5 py-1.5 transition-all whitespace-nowrap shrink-0 ${
                  activeModule === 'workers'
                    ? 'bg-[#121614] text-white shadow-xs dark:bg-white dark:text-[#050706]'
                    : 'text-[#5F6964] hover:text-[#121614] dark:text-[#8B9490] dark:hover:text-[#F3F5F4]'
                }`}
              >
                Daily Attendance
              </button>
              <button
                type="button"
                onClick={() => setActiveModule('payroll_dashboard')}
                className={`rounded-full px-3.5 py-1.5 transition-all whitespace-nowrap shrink-0 ${
                  activeModule === 'payroll_dashboard'
                    ? 'bg-[#121614] text-white shadow-xs dark:bg-white dark:text-[#050706]'
                    : 'text-[#5F6964] hover:text-[#121614] dark:text-[#8B9490] dark:hover:text-[#F3F5F4]'
                }`}
              >
                Payment Dashboard
              </button>
              <button
                type="button"
                onClick={() => setActiveModule('site_expenses')}
                className={`rounded-full px-3.5 py-1.5 transition-all whitespace-nowrap shrink-0 ${
                  activeModule === 'site_expenses'
                    ? 'bg-[#121614] text-white shadow-xs dark:bg-white dark:text-[#050706]'
                    : 'text-[#5F6964] hover:text-[#121614] dark:text-[#8B9490] dark:hover:text-[#F3F5F4]'
                }`}
              >
                Site Expenses
              </button>
            </nav>
          )}

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {activeModule === 'billing' && (
              <>
                {/* Classic / Pro Design Export Style Segmented Pill (shown on md+ screens; mobile uses PreviewTabs) */}
                <div
                  role="radiogroup"
                  aria-label="Export design style"
                  title="Switch between your original traditional format and the upgraded corporate design."
                  className="hidden items-center rounded-full border border-black/[0.07] bg-black/[0.035] p-0.5 text-[11px] font-medium dark:border-white/[0.10] dark:bg-white/[0.06] xl:inline-flex"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={designMode === 'classic'}
                    onClick={() => setDesignMode('classic')}
                    className={`rounded-full px-3 py-1 transition-all whitespace-nowrap ${
                      designMode === 'classic'
                        ? 'bg-[#121614] text-white shadow-xs dark:bg-white dark:text-[#050706]'
                        : 'text-[#5F6964] hover:text-[#121614] dark:text-[#8B9490] dark:hover:text-[#F3F5F4]'
                    }`}
                  >
                    Classic
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={designMode === 'pro'}
                    onClick={() => setDesignMode('pro')}
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1 transition-all whitespace-nowrap ${
                      designMode === 'pro'
                        ? 'bg-[#121614] text-white shadow-xs dark:bg-white dark:text-[#050706]'
                        : 'text-[#5F6964] hover:text-[#121614] dark:text-[#8B9490] dark:hover:text-[#F3F5F4]'
                    }`}
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>Pro Design</span>
                  </button>
                </div>

                <button
                  type="button"
                  disabled={activeTab !== 'BBS SHEET' && items.length === 0}
                  onClick={handleHeaderPdfClick}
                  title={
                    designMode === 'pro'
                      ? 'Open Executive Pro PDF preview & download (Current Tab or Full Pack)'
                      : `Download ${activeTab} as Classic A4 PDF`
                  }
                  className="hidden items-center gap-1.5 rounded-full border border-black/[0.09] bg-black/[0.035] px-3.5 py-2 text-xs font-medium text-[#121614] transition-all hover:bg-black/[0.08] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/[0.12] dark:bg-white/[0.07] dark:text-[#F3F5F4] dark:hover:bg-white/[0.14] whitespace-nowrap shrink-0 md:inline-flex"
                >
                  {designMode === 'pro' ? (
                    <Sparkles className="h-3.5 w-3.5" />
                  ) : (
                    <Printer className="h-3.5 w-3.5" />
                  )}
                  <span>{designMode === 'pro' ? 'Download Pro PDF' : 'PDF (A4)'}</span>
                </button>

                <button
                  type="button"
                  disabled={isExporting || items.length === 0}
                  onClick={handleDownloadExcel}
                  title={
                    designMode === 'pro'
                      ? 'Download Executive Pro styled linked Excel workbook (.xlsx)'
                      : 'Download Classic linked Excel workbook (.xlsx)'
                  }
                  className="hidden items-center gap-1.5 rounded-full bg-[#121614] px-4 py-2 text-xs font-medium text-white transition-all hover:bg-black active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-[#050706] dark:hover:bg-[#E7ECE9] whitespace-nowrap shrink-0 md:inline-flex"
                >
                  {isExporting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : designMode === 'pro' ? (
                    <Sparkles className="h-3.5 w-3.5" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {designMode === 'pro' ? 'Download Pro Excel' : 'Export .xlsx'}
                  </span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={handleLock}
              aria-label="Lock application"
              title="Lock app"
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-black/[0.09] bg-black/[0.035] px-2.5 text-xs font-medium text-[#121614] transition-all hover:bg-black/[0.08] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#121614] dark:border-white/[0.12] dark:bg-white/[0.07] dark:text-[#F3F5F4] dark:hover:bg-white/[0.14] dark:focus-visible:ring-white whitespace-nowrap shrink-0 sm:px-3"
            >
              <Lock className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Lock</span>
            </button>

            <button
              type="button"
              data-testid="theme-toggle-btn"
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to OLED dark mode'}
              title={isDark ? 'Switch to light mode' : 'Switch to OLED dark mode'}
              className="ron-icon-btn h-9 w-9 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#121614] dark:focus-visible:ring-white"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {/* Top-Right Hamburger Menu Button (≡) */}
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={menuOpen}
              title="Switch Airavata Modules"
              className="ron-icon-btn h-9 w-9 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#121614] dark:focus-visible:ring-white"
            >
              <Menu className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Atmospheric Obsidian-Pine / Mist Canvas cleanly BELOW the solid top bar */}
      <div className="ron-canvas relative min-h-[calc(100vh-3.5rem)] pb-24 print:min-h-0 print:bg-white print:pb-0">
        {/* Optional Softly Blended Custom Site Photo Background (Below Top Bar Only) */}
        {ambientCustomPhoto && (
          <div
            aria-hidden="true"
            className="no-print pointer-events-none fixed inset-x-0 bottom-0 top-14 z-0 overflow-hidden select-none"
          >
            <img
              src={ambientCustomPhoto}
              alt=""
              className="h-full w-full scale-105 object-cover opacity-[0.08] blur-3xl grayscale dark:opacity-[0.11]"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-[#EFEFED]/75 via-transparent to-[#EFEFED]/90 dark:from-[#050706]/82 dark:via-transparent dark:to-[#050706]/92" />
          </div>
        )}

        <div className="relative z-10">
          {/* Persistent Global Multi-Site Bar across EVERY module */}
          <GlobalSiteBar
            activeModule={activeModule}
            onOpenSiteProfile={() => setActiveModule('site_profile')}
            onOpenAddSite={() => {
              setEditingSite(null);
              setSiteModalOpen(true);
            }}
            onNotify={showToast}
          />

      {activeModule === 'site_profile' ? (
        <div key="module-site-profile">
          <SiteProfilePage
            workforceData={workforceData}
            onWorkforceDataChange={setWorkforceData}
            siteExpensesData={siteExpensesData}
            onSiteExpensesDataChange={setSiteExpensesData}
            vendors={vendors}
            onQuickAddVendor={handleUpsertVendor}
            contractorSettings={{
              contractorName: settings.contractorName,
              contractorGstin: settings.contractorGstin,
              signatory: settings.signatory,
            }}
            customPhotoUrl={customSiteBg}
            onEditSite={(site) => {
              setEditingSite(site);
              setSiteModalOpen(true);
            }}
            onOpenAddSite={() => {
              setEditingSite(null);
              setSiteModalOpen(true);
            }}
            onOpenBillInBilling={handleOpenBillInBilling}
            onCreateNextBill={handleCreateNextBill}
            onNavigateModule={setActiveModule}
            onNotify={showToast}
          />
        </div>
      ) : activeModule === 'billing' ? (
        <div key="module-billing">
          {/* RonDesignLab 2-Column Smoky-Glass Hero Telemetry Card */}
          <div className="no-print mx-auto max-w-[1680px] space-y-3 px-4 pt-5 sm:px-5">
            {(() => {
              const netBillValue = summary.deductionsEnabled
                ? summary.netPayableAfterDeductions
                : summary.currTotal;
              const woBase = activeSite.workOrderValue || summary.woSubtotal || 1;
              const woProgressPct = Math.min(
                100,
                Math.max(0, Math.round((summary.cumlSubtotal / woBase) * 100))
              );
              const activeBillMeta = activeSiteBills.find(
                (b) => b.id === activeBillId
              );
              const billTone: 'emerald' | 'amber' | 'neutral' =
                activeBillMeta?.status === 'PAID' ||
                activeBillMeta?.status === 'CERTIFIED'
                  ? 'emerald'
                  : activeBillMeta?.status === 'SUBMITTED'
                  ? 'amber'
                  : 'neutral';
              const copyChip = (text: string, label: string) => {
                void navigator.clipboard?.writeText(text);
                showToast(`Copied ${label}: ${text}`);
              };

              return (
                <section className="ron-glass-card relative overflow-hidden p-5 sm:p-6">
                  {(activeSite.coverPhotoDataUrl || customSiteBg) && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-[0.07] grayscale dark:opacity-[0.09]"
                      style={{
                        backgroundImage: `url(${activeSite.coverPhotoDataUrl || customSiteBg})`,
                      }}
                    />
                  )}
                  <div className="relative z-10 grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
                    {/* Left Telemetry Column */}
                    <div className="space-y-4 lg:col-span-7">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#66706A] dark:text-white/50">
                          RA BILLING &amp; BBS TELEMETRY
                        </span>
                        <span className="ron-pill-neutral inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold">
                          <TelemetryStatusDot
                            label={activeBillMeta?.status || 'DRAFT'}
                            tone={billTone}
                            variant="dot"
                          />
                        </span>
                        {includeBbs && (
                          <span className="ron-pill-emerald inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold">
                            BBS Linked · {computedBbs.grandNetBillableMt.toFixed(2)} MT
                          </span>
                        )}
                      </div>

                      <div>
                        <h1 className="ron-heading text-2xl text-[#121614] dark:text-[#F4F6F5] sm:text-[28px]">
                          {settings.projectName || activeSite.name || 'Civil Construction Billing'}
                        </h1>
                        <p className="mt-1 text-xs text-[#66706A] dark:text-white/55">
                          {settings.contractorName} → {settings.buyerName}
                        </p>
                      </div>

                      {/* Copyable Code Pills */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => copyChip(settings.raBillNo, 'RA Bill No')}
                          className="ron-pill-neutral inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[10.5px] font-medium transition-colors hover:bg-black/[0.08] dark:hover:bg-white/[0.12]"
                        >
                          <span>{settings.raBillNo}</span>
                          <Copy className="h-2.5 w-2.5 opacity-60" />
                        </button>
                        <button
                          type="button"
                          onClick={() => copyChip(settings.invoiceNo, 'Invoice No')}
                          className="ron-pill-neutral inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[10.5px] font-medium transition-colors hover:bg-black/[0.08] dark:hover:bg-white/[0.12]"
                        >
                          <span>INV: {settings.invoiceNo}</span>
                          <Copy className="h-2.5 w-2.5 opacity-60" />
                        </button>
                        <button
                          type="button"
                          onClick={() => copyChip(settings.woNo, 'WO No')}
                          className="ron-pill-neutral inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[10.5px] font-medium transition-colors hover:bg-black/[0.08] dark:hover:bg-white/[0.12]"
                        >
                          <span>WO: {settings.woNo}</span>
                          <Copy className="h-2.5 w-2.5 opacity-60" />
                        </button>
                      </div>

                      {/* Hairline Telemetry KV Rows */}
                      <div className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
                        <div className="ron-kv-row">
                          <span className="ron-kv-label">This Bill Taxable</span>
                          <span className="ron-kv-value">
                            ₹ {formatINR(summary.currSubtotal)}
                          </span>
                        </div>
                        <div className="ron-kv-row">
                          <span className="ron-kv-label">
                            {summary.deductionsEnabled
                              ? 'Net Payable (Post-Ded.)'
                              : 'Net Payable (Incl. GST)'}
                          </span>
                          <span className="ron-kv-value font-semibold text-[#108258] dark:text-[#34D399]">
                            ₹ {formatINR(netBillValue)}
                          </span>
                        </div>
                        <div className="ron-kv-row">
                          <span className="ron-kv-label">Active BOQ Items</span>
                          <span className="ron-kv-value">
                            {items.length} {items.length === 1 ? 'item' : 'items'} · GST{' '}
                            {settings.cgstPercent + settings.sgstPercent}%
                          </span>
                        </div>
                        <div className="ron-kv-row">
                          <span className="ron-kv-label">WO Billing Progress</span>
                          <span className="ron-kv-value">{woProgressPct}% certified</span>
                        </div>
                      </div>
                    </div>

                    {/* Right Architectural Wireframe Telemetry Column */}
                    <div className="flex flex-col items-center justify-between gap-3 rounded-[22px] border border-black/[0.07] bg-black/[0.02] p-4 dark:border-white/[0.07] dark:bg-white/[0.025] lg:col-span-5">
                      <div className="flex w-full items-center justify-between text-[10px] font-mono uppercase tracking-[0.12em] text-[#66706A] dark:text-white/45">
                        <span>
                          {includeBbs ? 'REBAR BBS CAD SCHEMATIC' : 'WO BILLING ELEVATION'}
                        </span>
                        <span className="tabular-nums text-[#108258] dark:text-[#34D399]">
                          {includeBbs
                            ? `${computedBbs.rows.length} BARS · ${computedBbs.grandNetBillableMt.toFixed(2)} MT`
                            : `${woProgressPct}% CERTIFIED`}
                        </span>
                      </div>

                      <div className="flex w-full items-center justify-center py-1">
                        {includeBbs ? (
                          <RebarBbsWireframe className="h-[118px] w-full max-w-[300px]" />
                        ) : (
                          <TowerElevationWireframe
                            certifiedPercent={woProgressPct}
                            pendingPercent={Math.max(0, 100 - woProgressPct)}
                            className="h-[118px] w-full max-w-[260px]"
                          />
                        )}
                      </div>

                      <div className="flex w-full items-center justify-between gap-3 border-t border-black/[0.06] pt-2.5 text-[10.5px] dark:border-white/[0.06]">
                        <span className="min-w-0 truncate font-mono text-[#66706A] dark:text-white/50">
                          {activeSite.code} · {activeSite.address}
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-mono text-[#108258] dark:text-[#34D399]">
                          <Check className="h-3 w-3" />
                          Live Formulas Ready
                        </span>
                      </div>
                    </div>
                  </div>
                </section>
              );
            })()}

            {/* Site-Linked Multi-RA Bill History Switcher Bar */}
            <div
              data-testid="site-bills-bar"
              className="ron-glass-card flex flex-wrap items-center justify-between gap-2.5 !rounded-[22px] px-4 py-2.5"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#6E6E73] dark:text-[#86868B]">
                  Site Bills · {activeSite.code}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {activeSiteBills.map((bill) => {
                    const isActiveBill = bill.id === activeBillId;
                    const dotColor =
                      bill.status === 'PAID'
                        ? 'bg-[#30D158]'
                        : bill.status === 'CERTIFIED'
                        ? 'bg-[#0A84FF]'
                        : bill.status === 'SUBMITTED'
                        ? 'bg-[#FF9F0A]'
                        : 'bg-[#86868B]';
                    return (
                      <button
                        key={bill.id}
                        type="button"
                        data-testid={`bill-pill-${bill.billNumber}`}
                        onClick={() => {
                          if (!isActiveBill) {
                            loadBillIntoBilling(bill.id);
                            showToast(`Switched to ${bill.billNumber} (${activeSite.name})`);
                          }
                        }}
                        title={`${bill.billNumber} · ${bill.status} · Net ₹${formatINR(
                          bill.cachedTotals.netPayable
                        )}`}
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-all active:scale-[0.98] whitespace-nowrap ${
                          isActiveBill
                            ? 'bg-[#1D1D1F] text-white shadow-xs dark:bg-white dark:text-black'
                            : 'border border-black/[0.08] bg-black/[0.03] text-[#1D1D1F] hover:bg-black/[0.07] dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-[#F5F5F7] dark:hover:bg-white/[0.11]'
                        }`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />
                        <span>{bill.billNumber}</span>
                        <span
                          className={`font-mono text-[10.5px] font-medium tabular-nums ${
                            isActiveBill
                              ? 'text-white/75 dark:text-black/65'
                              : 'text-[#6E6E73] dark:text-[#86868B]'
                          }`}
                        >
                          ₹{formatINR(bill.cachedTotals.netPayable)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="save-current-bill-btn"
                  onClick={handleManualSaveBill}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-black/[0.08] bg-black/[0.04] px-3 text-xs font-semibold text-[#1D1D1F] transition-all hover:bg-black/[0.08] active:scale-[0.98] dark:border-white/[0.12] dark:bg-white/[0.07] dark:text-[#F5F5F7] dark:hover:bg-white/[0.13] whitespace-nowrap"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>Save Bill</span>
                </button>
                <button
                  type="button"
                  data-testid="create-next-ra-btn"
                  onClick={() => handleCreateNextBill('RA')}
                  title="Roll current cumulative quantities into Previous Qty and start next RA Bill"
                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#1D1D1F] px-3.5 text-xs font-semibold text-white transition-all hover:bg-black active:scale-[0.98] dark:bg-white dark:text-black dark:hover:bg-[#E5E5EA] whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Next RA Bill</span>
                </button>
                <button
                  type="button"
                  data-testid="create-final-bill-btn"
                  onClick={() => handleCreateNextBill('FINAL')}
                  title="Roll cumulative quantities into Previous Qty and start FINAL BILL"
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-black/[0.08] bg-black/[0.04] px-3 text-xs font-semibold text-[#1D1D1F] transition-all hover:bg-black/[0.08] active:scale-[0.98] dark:border-white/[0.12] dark:bg-white/[0.07] dark:text-[#F5F5F7] dark:hover:bg-white/[0.13] whitespace-nowrap"
                >
                  <FileCheck2 className="h-3.5 w-3.5" />
                  <span>Final Bill</span>
                </button>
              </div>
            </div>
          </div>

          {/* Main Split Workspace (expands to full width on BBS SHEET tab) */}
          <main
            id="workspace"
            className="mx-auto grid max-w-[1680px] grid-cols-1 items-start gap-5 px-4 pb-24 pt-5 sm:px-5 lg:grid-cols-12 print:block print:max-w-none print:p-0"
          >
            {/* Left Panel: Collapsible Settings + Smart AI Input + Editable Table */}
            {!isFullWidthBbs && (
              <div className="no-print space-y-5 lg:col-span-5">
                <SettingsPanel
                  settings={settings}
                  onChange={setSettings}
                  customSiteBg={customSiteBg}
                  onCustomSiteBgChange={handleCustomSiteBgChange}
                />
                <InputPanel
                  settings={settings}
                  items={items}
                  onItemsChange={setItems}
                  onResetSample={handleResetSample}
                  onParseAI={handleParseAI}
                  isParsing={isParsing}
                  parseError={parseError}
                  linkedBbsBoqItemId={includeBbs ? bbs.linkedBoqItemId : null}
                  linkedBbsExecutedMt={computedBbs.grandNetBillableMt}
                  onJumpToBbs={
                    includeBbs ? () => setActiveTab('BBS SHEET') : undefined
                  }
                />
              </div>
            )}

            {/* Right Panel: Live Preview Tabs & Linked Export */}
            <div className={isFullWidthBbs ? 'lg:col-span-12' : 'lg:col-span-7'}>
              <PreviewTabs
                activeTab={activeTab}
                onActiveTabChange={setActiveTab}
                settings={settings}
                onSettingsChange={setSettings}
                summary={summary}
                includeProforma={includeProforma}
                onIncludeProformaChange={setIncludeProforma}
                showZeroQtyItems={showZeroQtyItems}
                onShowZeroQtyItemsChange={setShowZeroQtyItems}
                includeBbs={includeBbs}
                onIncludeBbsChange={handleIncludeBbsChange}
                bbs={bbs}
                computedBbs={computedBbs}
                boqItems={items}
                onBbsChange={setBbs}
                onCreateAndLinkSteelBoq={handleCreateAndLinkSteelBoq}
                onSyncLinkedBoqRate={handleSyncLinkedBoqRate}
                onNotify={showToast}
                onDownloadExcel={handleDownloadExcel}
                isExporting={isExporting}
                designMode={designMode}
                onOpenProPdf={() => setProPdfModalOpen(true)}
              />
            </div>
          </main>

          {/* Executive Pro PDF Preview & Export Modal */}
          <ProPdfReport
            isOpen={proPdfModalOpen}
            onClose={() => setProPdfModalOpen(false)}
            activeTab={activeTab}
            settings={settings}
            summary={summary}
            showZeroQtyItems={showZeroQtyItems}
            includeBbs={includeBbs}
            bbs={bbs}
            computedBbs={computedBbs}
            onNotify={showToast}
          />
        </div>
      ) : activeModule === 'site_expenses' ? (
        <div key="module-site-expenses">
          <SiteExpensesModule
            data={siteExpensesData}
            vendors={vendors}
            settings={settings}
            billingSummary={summary}
            workforceData={workforceData}
            customPhotoUrl={customSiteBg}
            onDataChange={setSiteExpensesData}
            onUpsertVendor={handleUpsertVendor}
            onDeleteVendor={handleDeleteVendor}
            onOpenSiteProfile={(siteId) => {
              setActiveSiteId(siteId);
              setActiveModule('site_profile');
            }}
            onNotify={showToast}
          />
        </div>
      ) : (
        <div key={`module-${activeModule}`}>
          <WorkersModule
            activeView={
              activeModule === 'payroll_dashboard' ? 'payroll_dashboard' : 'workers'
            }
            data={workforceData}
            settings={settings}
            onDataChange={setWorkforceData}
            onSwitchView={setActiveModule}
            onNotify={showToast}
            customPhotoUrl={customSiteBg}
          />
        </div>
      )}

        </div>
      </div>

      {/* Bottom-Center Floating Frosted-Glass Module Dock */}
      <FloatingGlassDock
        activeModule={activeModule}
        onSelectModule={setActiveModule}
      />

      {/* Right-Side Slide-Over Module Navigation Drawer */}
      <AppMenuDrawer
        isOpen={menuOpen}
        activeModule={activeModule}
        onSelectModule={setActiveModule}
        onClose={() => setMenuOpen(false)}
        activeWorkerCount={activeWorkerCount}
        siteExpensesCount={siteExpensesData.expenses.length}
        sitesCount={sites.length}
        onDownloadFullBackup={handleDownloadFullBackup}
        onRestoreFullBackupFile={handleRestoreFullBackupFile}
      />

      {/* Create / Edit Construction Site Modal (root level so z-50 stacks cleanly) */}
      <SiteFormModal
        isOpen={siteModalOpen}
        editingSite={editingSite}
        onSave={handleSaveSiteModal}
        onClose={() => {
          setSiteModalOpen(false);
          setEditingSite(null);
        }}
      />

      {/* Universal Failsafe Excel Download Toast (Download Again + iPad Share Sheet) */}
      <ExcelDownloadToast />

      {/* Floating Telemetry Toast (Positioned cleanly at bottom above FloatingGlassDock) */}
      {toast && (
        <ModalPortal>
          <div
            role="status"
            className="no-print apple-toast-enter fixed bottom-24 left-1/2 z-[95] flex max-w-[92vw] -translate-x-1/2 items-center gap-2.5 rounded-full border border-black/[0.12] bg-[#121614]/95 px-5 py-2.5 text-xs font-medium text-[#F3F5F4] shadow-[0_12px_36px_rgba(0,0,0,0.28)] backdrop-blur-2xl dark:border-white/[0.16] dark:bg-[#151B18]/95 dark:shadow-[0_14px_44px_rgba(0,0,0,0.85)]"
          >
            {toast.type === 'error' ? (
              <AlertCircle className="h-4 w-4 shrink-0 text-[#FB7185]" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#34D399]" />
            )}
            <span className="truncate">{toast.text}</span>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}

export default function App() {
  const initialMigrationInput = useMemo(
    () => ({
      settings: loadSavedSettings(),
      items: loadSavedItems(),
      bbs: loadSavedBbsDocument(),
      includeBbs: loadSavedIncludeBbs(),
      includeProforma: true,
    }),
    []
  );

  return (
    <SiteProvider initialMigrationInput={initialMigrationInput}>
      <AppWorkspace />
    </SiteProvider>
  );
}
