export type VaultCategory = 'PHOTO' | 'ITR' | 'DRAWING';

export const PHOTO_STAGE_TAGS = [
  'Excavation',
  'Footing',
  'Plinth',
  'Column',
  'Shuttering',
  'Reinforcement',
  'Slab',
  'Brickwork',
  'Plaster',
  'Finishing',
  'Safety',
  'Other',
] as const;

export type PhotoStageTag = (typeof PHOTO_STAGE_TAGS)[number];

export type ItrStatus = 'SUBMITTED' | 'APPROVED' | 'HOLD' | 'REJECTED';

export const DRAWING_DISCIPLINES = [
  'Structural',
  'Architectural',
  'Shuttering',
  'BBS / Steel',
  'MEP / Electrical',
  'Plumbing',
  'Site Plan',
] as const;

export type DrawingDiscipline = (typeof DRAWING_DISCIPLINES)[number];

export type DrawingApprovalStatus = 'GFC' | 'FOR_REVIEW' | 'SUPERSEDED';

export type DrawingFileKind = 'PDF' | 'IMAGE' | 'CAD';

export interface BaseVaultItemMeta {
  id: string;
  siteId: string;
  category: VaultCategory;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  updatedAt: string;
}

export interface SitePhotoMeta extends BaseVaultItemMeta {
  category: 'PHOTO';
  /** YYYY-MM-DD */
  date: string;
  stageTag: PhotoStageTag;
  locationZone: string;
  caption: string;
  /** Lightweight compressed JPEG thumbnail for instant grid rendering */
  thumbnailDataUrl?: string;
}

export interface SiteItrMeta extends BaseVaultItemMeta {
  category: 'ITR';
  itrNumber: string;
  /** YYYY-MM-DD */
  date: string;
  elementActivity: string;
  locationGrid: string;
  status: ItrStatus;
  remarks: string;
}

export interface SiteDrawingMeta extends BaseVaultItemMeta {
  category: 'DRAWING';
  drawingNo: string;
  title: string;
  revision: string;
  discipline: DrawingDiscipline;
  approvalStatus: DrawingApprovalStatus;
  /** YYYY-MM-DD */
  issueDate: string;
  notes: string;
  fileKind: DrawingFileKind;
  /** Lightweight thumbnail for IMAGE drawings */
  thumbnailDataUrl?: string;
}

export type VaultItemMeta = SitePhotoMeta | SiteItrMeta | SiteDrawingMeta;

export interface VaultBinaryRecord {
  id: string;
  siteId: string;
  category: VaultCategory;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  /** Stored as ArrayBuffer for universal offline support across Chrome/Edge & iPad Safari */
  data: ArrayBuffer;
  savedAt: string;
}

export interface SiteVaultSummary {
  totalBytes: number;
  totalFiles: number;
  photoCount: number;
  itrCount: number;
  drawingCount: number;
}
