import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  MultiSiteStore,
  RaBillSnapshot,
  RaBillStatus,
  RaBillType,
  SavedRaBill,
  SiteProfile,
} from '../types/sites.ts';
import {
  applySiteProfileToProjectSettings,
  buildNextRaBillFromPrevious,
  computeCachedTotalsFromSnapshot,
  loadMultiSiteStore,
  saveMultiSiteStore,
  suggestSiteCode,
  type ExistingBillingMigrationInput,
} from '../utils/siteStorage.ts';
import { getTodayIsoDate } from '../utils/workerCalculator.ts';

export type NewSiteInput = Omit<SiteProfile, 'id' | 'createdAt'>;

export interface BillingLoaderBridge {
  applyBillSnapshot: (bill: SavedRaBill, site: SiteProfile) => void;
  getCurrentWorkspaceSnapshot?: () => RaBillSnapshot | null;
}

export interface SiteContextValue {
  sites: SiteProfile[];
  activeSiteId: string;
  activeSite: SiteProfile;
  setActiveSiteId: (siteId: string) => void;
  addSite: (input: NewSiteInput, options?: { switchToNew?: boolean }) => {
    site: SiteProfile;
    initialBill: SavedRaBill;
  };
  updateSite: (siteId: string, patch: Partial<SiteProfile>) => void;
  deleteSite: (siteId: string) => { ok: boolean; reason?: string };

  siteBills: SavedRaBill[];
  activeSiteBills: SavedRaBill[];
  activeBillId: string | null;
  activeBill: SavedRaBill | null;
  saveBillForSite: (params: {
    siteId: string;
    billId?: string | null;
    snapshot: RaBillSnapshot;
    billNumber?: string;
    billType?: RaBillType;
    status?: RaBillStatus;
    receivedAmount?: number;
  }) => SavedRaBill;
  createNextRaBillForSite: (
    siteId: string,
    billType?: RaBillType,
    fromSnapshot?: RaBillSnapshot | null
  ) => SavedRaBill | null;
  loadBillIntoBilling: (billId: string) => SavedRaBill | null;
  deleteBill: (billId: string) => { ok: boolean; reason?: string };
  updateBillMeta: (
    billId: string,
    patch: Partial<Pick<SavedRaBill, 'status' | 'receivedAmount' | 'billNumber' | 'billDate' | 'invoiceNo'>>
  ) => void;

  /** Register RA Billing workspace bridge so switching sites/bills loads state cleanly */
  registerBillingBridge: (bridge: BillingLoaderBridge | null) => void;
  /** Atomically replace multi-site store from a validated full backup */
  replaceMultiSiteStore: (nextStore: MultiSiteStore) => void;
  /** Whether Attendance / Payment Dashboard / Expenses overview is showing All Sites vs Active Site */
  viewAllSitesOverview: boolean;
  setViewAllSitesOverview: (v: boolean) => void;
}

const SiteContext = createContext<SiteContextValue | null>(null);

interface SiteProviderProps {
  children: React.ReactNode;
  initialMigrationInput?: ExistingBillingMigrationInput;
}

export const SiteProvider: React.FC<SiteProviderProps> = ({
  children,
  initialMigrationInput,
}) => {
  const [store, setStore] = useState<MultiSiteStore>(() =>
    loadMultiSiteStore(initialMigrationInput)
  );

  // Track which SavedRaBill is currently active in the RA Billing workspace
  const [activeBillId, setActiveBillId] = useState<string | null>(() => {
    const initial = loadMultiSiteStore(initialMigrationInput);
    const billsForActive = initial.siteBills.filter((b) => b.siteId === initial.activeSiteId);
    return billsForActive.length > 0 ? billsForActive[billsForActive.length - 1].id : null;
  });

  const [viewAllSitesOverview, setViewAllSitesOverview] = useState<boolean>(false);

  const billingBridgeRef = useRef<BillingLoaderBridge | null>(null);
  const storeRef = useRef<MultiSiteStore>(store);
  storeRef.current = store;
  const activeBillIdRef = useRef<string | null>(activeBillId);
  activeBillIdRef.current = activeBillId;

  // Debounced auto-save to localStorage
  useEffect(() => {
    const timer = window.setTimeout(() => {
      saveMultiSiteStore(store);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [store]);

  const registerBillingBridge = useCallback((bridge: BillingLoaderBridge | null) => {
    billingBridgeRef.current = bridge;
  }, []);

  const activeSite = useMemo<SiteProfile>(() => {
    return store.sites.find((s) => s.id === store.activeSiteId) || store.sites[0];
  }, [store.sites, store.activeSiteId]);

  const activeSiteBills = useMemo<SavedRaBill[]>(() => {
    return store.siteBills.filter((b) => b.siteId === activeSite.id);
  }, [store.siteBills, activeSite.id]);

  const activeBill = useMemo<SavedRaBill | null>(() => {
    if (activeBillId) {
      const found = activeSiteBills.find((b) => b.id === activeBillId);
      if (found) return found;
    }
    return activeSiteBills.length > 0 ? activeSiteBills[activeSiteBills.length - 1] : null;
  }, [activeSiteBills, activeBillId]);

  // Flush the currently loaded RA Billing workspace snapshot into the active SavedRaBill before switching sites/bills
  const flushCurrentBillIfNeeded = useCallback(
    (currentStore: MultiSiteStore): MultiSiteStore => {
      const bridge = billingBridgeRef.current;
      const curBillId = activeBillIdRef.current;
      if (!bridge?.getCurrentWorkspaceSnapshot || !curBillId) return currentStore;
      const snap = bridge.getCurrentWorkspaceSnapshot();
      if (!snap) return currentStore;

      const targetBill = currentStore.siteBills.find((b) => b.id === curBillId);
      if (!targetBill || targetBill.siteId !== currentStore.activeSiteId) return currentStore;

      const updatedTotals = computeCachedTotalsFromSnapshot(snap);
      const updatedBill: SavedRaBill = {
        ...targetBill,
        billNumber: (snap.projectSettings.raBillNo || targetBill.billNumber).trim(),
        billDate: snap.projectSettings.invoiceDate || targetBill.billDate,
        invoiceNo: snap.projectSettings.invoiceNo || targetBill.invoiceNo,
        snapshot: snap,
        cachedTotals: updatedTotals,
        updatedAt: new Date().toISOString(),
      };

      return {
        ...currentStore,
        siteBills: currentStore.siteBills.map((b) => (b.id === curBillId ? updatedBill : b)),
      };
    },
    []
  );

  const setActiveSiteId = useCallback(
    (nextSiteId: string) => {
      const currentStore = storeRef.current;
      if (nextSiteId === currentStore.activeSiteId) return;
      const targetSite = currentStore.sites.find((s) => s.id === nextSiteId);
      if (!targetSite) return;

      const flushedStore = flushCurrentBillIfNeeded(currentStore);
      const targetBills = flushedStore.siteBills.filter((b) => b.siteId === nextSiteId);

      let billToLoad = targetBills.length > 0 ? targetBills[targetBills.length - 1] : null;
      let nextSiteBills = flushedStore.siteBills;

      if (!billToLoad) {
        billToLoad = buildNextRaBillFromPrevious({
          site: targetSite,
          existingBillsForSite: [],
          previousBill: null,
          billType: 'RA',
        });
        nextSiteBills = [...flushedStore.siteBills, billToLoad];
      }

      const nextStore: MultiSiteStore = {
        ...flushedStore,
        activeSiteId: nextSiteId,
        siteBills: nextSiteBills,
      };
      storeRef.current = nextStore;
      setStore(nextStore);
      setActiveBillId(billToLoad.id);
      activeBillIdRef.current = billToLoad.id;
      saveMultiSiteStore(nextStore);

      billingBridgeRef.current?.applyBillSnapshot(billToLoad, targetSite);
    },
    [flushCurrentBillIfNeeded]
  );

  const addSite = useCallback(
    (input: NewSiteInput, options?: { switchToNew?: boolean }) => {
      const switchToNew = options?.switchToNew !== false;
      const currentStore = switchToNew
        ? flushCurrentBillIfNeeded(storeRef.current)
        : storeRef.current;

      const nowIso = new Date().toISOString();
      const newSite: SiteProfile = {
        ...input,
        id: `site-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: input.name.trim(),
        code: (input.code || suggestSiteCode(input.name)).trim().toUpperCase(),
        address: input.address.trim(),
        clientName: input.clientName.trim(),
        clientGstin: input.clientGstin?.trim() || undefined,
        workOrderNo: input.workOrderNo.trim(),
        workOrderValue: Math.max(0, Number(input.workOrderValue) || 0),
        workDescription: input.workDescription.trim(),
        siteEngineer: input.siteEngineer.trim(),
        startDate: input.startDate || getTodayIsoDate(),
        expectedEndDate: input.expectedEndDate || undefined,
        notes: input.notes?.trim() || undefined,
        createdAt: nowIso,
      };

      const initialBill = buildNextRaBillFromPrevious({
        site: newSite,
        existingBillsForSite: [],
        previousBill: null,
        billType: 'RA',
      });

      const nextStore: MultiSiteStore = {
        ...currentStore,
        activeSiteId: switchToNew ? newSite.id : currentStore.activeSiteId,
        sites: [...currentStore.sites, newSite],
        siteBills: [...currentStore.siteBills, initialBill],
      };

      storeRef.current = nextStore;
      setStore(nextStore);
      saveMultiSiteStore(nextStore);

      if (switchToNew) {
        setActiveBillId(initialBill.id);
        activeBillIdRef.current = initialBill.id;
        billingBridgeRef.current?.applyBillSnapshot(initialBill, newSite);
      }

      return { site: newSite, initialBill };
    },
    [flushCurrentBillIfNeeded]
  );

  const updateSite = useCallback(
    (siteId: string, patch: Partial<SiteProfile>) => {
      const currentStore =
        siteId === storeRef.current.activeSiteId
          ? flushCurrentBillIfNeeded(storeRef.current)
          : storeRef.current;

      const nextSites = currentStore.sites.map((s) =>
        s.id === siteId
          ? {
              ...s,
              ...patch,
              name: patch.name !== undefined ? patch.name.trim() : s.name,
              code:
                patch.code !== undefined
                  ? patch.code.trim().toUpperCase()
                  : s.code,
            }
          : s
      );
      const updatedSite = nextSites.find((s) => s.id === siteId);
      // Sync updated site metadata into saved bill snapshots of this site
      const nextBills = updatedSite
        ? currentStore.siteBills.map((b) =>
            b.siteId === siteId
              ? {
                  ...b,
                  snapshot: {
                    ...b.snapshot,
                    projectSettings: applySiteProfileToProjectSettings(
                      updatedSite,
                      b.snapshot.projectSettings
                    ),
                  },
                }
              : b
          )
        : currentStore.siteBills;

      const nextStore: MultiSiteStore = {
        ...currentStore,
        sites: nextSites,
        siteBills: nextBills,
      };
      storeRef.current = nextStore;
      setStore(nextStore);
      saveMultiSiteStore(nextStore);

      // Refresh RA Billing workspace cleanly outside setState updater
      if (updatedSite && siteId === currentStore.activeSiteId && activeBillIdRef.current) {
        const activeUpdatedBill = nextBills.find((b) => b.id === activeBillIdRef.current);
        if (activeUpdatedBill) {
          billingBridgeRef.current?.applyBillSnapshot(activeUpdatedBill, updatedSite);
        }
      }
    },
    [flushCurrentBillIfNeeded]
  );

  const deleteSite = useCallback(
    (siteId: string): { ok: boolean; reason?: string } => {
      const currentStore = storeRef.current;
      if (currentStore.sites.length <= 1) {
        return {
          ok: false,
          reason: 'Cannot delete the last remaining site. At least one active site is required.',
        };
      }
      const nextSites = currentStore.sites.filter((s) => s.id !== siteId);
      let nextBills = currentStore.siteBills.filter((b) => b.siteId !== siteId);
      const nextActiveSiteId =
        currentStore.activeSiteId === siteId ? nextSites[0].id : currentStore.activeSiteId;

      let billToLoad: SavedRaBill | null = null;
      const nextSite = nextSites[0];
      if (currentStore.activeSiteId === siteId && nextSite) {
        const nextSiteBills = nextBills.filter((b) => b.siteId === nextSite.id);
        billToLoad =
          nextSiteBills.length > 0 ? nextSiteBills[nextSiteBills.length - 1] : null;
        if (!billToLoad) {
          billToLoad = buildNextRaBillFromPrevious({
            site: nextSite,
            existingBillsForSite: [],
            previousBill: null,
            billType: 'RA',
          });
          nextBills = [...nextBills, billToLoad];
        }
      }

      const nextStore: MultiSiteStore = {
        ...currentStore,
        activeSiteId: nextActiveSiteId,
        sites: nextSites,
        siteBills: nextBills,
      };
      storeRef.current = nextStore;
      setStore(nextStore);
      saveMultiSiteStore(nextStore);

      if (currentStore.activeSiteId === siteId && billToLoad && nextSite) {
        setActiveBillId(billToLoad.id);
        activeBillIdRef.current = billToLoad.id;
        billingBridgeRef.current?.applyBillSnapshot(billToLoad, nextSite);
      }

      return { ok: true };
    },
    []
  );

  const saveBillForSite = useCallback(
    (params: {
      siteId: string;
      billId?: string | null;
      snapshot: RaBillSnapshot;
      billNumber?: string;
      billType?: RaBillType;
      status?: RaBillStatus;
      receivedAmount?: number;
    }): SavedRaBill => {
      const currentStore = storeRef.current;
      const existing = params.billId
        ? currentStore.siteBills.find((b) => b.id === params.billId)
        : undefined;
      const nowIso = new Date().toISOString();
      const cachedTotals = computeCachedTotalsFromSnapshot(params.snapshot);

      const saved: SavedRaBill = existing
        ? {
            ...existing,
            billNumber: (
              params.billNumber ||
              params.snapshot.projectSettings.raBillNo ||
              existing.billNumber
            ).trim(),
            billType: params.billType || existing.billType,
            billDate: params.snapshot.projectSettings.invoiceDate || existing.billDate,
            invoiceNo: params.snapshot.projectSettings.invoiceNo || existing.invoiceNo,
            status: params.status || existing.status,
            receivedAmount:
              params.receivedAmount !== undefined
                ? params.receivedAmount
                : existing.receivedAmount,
            snapshot: params.snapshot,
            cachedTotals,
            updatedAt: nowIso,
          }
        : {
            id: `bill-${params.siteId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            siteId: params.siteId,
            billNumber: (
              params.billNumber ||
              params.snapshot.projectSettings.raBillNo ||
              'RA-01'
            ).trim(),
            billType: params.billType || 'RA',
            billDate: params.snapshot.projectSettings.invoiceDate || getTodayIsoDate(),
            invoiceNo: params.snapshot.projectSettings.invoiceNo || 'INV/01',
            status: params.status || 'DRAFT',
            receivedAmount: params.receivedAmount ?? 0,
            snapshot: params.snapshot,
            cachedTotals,
            updatedAt: nowIso,
          };

      const nextBills = existing
        ? currentStore.siteBills.map((b) => (b.id === existing.id ? saved : b))
        : [...currentStore.siteBills, saved];

      const nextStore: MultiSiteStore = {
        ...currentStore,
        siteBills: nextBills,
      };
      storeRef.current = nextStore;
      setStore(nextStore);
      if (!existing && params.siteId === currentStore.activeSiteId) {
        setActiveBillId(saved.id);
        activeBillIdRef.current = saved.id;
      }
      return saved;
    },
    []
  );

  const createNextRaBillForSite = useCallback(
    (
      siteId: string,
      billType: RaBillType = 'RA',
      fromSnapshot?: RaBillSnapshot | null
    ): SavedRaBill | null => {
      let workingStore = flushCurrentBillIfNeeded(storeRef.current);
      const targetSite = workingStore.sites.find((s) => s.id === siteId);
      if (!targetSite) return null;

      // If caller passed a live workspace snapshot, make sure the active bill reflects it first
      if (fromSnapshot && activeBillIdRef.current) {
        const curBill = workingStore.siteBills.find((b) => b.id === activeBillIdRef.current);
        if (curBill && curBill.siteId === siteId) {
          const refreshed: SavedRaBill = {
            ...curBill,
            snapshot: fromSnapshot,
            cachedTotals: computeCachedTotalsFromSnapshot(fromSnapshot),
            updatedAt: new Date().toISOString(),
          };
          workingStore = {
            ...workingStore,
            siteBills: workingStore.siteBills.map((b) => (b.id === curBill.id ? refreshed : b)),
          };
        }
      }

      const existingForSite = workingStore.siteBills.filter((b) => b.siteId === siteId);
      const previousBill =
        existingForSite.length > 0 ? existingForSite[existingForSite.length - 1] : null;

      const nextBill = buildNextRaBillFromPrevious({
        site: targetSite,
        existingBillsForSite: existingForSite,
        previousBill,
        billType,
      });

      const nextStore: MultiSiteStore = {
        ...workingStore,
        activeSiteId: siteId,
        siteBills: [...workingStore.siteBills, nextBill],
      };

      storeRef.current = nextStore;
      setStore(nextStore);
      setActiveBillId(nextBill.id);
      activeBillIdRef.current = nextBill.id;
      saveMultiSiteStore(nextStore);

      billingBridgeRef.current?.applyBillSnapshot(nextBill, targetSite);
      return nextBill;
    },
    [flushCurrentBillIfNeeded]
  );

  const loadBillIntoBilling = useCallback(
    (billId: string): SavedRaBill | null => {
      const flushedStore = flushCurrentBillIfNeeded(storeRef.current);
      const targetBill = flushedStore.siteBills.find((b) => b.id === billId);
      if (!targetBill) return null;
      const targetSite = flushedStore.sites.find((s) => s.id === targetBill.siteId);
      if (!targetSite) return null;

      const nextStore: MultiSiteStore = {
        ...flushedStore,
        activeSiteId: targetSite.id,
      };
      storeRef.current = nextStore;
      setStore(nextStore);
      setActiveBillId(targetBill.id);
      activeBillIdRef.current = targetBill.id;
      saveMultiSiteStore(nextStore);

      billingBridgeRef.current?.applyBillSnapshot(targetBill, targetSite);
      return targetBill;
    },
    [flushCurrentBillIfNeeded]
  );

  const deleteBill = useCallback((billId: string): { ok: boolean; reason?: string } => {
    const currentStore = storeRef.current;
    const target = currentStore.siteBills.find((b) => b.id === billId);
    if (!target) return { ok: false, reason: 'Bill not found.' };
    const siteBillsCount = currentStore.siteBills.filter(
      (b) => b.siteId === target.siteId
    ).length;
    if (siteBillsCount <= 1) {
      return {
        ok: false,
        reason: 'Each site must keep at least one RA Bill.',
      };
    }

    const nextBills = currentStore.siteBills.filter((b) => b.id !== billId);
    const nextStore: MultiSiteStore = { ...currentStore, siteBills: nextBills };
    storeRef.current = nextStore;
    setStore(nextStore);
    saveMultiSiteStore(nextStore);

    if (activeBillIdRef.current === billId) {
      const remainingForSite = nextBills.filter((b) => b.siteId === target.siteId);
      const fallback = remainingForSite[remainingForSite.length - 1];
      const site = nextStore.sites.find((s) => s.id === target.siteId);
      if (fallback && site) {
        setActiveBillId(fallback.id);
        activeBillIdRef.current = fallback.id;
        billingBridgeRef.current?.applyBillSnapshot(fallback, site);
      }
    }
    return { ok: true };
  }, []);

  const updateBillMeta = useCallback(
    (
      billId: string,
      patch: Partial<
        Pick<SavedRaBill, 'status' | 'receivedAmount' | 'billNumber' | 'billDate' | 'invoiceNo'>
      >
    ) => {
      setStore((prev) => {
        const nextBills = prev.siteBills.map((b) =>
          b.id === billId
            ? {
                ...b,
                ...patch,
                updatedAt: new Date().toISOString(),
              }
            : b
        );
        const nextStore = { ...prev, siteBills: nextBills };
        storeRef.current = nextStore;
        return nextStore;
      });
    },
    []
  );

  const replaceMultiSiteStore = useCallback((incoming: MultiSiteStore) => {
    if (!incoming.sites || incoming.sites.length === 0) return;
    const validActive =
      incoming.sites.find((s) => s.id === incoming.activeSiteId) || incoming.sites[0];
    let nextBills = [...incoming.siteBills];
    const billsForActive = nextBills.filter((b) => b.siteId === validActive.id);
    let billToLoad =
      billsForActive.length > 0 ? billsForActive[billsForActive.length - 1] : null;
    if (!billToLoad) {
      billToLoad = buildNextRaBillFromPrevious({
        site: validActive,
        existingBillsForSite: [],
        previousBill: null,
        billType: 'RA',
      });
      nextBills = [...nextBills, billToLoad];
    }

    const sanitizedStore: MultiSiteStore = {
      version: incoming.version || 1,
      sites: incoming.sites,
      activeSiteId: validActive.id,
      siteBills: nextBills,
    };
    storeRef.current = sanitizedStore;
    setStore(sanitizedStore);
    saveMultiSiteStore(sanitizedStore);
    setActiveBillId(billToLoad.id);
    activeBillIdRef.current = billToLoad.id;
    billingBridgeRef.current?.applyBillSnapshot(billToLoad, validActive);
  }, []);

  const value = useMemo<SiteContextValue>(
    () => ({
      sites: store.sites,
      activeSiteId: activeSite.id,
      activeSite,
      setActiveSiteId,
      addSite,
      updateSite,
      deleteSite,
      siteBills: store.siteBills,
      activeSiteBills,
      activeBillId: activeBill?.id ?? null,
      activeBill,
      saveBillForSite,
      createNextRaBillForSite,
      loadBillIntoBilling,
      deleteBill,
      updateBillMeta,
      registerBillingBridge,
      replaceMultiSiteStore,
      viewAllSitesOverview,
      setViewAllSitesOverview,
    }),
    [
      store.sites,
      store.siteBills,
      activeSite,
      setActiveSiteId,
      addSite,
      updateSite,
      deleteSite,
      activeSiteBills,
      activeBill,
      saveBillForSite,
      createNextRaBillForSite,
      loadBillIntoBilling,
      deleteBill,
      updateBillMeta,
      registerBillingBridge,
      replaceMultiSiteStore,
      viewAllSitesOverview,
    ]
  );

  return <SiteContext.Provider value={value}>{children}</SiteContext.Provider>;
};

export function useSiteContext(): SiteContextValue {
  const ctx = useContext(SiteContext);
  if (!ctx) {
    throw new Error('useSiteContext must be used inside <SiteProvider>');
  }
  return ctx;
}
