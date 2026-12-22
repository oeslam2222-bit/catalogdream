const SHEET_ID_RE = /^[a-zA-Z0-9_-]{15,}$/;
const SHEET_GID_RE = /^\d+$/;

export interface ParsedSheetTarget {
  sheetId: string;
  sheetGid: string;
}

/**
 * Safely parses a Google Sheet link or bare Sheet ID.
 * - Strictly accepts only `https://docs.google.com/spreadsheets/d/{ID}...` URLs
 *   (or a bare alphanumeric Sheet ID) to prevent arbitrary URL requests.
 * - Extracts `gid` from query (`?gid=`) or hash (`#gid=`) when not provided explicitly.
 */
export function parseGoogleSheetInput(
  rawUrlOrId: string,
  explicitGid?: string
): { ok: true; value: ParsedSheetTarget } | { ok: false; error: string } {
  const input = String(rawUrlOrId ?? '').trim();
  if (!input) {
    return { ok: false, error: 'من فضلك الصق رابط Google Sheet أو معرّف الشيت.' };
  }

  let sheetId = '';
  let extractedGid = '';

  if (input.includes('://') || input.includes('docs.google.com')) {
    let parsed: URL;
    try {
      parsed = new URL(input.includes('://') ? input : `https://${input}`);
    } catch {
      return { ok: false, error: 'الرابط غير صالح. تأكد من نسخ رابط Google Sheet كاملاً.' };
    }

    if (parsed.protocol !== 'https:' || parsed.hostname.toLowerCase() !== 'docs.google.com') {
      return {
        ok: false,
        error: 'يُسمح فقط بروابط Google Sheets الرسمية من النطاق docs.google.com.',
      };
    }

    if (parsed.pathname.includes('/spreadsheets/d/e/')) {
      return {
        ok: false,
        error:
          'هذا رابط «نشر على الويب». من فضلك انسخ الرابط العادي للشيت الذي يحتوي على /spreadsheets/d/ ثم المعرّف.',
      };
    }

    const idMatch = parsed.pathname.match(/^\/spreadsheets\/d\/([a-zA-Z0-9_-]{15,})/);
    if (!idMatch || !SHEET_ID_RE.test(idMatch[1])) {
      return {
        ok: false,
        error: 'تعذر استخراج معرّف الشيت من الرابط. تأكد أن الرابط يحتوي على /spreadsheets/d/{ID}.',
      };
    }
    sheetId = idMatch[1];

    const queryGid = parsed.searchParams.get('gid');
    if (queryGid && SHEET_GID_RE.test(queryGid)) {
      extractedGid = queryGid;
    } else if (parsed.hash) {
      const hashMatch = parsed.hash.match(/gid=(\d+)/);
      if (hashMatch) extractedGid = hashMatch[1];
    }
  } else {
    if (!SHEET_ID_RE.test(input)) {
      return {
        ok: false,
        error: 'صيغة معرّف الشيت غير صحيحة. انسخ الرابط كاملاً من المتصفح أو المعرّف بين /d/ و /edit.',
      };
    }
    sheetId = input;
  }

  const trimmedExplicit = String(explicitGid ?? '').trim();
  const sheetGid = trimmedExplicit || extractedGid || '0';
  if (!SHEET_GID_RE.test(sheetGid)) {
    return { ok: false, error: 'رقم الورقة (SHEET_GID) يجب أن يكون رقماً فقط مثل 0.' };
  }

  return { ok: true, value: { sheetId, sheetGid } };
}
