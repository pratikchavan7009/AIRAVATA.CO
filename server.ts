import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import type { BOQItem, ProjectSettings } from './src/types/billing.ts';
import {
  BBS_DIAMETERS,
  type BbsDiameter,
  type BbsDocument,
  type BbsMemberGroup,
  type BbsShapeDef,
} from './src/types/bbs.ts';
import { buildLinkedBillingWorkbookBuffer } from './src/server/excelExporter.ts';
import { buildStandaloneBbsWorkbookBuffer } from './src/utils/bbsExcelBuilder.ts';
import {
  buildProLinkedBillingWorkbookBuffer,
  buildProStandaloneBbsWorkbookBuffer,
} from './src/utils/excelProExporter.ts';
import type { PaymentMode, WorkerProfile, WorkforceData } from './src/types/workers.ts';
import {
  buildMasterPayrollWorkbookBuffer,
  buildSalarySlipWorkbookBuffer,
  buildWorkerMonthlyWorkbookBuffer,
} from './src/utils/workerExcelExporter.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const parseResponseSchema = {
  type: Type.OBJECT,
  properties: {
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          srNo: {
            type: Type.STRING,
            description: 'BOQ serial number, e.g., "1", "2", "1.1"',
          },
          description: {
            type: Type.STRING,
            description: 'Civil BOQ item description',
          },
          sacCode: {
            type: Type.STRING,
            description: 'SAC/HSN code, default 995411 if not specified',
          },
          unit: {
            type: Type.STRING,
            description: 'Unit of measurement, e.g., CUM, SQM, MT, NOS, RMT',
          },
          woQty: {
            type: Type.NUMBER,
            description: 'Work Order quantity',
          },
          rate: {
            type: Type.NUMBER,
            description: 'Unit rate in INR',
          },
          previousQty: {
            type: Type.NUMBER,
            description:
              'Previously certified/billed quantity (0 if first bill or not mentioned)',
          },
          extraPercent: {
            type: Type.NUMBER,
            description:
              'Optional extra/wastage percentage if mentioned (e.g., 2 or 5)',
          },
          measurements: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                location: {
                  type: Type.STRING,
                  description:
                    'Site location, grid, or footing ID (e.g., Footing F1, Grid A-1)',
                },
                block: {
                  type: Type.STRING,
                  description: 'Tower or Block name (e.g., ALIBAUG T2, Tower 2)',
                },
                nosOrArea: {
                  type: Type.NUMBER,
                  description:
                    'Number of members (Nos) or Area when dimensions are multiplied',
                },
                heightOrBreadth: {
                  type: Type.NUMBER,
                  description: 'Breadth, Width, Thickness, or Height dimension',
                },
                length: {
                  type: Type.NUMBER,
                  description: 'Length dimension',
                },
                directQty: {
                  type: Type.NUMBER,
                  description:
                    'Use ONLY if quantity is given directly without dimensional breakdown (e.g., steel tonnage in MT)',
                },
              },
              required: ['location', 'block'],
            },
          },
        },
        required: [
          'srNo',
          'description',
          'sacCode',
          'unit',
          'woQty',
          'rate',
          'previousQty',
          'measurements',
        ],
      },
    },
  },
  required: ['items'],
};

const parseBbsResponseSchema = {
  type: Type.OBJECT,
  properties: {
    memberGroups: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: {
            type: Type.STRING,
            description: 'Structural element name, e.g., "Footing F1", "Plinth Beam PB1", "Column C1"',
          },
          elementType: {
            type: Type.STRING,
            description: 'One of: footing, beam, column, slab, custom',
          },
          memberCount: {
            type: Type.NUMBER,
            description: 'Number of identical members (Nos)',
          },
          rows: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                barMark: { type: Type.STRING },
                description: { type: Type.STRING },
                shapeNo: {
                  type: Type.NUMBER,
                  description: 'Shape number from available Shape Master (1=Stirrup, 2=L-Bar, 3=Straight, 4=U-Bar, 5=Cranked, 6=Ring, 7=Chair)',
                },
                dia: {
                  type: Type.NUMBER,
                  description: 'Bar diameter in mm: one of 8, 10, 12, 16, 20, 25, 32',
                },
                memberCount: { type: Type.NUMBER },
                countMode: {
                  type: Type.STRING,
                  description: '"manual" or "spacing"',
                },
                manualBars: { type: Type.NUMBER },
                spanMm: { type: Type.NUMBER },
                spacingMm: { type: Type.NUMBER },
                A: { type: Type.NUMBER },
                B: { type: Type.NUMBER },
                C: { type: Type.NUMBER },
                D: { type: Type.NUMBER },
                E: { type: Type.NUMBER },
                F: { type: Type.NUMBER },
                H: { type: Type.NUMBER },
                N: { type: Type.NUMBER },
              },
              required: ['barMark', 'description', 'shapeNo', 'dia', 'countMode'],
            },
          },
        },
        required: ['title', 'elementType', 'memberCount', 'rows'],
      },
    },
  },
  required: ['memberGroups'],
};

const parseExpensesResponseSchema = {
  type: Type.OBJECT,
  properties: {
    expenses: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          date: {
            type: Type.STRING,
            description: 'Expense date in YYYY-MM-DD format; use defaultDate if not stated',
          },
          category: {
            type: Type.STRING,
            description:
              'One of: Materials, Machinery & Shuttering, Transport & Hamali, Fuel & Diesel, Food & Tea, Tools & Hardware, Site Overheads, Safety & Misc',
          },
          title: {
            type: Type.STRING,
            description: 'Short clear item description, e.g., "Binding Wire 25kg + Nails"',
          },
          vendorName: {
            type: Type.STRING,
            description: 'Shop, supplier, or payee name, e.g., "Shinde Hardware"',
          },
          billNo: {
            type: Type.STRING,
            description: 'Invoice or challan number if visible',
          },
          qty: {
            type: Type.NUMBER,
            description: 'Quantity if mentioned (omit if not applicable)',
          },
          unit: {
            type: Type.STRING,
            description: 'Unit like Bags, Kg, Hrs, Days, Trips, Ltr, Nos, LS',
          },
          unitRate: {
            type: Type.NUMBER,
            description: 'Rate per unit in INR if mentioned',
          },
          amount: {
            type: Type.NUMBER,
            description: 'Total bill/expense amount in INR',
          },
          hasGst: {
            type: Type.BOOLEAN,
            description: 'True if GST/CGST/SGST/IGST tax invoice is indicated',
          },
          gstPercent: {
            type: Type.NUMBER,
            description: 'GST percentage (5, 12, 18, or 28) when hasGst is true',
          },
          paymentStatus: {
            type: Type.STRING,
            description: '"PAID" or "PENDING" (use PENDING for credit/udhaar/unpaid bills)',
          },
          paidAmount: {
            type: Type.NUMBER,
            description: 'Amount already paid (equals amount when PAID, 0 or partial when PENDING)',
          },
          paymentMode: {
            type: Type.STRING,
            description: 'One of: Cash, UPI, Bank, Credit',
          },
          paidBy: {
            type: Type.STRING,
            description: 'Person who paid or logged it, default "Self"',
          },
          note: {
            type: Type.STRING,
            description: 'Optional brief note or context',
          },
        },
        required: ['category', 'title', 'vendorName', 'amount', 'paymentStatus', 'paymentMode'],
      },
    },
  },
  required: ['expenses'],
};

function snapDiameter(val: unknown): BbsDiameter {
  const n = Number(val) || 12;
  let best: BbsDiameter = 12;
  let minDiff = Infinity;
  for (const d of BBS_DIAMETERS) {
    const diff = Math.abs(d - n);
    if (diff < minDiff) {
      minDiff = diff;
      best = d;
    }
  }
  return best;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'Gemini API key is not configured. Please add GEMINI_API_KEY in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '15mb' }));

  app.post('/api/parse-measurements', async (req, res) => {
    try {
      const {
        rawText = '',
        defaultSacCode = '995411',
        defaultProjectName = 'ALIBAUG T2',
        imageBase64,
        imageMimeType,
      } = req.body as {
        rawText?: string;
        defaultSacCode?: string;
        defaultProjectName?: string;
        imageBase64?: string;
        imageMimeType?: string;
      };

      if (!String(rawText).trim() && !imageBase64) {
        return res.status(400).json({
          error:
            'Please paste rough site measurements or upload a site measurement sheet photo.',
        });
      }

      const ai = getGeminiClient();

      const systemInstruction = `You are a Senior Civil Quantity Surveyor and Billing Engineer in India.
Extract structured BOQ items and site measurement entries from the user's rough text and/or handwritten site measurement image.

Extraction rules:
1. If SAC/HSN code is not explicitly given, use "${defaultSacCode}".
2. If Tower/Block is missing on a measurement row, default to "${defaultProjectName}".
3. If Previous Qty is not mentioned, set previousQty to 0.
4. For dimensional rows:
   - If 3 numeric factors exist (e.g. Nos x Breadth x Length, or Area x Depth x Nos), populate nosOrArea, heightOrBreadth, length and OMIT directQty.
   - If 2 numeric factors exist (e.g. Area x Depth, or Nos x Length), populate nosOrArea and heightOrBreadth, and OMIT length and directQty.
   - If 4 factors exist (e.g. Nos x L x B x H), combine Nos*L or L*B into nosOrArea and put the remaining two dimensions in heightOrBreadth and length, mentioning the breakdown in location, and OMIT directQty.
   - Populate directQty ONLY when a direct quantity (such as steel tonnage in MT from BBS or lump sum) is stated without dimensional factors.
5. Keep units uppercase (CUM, SQM, MT, RMT, NOS, LS).
6. If an item mentions extra/wastage percentage (e.g. "Extra 2%"), set extraPercent to that number.`;

      const parts: Array<
        | { text: string }
        | { inlineData: { mimeType: string; data: string } }
      > = [
        {
          text: `Parse the following civil construction measurement notes into structured BOQ items and measurement rows:\n\n${
            String(rawText).trim() ||
            '(Extract directly from the attached measurement sheet photo.)'
          }`,
        },
      ];

      if (imageBase64 && typeof imageBase64 === 'string') {
        const cleanBase64 = imageBase64.includes(',')
          ? imageBase64.split(',')[1]
          : imageBase64;
        parts.push({
          inlineData: {
            mimeType:
              typeof imageMimeType === 'string' &&
              imageMimeType.startsWith('image/')
                ? imageMimeType
                : 'image/jpeg',
            data: cleanBase64,
          },
        });
      }

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: parseResponseSchema,
        },
      });

      const jsonText = (response.text ?? '').trim();
      if (!jsonText) {
        return res
          .status(502)
          .json({ error: 'Gemini returned an empty response. Please try again.' });
      }

      const parsed = JSON.parse(jsonText) as { items?: Array<Partial<BOQItem>> };
      const rawItems = Array.isArray(parsed.items) ? parsed.items : [];

      const now = Date.now();
      const normalized: BOQItem[] = rawItems.map((item, idx) => {
        const itemId = `item-${now}-${idx}`;
        const measurements = (Array.isArray(item.measurements)
          ? item.measurements
          : []
        ).map((m, mIdx) => {
          const hasF =
            typeof m.nosOrArea === 'number' && Number.isFinite(m.nosOrArea);
          const hasG =
            typeof m.heightOrBreadth === 'number' &&
            Number.isFinite(m.heightOrBreadth);
          const hasH = typeof m.length === 'number' && Number.isFinite(m.length);
          const hasDirect =
            typeof m.directQty === 'number' && Number.isFinite(m.directQty);

          return {
            id: `${itemId}-m-${mIdx}`,
            location: String(m.location || '-'),
            block: String(m.block || defaultProjectName),
            nosOrArea: hasF ? m.nosOrArea! : null,
            heightOrBreadth: hasG ? m.heightOrBreadth! : null,
            length: hasH ? m.length! : null,
            directQty: !(hasF && hasG) && hasDirect ? m.directQty! : null,
          };
        });

        return {
          id: itemId,
          srNo: String(item.srNo || idx + 1),
          description: String(item.description || 'Civil Work Item'),
          sacCode: String(item.sacCode || defaultSacCode),
          unit: String(item.unit || 'CUM').toUpperCase(),
          woQty: Number(item.woQty) || 0,
          rate: Number(item.rate) || 0,
          previousQty: Number(item.previousQty) || 0,
          extraPercent:
            typeof item.extraPercent === 'number' &&
            Number.isFinite(item.extraPercent) &&
            item.extraPercent > 0
              ? item.extraPercent
              : undefined,
          remarks: '',
          measurements:
            measurements.length > 0
              ? measurements
              : [
                  {
                    id: `${itemId}-m-0`,
                    location: '-',
                    block: defaultProjectName,
                    nosOrArea: null,
                    heightOrBreadth: null,
                    length: null,
                    directQty: 0,
                  },
                ],
        };
      });

      return res.json({ items: normalized });
    } catch (err) {
      console.error('Gemini parse error:', err);
      const message =
        err instanceof Error
          ? err.message
          : 'Failed to parse site measurements with Gemini.';
      const status =
        message.includes('API_KEY_INVALID') ||
        message.includes('PERMISSION_DENIED')
          ? 403
          : message.includes('RESOURCE_EXHAUSTED')
            ? 429
            : 500;
      return res.status(status).json({ error: message });
    }
  });

  app.post('/api/parse-bbs', async (req, res) => {
    try {
      const { rawText = '', shapes = [], imageBase64, imageMimeType } = req.body as {
        rawText?: string;
        shapes?: BbsShapeDef[];
        imageBase64?: string;
        imageMimeType?: string;
      };

      if (!String(rawText).trim() && !imageBase64) {
        return res.status(400).json({
          error:
            'Please enter rough BBS notes or upload a photo of a handwritten BBS sketch.',
        });
      }

      const ai = getGeminiClient();

      const shapeSummary =
        Array.isArray(shapes) && shapes.length > 0
          ? shapes
              .map(
                (s) =>
                  `Shape ${s.shapeNo}: ${s.name} (vars: ${s.activeVars.join(',')}, formula: ${s.baseFormula})`
              )
              .join('\n')
          : '1: Rectangular Stirrup (A,B,H)\n2: L-Bar (A,B)\n3: Straight Bar (A)\n4: U-Bar (A,B,C)\n5: Cranked Bar (A,H,N)\n6: Circular Ring (D,H)\n7: Chair Bar (A,B,C)';

      const systemInstruction = `You are a Senior Structural Reinforcement & BBS Billing Engineer in India.
Extract structured Bar Bending Schedule (BBS) element groups and bar rows from rough notes and/or a handwritten site BBS sketch photo.

Available Shape Master codes:
${shapeSummary}

Rules:
1. Convert ALL bar dimensions (A, B, C, D, E, F, H) and Effective Span & Spacing to MILLIMETERS (mm).
2. Bar diameter (dia) must be one of: 8, 10, 12, 16, 20, 25, 32.
3. Use countMode="spacing" when spacing c/c (e.g., "@ 150 c/c") and span are given; otherwise use countMode="manual" with manualBars.
4. For Rectangular Stirrups (Shape 1) or Circular Rings (Shape 6), omit H if standard 10d hook applies.
5. Group bars logically by structural element (Footing, Plinth Beam, Column, Slab, etc.).`;

      const parts: Array<
        | { text: string }
        | { inlineData: { mimeType: string; data: string } }
      > = [
        {
          text: `Parse the following site reinforcement notes into structured BBS memberGroups and rows:\n\n${
            String(rawText).trim() || '(Extract directly from the attached BBS sketch photo.)'
          }`,
        },
      ];

      if (imageBase64 && typeof imageBase64 === 'string') {
        const cleanBase64 = imageBase64.includes(',')
          ? imageBase64.split(',')[1]
          : imageBase64;
        parts.push({
          inlineData: {
            mimeType:
              typeof imageMimeType === 'string' &&
              imageMimeType.startsWith('image/')
                ? imageMimeType
                : 'image/jpeg',
            data: cleanBase64,
          },
        });
      }

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: parseBbsResponseSchema,
        },
      });

      const jsonText = (response.text ?? '').trim();
      if (!jsonText) {
        return res
          .status(502)
          .json({ error: 'Gemini returned an empty BBS response.' });
      }

      const parsed = JSON.parse(jsonText) as {
        memberGroups?: Array<{
          title?: string;
          elementType?: string;
          memberCount?: number;
          rows?: Array<Record<string, unknown>>;
        }>;
      };

      const now = Date.now();
      const validTypes = new Set(['footing', 'beam', 'column', 'slab', 'custom']);
      const groups: BbsMemberGroup[] = (parsed.memberGroups || []).map(
        (g, gIdx) => {
          const gCount = Math.max(1, Number(g.memberCount) || 1);
          const eType = validTypes.has(String(g.elementType || '').toLowerCase())
            ? (String(g.elementType).toLowerCase() as BbsMemberGroup['elementType'])
            : 'custom';
          const groupId = `grp-ai-${now}-${gIdx}`;
          const rows = (Array.isArray(g.rows) ? g.rows : []).map((r, rIdx) => {
            const countMode =
              String(r.countMode || '').toLowerCase() === 'spacing'
                ? 'spacing'
                : 'manual';
            const dims: Record<string, number | null> = {};
            for (const k of ['A', 'B', 'C', 'D', 'E', 'F', 'H', 'N']) {
              const v = r[k];
              if (typeof v === 'number' && Number.isFinite(v)) {
                dims[k] = v;
              }
            }
            return {
              id: `${groupId}-r-${rIdx}`,
              barMark: String(r.barMark || `B${rIdx + 1}`),
              description: String(r.description || 'Reinforcement Bar'),
              shapeNo: Math.max(1, Number(r.shapeNo) || 3),
              dia: snapDiameter(r.dia),
              memberCount: Math.max(1, Number(r.memberCount) || gCount),
              countMode: countMode as 'manual' | 'spacing',
              manualBars: Math.max(0, Number(r.manualBars) || 2),
              spanMm: Math.max(0, Number(r.spanMm) || 0),
              spacingMm: Math.max(1, Number(r.spacingMm) || 150),
              dims,
              includeLap: false,
            };
          });

          return {
            id: groupId,
            title: String(g.title || `Element Group ${gIdx + 1}`),
            elementType: eType,
            memberCount: gCount,
            rows,
          };
        }
      );

      return res.json({ memberGroups: groups });
    } catch (err) {
      console.error('Gemini BBS parse error:', err);
      const message =
        err instanceof Error ? err.message : 'Failed to parse BBS with Gemini AI.';
      const status =
        message.includes('API_KEY_INVALID') ||
        message.includes('PERMISSION_DENIED')
          ? 403
          : message.includes('RESOURCE_EXHAUSTED')
            ? 429
            : 500;
      return res.status(status).json({ error: message });
    }
  });

  app.post('/api/parse-expenses', async (req, res) => {
    try {
      const {
        rawText = '',
        defaultSiteName = 'ALIBAUG T2',
        defaultDate = new Date().toISOString().slice(0, 10),
        imageBase64,
        imageMimeType,
      } = req.body as {
        rawText?: string;
        defaultSiteName?: string;
        defaultDate?: string;
        imageBase64?: string;
        imageMimeType?: string;
      };

      if (!String(rawText).trim() && !imageBase64) {
        return res.status(400).json({
          error:
            'Please paste WhatsApp/site expense notes or upload a receipt photo first.',
        });
      }

      if (!process.env.GEMINI_API_KEY) {
        return res.status(503).json({
          error:
            'Gemini AI key is not configured in Settings > Secrets. You can still add site expenses manually offline anytime.',
        });
      }

      const ai = getGeminiClient();

      const systemInstruction = `You are an expert Indian Civil Construction Site Accountant.
Extract one or more structured site expense records from the user's rough WhatsApp/site notes and/or a photo of a handwritten/printed shop receipt or GST tax invoice.

Rules:
1. Default date to "${defaultDate}" (YYYY-MM-DD) when the receipt or note says "today" or omits a date.
2. Categorize strictly into one of:
   "Materials", "Machinery & Shuttering", "Transport & Hamali", "Fuel & Diesel", "Food & Tea", "Tools & Hardware", "Site Overheads", "Safety & Misc".
3. If the text mentions "pending", "udhaar", "credit", "baki", or "unpaid", set paymentStatus to "PENDING", paymentMode to "Credit", and paidAmount to 0 (or the partial advance paid if stated).
4. If the text mentions "cash", "upi", "gpay", "phonepe", "paytm", "neft", "bank", or "cheque", set paymentStatus to "PAID", paidAmount equal to amount, and map paymentMode to "Cash", "UPI", or "Bank".
5. If GST / CGST / SGST / Tax Invoice is visible, set hasGst to true and gstPercent to the total GST % (e.g. 9% CGST + 9% SGST = 18).
6. Extract every individual expense item from multi-item WhatsApp messages (e.g. "Today chai 240 cash, tempo 3500 UPI, Shinde Hardware binding wire 1800 pending" -> 3 distinct expense entries).`;

      const parts: Array<
        | { text: string }
        | { inlineData: { mimeType: string; data: string } }
      > = [
        {
          text: `Site: ${defaultSiteName}\nDefault Date: ${defaultDate}\nNotes:\n${
            String(rawText).trim() ||
            '(Extract expense details directly from the attached bill/receipt photo.)'
          }`,
        },
      ];

      if (imageBase64 && typeof imageBase64 === 'string') {
        const cleanBase64 = imageBase64.includes(',')
          ? imageBase64.split(',')[1]
          : imageBase64;
        parts.push({
          inlineData: {
            mimeType:
              typeof imageMimeType === 'string' &&
              imageMimeType.startsWith('image/')
                ? imageMimeType
                : 'image/jpeg',
            data: cleanBase64,
          },
        });
      }

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: { parts },
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: parseExpensesResponseSchema,
        },
      });

      const jsonText = (response.text ?? '').trim();
      if (!jsonText) {
        return res
          .status(502)
          .json({ error: 'Gemini returned an empty response. Please try again.' });
      }

      const parsed = JSON.parse(jsonText) as {
        expenses?: Array<Record<string, unknown>>;
      };
      const rawList = Array.isArray(parsed.expenses) ? parsed.expenses : [];
      const now = Date.now();

      const drafts = rawList.map((row, idx) => {
        const amount = Math.max(0, Number(row.amount) || 0);
        const isPending =
          String(row.paymentStatus || '').toUpperCase() === 'PENDING' ||
          String(row.paymentMode || '').toLowerCase() === 'credit';
        const paidAmount = isPending
          ? Math.min(amount, Math.max(0, Number(row.paidAmount) || 0))
          : amount;
        const rawMode = String(row.paymentMode || (isPending ? 'Credit' : 'Cash'));
        const paymentMode =
          rawMode === 'UPI' || rawMode === 'Bank' || rawMode === 'Credit'
            ? rawMode
            : 'Cash';
        const dateStr =
          typeof row.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.date)
            ? row.date
            : defaultDate;

        return {
          id: `ai-exp-${now}-${idx}`,
          date: dateStr,
          siteName: defaultSiteName,
          category: String(row.category || 'Materials'),
          title: String(row.title || 'Site Expense'),
          vendorName: String(row.vendorName || 'Local Vendor'),
          billNo: row.billNo ? String(row.billNo) : '',
          qty:
            typeof row.qty === 'number' && Number.isFinite(row.qty) && row.qty > 0
              ? row.qty
              : null,
          unit: row.unit ? String(row.unit) : '',
          unitRate:
            typeof row.unitRate === 'number' &&
            Number.isFinite(row.unitRate) &&
            row.unitRate > 0
              ? row.unitRate
              : null,
          amount,
          hasGst: Boolean(row.hasGst),
          gstPercent: Number(row.gstPercent) || 18,
          paymentStatus: isPending ? 'PENDING' : 'PAID',
          paidAmount,
          paymentMode,
          paidBy: String(row.paidBy || 'Self'),
          note: row.note ? String(row.note) : '',
          selected: true,
        };
      });

      return res.json({ expenses: drafts });
    } catch (err) {
      console.error('Gemini expense parse error:', err);
      const message =
        err instanceof Error
          ? err.message
          : 'Failed to parse receipt/notes with Gemini AI.';
      const status =
        message.includes('API_KEY_INVALID') ||
        message.includes('PERMISSION_DENIED')
          ? 403
          : message.includes('RESOURCE_EXHAUSTED')
            ? 429
            : 500;
      return res.status(status).json({ error: message });
    }
  });

  app.post('/api/export-excel', async (req, res) => {
    try {
      const {
        items,
        settings,
        includeProforma,
        showZeroQtyItems,
        includeBbs,
        bbs,
        designMode,
      } = req.body as {
        items?: BOQItem[];
        settings?: ProjectSettings;
        includeProforma?: boolean;
        showZeroQtyItems?: boolean;
        includeBbs?: boolean;
        bbs?: BbsDocument;
        designMode?: 'classic' | 'pro';
      };

      if (!Array.isArray(items) || !settings) {
        return res
          .status(400)
          .json({ error: 'Valid items and project settings are required.' });
      }

      const isPro = designMode === 'pro';
      const buffer = isPro
        ? await buildProLinkedBillingWorkbookBuffer(items, settings, {
            includeProforma: Boolean(includeProforma),
            showZeroQtyItems: Boolean(showZeroQtyItems),
            includeBbs: Boolean(includeBbs),
            bbs,
          })
        : await buildLinkedBillingWorkbookBuffer(items, settings, {
            includeProforma: Boolean(includeProforma),
            showZeroQtyItems: Boolean(showZeroQtyItems),
            includeBbs: Boolean(includeBbs),
            bbs,
          });

      const safeBillNo = (settings.raBillNo || 'RA-01').replace(
        /[^a-zA-Z0-9_-]/g,
        '_'
      );
      const safeInvNo = (settings.invoiceNo || 'INV').replace(
        /[^a-zA-Z0-9_-]/g,
        '_'
      );
      const filename = isPro
        ? `${safeInvNo}_${safeBillNo}_Pro_RA_Bill.xlsx`
        : `${safeInvNo}_${safeBillNo}_Linked_RA_Bill.xlsx`;

      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${filename}"`
      );
      return res.send(Buffer.from(buffer));
    } catch (err) {
      console.error('ExcelJS export error:', err);
      return res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Failed to generate linked Excel workbook.',
      });
    }
  });

  app.post('/api/export-bbs-excel', async (req, res) => {
    try {
      const { settings, bbs, syncedFlatRate, designMode } = req.body as {
        settings?: ProjectSettings;
        bbs?: BbsDocument;
        syncedFlatRate?: number;
        designMode?: 'classic' | 'pro';
      };

      if (!settings || !bbs) {
        return res
          .status(400)
          .json({ error: 'Valid project settings and BBS data are required.' });
      }

      const isPro = designMode === 'pro';
      const buffer = isPro
        ? await buildProStandaloneBbsWorkbookBuffer(settings, bbs, syncedFlatRate)
        : await buildStandaloneBbsWorkbookBuffer(settings, bbs, syncedFlatRate);

      const safeBillNo = (settings.raBillNo || 'RA-01').replace(
        /[^a-zA-Z0-9_-]/g,
        '_'
      );
      const safeProject = (settings.projectName || 'Project').replace(
        /[^a-zA-Z0-9_-]/g,
        '_'
      );
      const filename = isPro
        ? `${safeProject}_${safeBillNo}_Pro_BBS.xlsx`
        : `${safeProject}_${safeBillNo}_BBS_Only.xlsx`;

      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${filename}"`
      );
      return res.send(Buffer.from(buffer));
    } catch (err) {
      console.error('BBS Excel export error:', err);
      return res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Failed to generate standalone BBS Excel workbook.',
      });
    }
  });

  app.post('/api/export-workers-master-excel', async (req, res) => {
    try {
      const { data, monthKey, settings, includeArchived } = req.body as {
        data?: WorkforceData;
        monthKey?: string;
        settings?: ProjectSettings;
        includeArchived?: boolean;
      };
      if (!data || !monthKey || !settings) {
        return res
          .status(400)
          .json({ error: 'Workforce data, monthKey, and settings are required.' });
      }
      const buffer = await buildMasterPayrollWorkbookBuffer(data, monthKey, settings, {
        includeArchived: Boolean(includeArchived),
      });
      const safeMonth = monthKey.replace(/[^0-9-]/g, '');
      const filename = `Airavata_Payroll_${safeMonth}.xlsx`;
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      return res.send(Buffer.from(buffer));
    } catch (err) {
      console.error('Master payroll Excel export error:', err);
      return res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Failed to generate master payroll Excel workbook.',
      });
    }
  });

  app.post('/api/export-worker-monthly-excel', async (req, res) => {
    try {
      const { worker, data, monthKey, settings } = req.body as {
        worker?: WorkerProfile;
        data?: WorkforceData;
        monthKey?: string;
        settings?: ProjectSettings;
      };
      if (!worker || !data || !monthKey || !settings) {
        return res
          .status(400)
          .json({ error: 'Worker profile, workforce data, monthKey, and settings are required.' });
      }
      const buffer = await buildWorkerMonthlyWorkbookBuffer(worker, data, monthKey, settings);
      const safeWorker = (worker.name || 'Worker').replace(/[^a-zA-Z0-9_-]/g, '_');
      const safeMonth = monthKey.replace(/[^0-9-]/g, '');
      const filename = `${safeWorker}_Payroll_${safeMonth}.xlsx`;
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      return res.send(Buffer.from(buffer));
    } catch (err) {
      console.error('Worker monthly Excel export error:', err);
      return res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Failed to generate worker monthly Excel workbook.',
      });
    }
  });

  app.post('/api/export-worker-slip-excel', async (req, res) => {
    try {
      const {
        worker,
        monthKey,
        selectedDates,
        attendanceMap,
        advanceDeducted,
        mode,
        note,
        isDraft,
        remainingBalanceAfterSlip,
        settings,
        allowAlreadyPaid,
      } = req.body as {
        worker?: WorkerProfile;
        monthKey?: string;
        selectedDates?: string[];
        attendanceMap?: WorkforceData['attendance'];
        advanceDeducted?: number;
        mode?: PaymentMode;
        note?: string;
        isDraft?: boolean;
        remainingBalanceAfterSlip?: number;
        settings?: ProjectSettings;
        allowAlreadyPaid?: boolean;
      };
      if (!worker || !monthKey || !Array.isArray(selectedDates) || !attendanceMap || !settings) {
        return res
          .status(400)
          .json({ error: 'Valid worker, dates, attendance, and settings are required.' });
      }
      const buffer = await buildSalarySlipWorkbookBuffer({
        worker,
        monthKey,
        selectedDates,
        attendanceMap,
        advanceDeducted: Number(advanceDeducted) || 0,
        mode: mode || 'Cash',
        note,
        isDraft: Boolean(isDraft),
        remainingBalanceAfterSlip: Number(remainingBalanceAfterSlip) || 0,
        settings,
        allowAlreadyPaid: Boolean(allowAlreadyPaid),
      });
      const safeWorker = (worker.name || 'Worker').replace(/[^a-zA-Z0-9_-]/g, '_');
      const safeMonth = monthKey.replace(/[^0-9-]/g, '');
      const suffix = isDraft ? 'Draft_Slip' : 'Salary_Slip';
      const filename = `${safeWorker}_${suffix}_${safeMonth}.xlsx`;
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      return res.send(Buffer.from(buffer));
    } catch (err) {
      console.error('Worker salary slip Excel export error:', err);
      return res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Failed to generate salary slip Excel workbook.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Airavata Billing Agent running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
