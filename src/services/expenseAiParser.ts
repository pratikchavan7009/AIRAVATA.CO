import type { ParsedExpenseDraft } from '../types/expenses.ts';

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Could not read the uploaded receipt image.'));
    reader.readAsDataURL(file);
  });
}

export async function parseSiteExpensesWithGemini(params: {
  rawText: string;
  defaultSiteName: string;
  defaultDate: string;
  imageFile?: File | null;
}): Promise<ParsedExpenseDraft[]> {
  let imageBase64: string | undefined;
  let imageMimeType: string | undefined;

  if (params.imageFile) {
    imageBase64 = await readFileAsBase64(params.imageFile);
    imageMimeType = params.imageFile.type || 'image/jpeg';
  }

  let response: Response;
  try {
    response = await fetch('/api/parse-expenses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rawText: params.rawText,
        defaultSiteName: params.defaultSiteName,
        defaultDate: params.defaultDate,
        imageBase64,
        imageMimeType,
      }),
    });
  } catch {
    throw new Error(
      'Unable to reach the AI parser right now (offline). You can continue adding expenses manually.'
    );
  }

  const payload = (await response.json().catch(() => ({}))) as {
    expenses?: ParsedExpenseDraft[];
    error?: string;
  };

  if (!response.ok) {
    throw new Error(
      payload.error ||
        'Could not scan expenses with Gemini AI. Please verify your API key in Settings > Secrets or add expenses manually.'
    );
  }

  return Array.isArray(payload.expenses) ? payload.expenses : [];
}
