import { useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Link2,
  Loader2,
  LogOut,
  ShieldCheck,
  Sparkles,
  X,
  AlertCircle,
} from 'lucide-react';
import type { AdminSheetTestResponse } from '../types/catalog.ts';

interface AdminSheetModalProps {
  open: boolean;
  onClose: () => void;
  adminConfigured: boolean;
  adminAuthenticated: boolean;
  onAdminAuthChange: (authenticated: boolean) => void;
  onSheetSaved: () => void;
}

interface SaveResult {
  sheetId: string;
  sheetGid: string;
  productCount: number;
  groupCount: number;
  requiresEnvSyncForColdStart: boolean;
}

export function AdminSheetModal({
  open,
  onClose,
  adminConfigured,
  adminAuthenticated,
  onAdminAuthChange,
  onSheetSaved,
}: AdminSheetModalProps) {
  const [password, setPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [sheetUrl, setSheetUrl] = useState('');
  const [sheetGid, setSheetGid] = useState('');
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<AdminSheetTestResponse | null>(null);
  const [saveResult, setSaveResult] = useState<SaveResult | null>(null);
  const [copiedKey, setCopiedKey] = useState<'id' | 'gid' | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) {
      setAuthError(null);
      setSheetError(null);
      setPassword('');
    }
  }, [open]);

  if (!open) return null;

  const handleCopy = async (key: 'id' | 'gid', value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard may be blocked in restricted contexts
    }
  };

  const handleVerifyPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!password.trim() || authLoading) return;
    setAuthLoading(true);
    setAuthError(null);
    try {
      const res = await fetch('/api/admin/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'fetch',
        },
        body: JSON.stringify({ password: password.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; ok?: boolean };
      if (!res.ok) {
        setAuthError(data.error || 'تعذر التحقق من كلمة السر.');
        return;
      }
      setPassword('');
      onAdminAuthChange(true);
    } catch {
      setAuthError('تعذر الاتصال بالخادم. حاول مرة أخرى.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/admin/logout', {
        method: 'POST',
        headers: { 'X-Requested-With': 'fetch' },
      });
    } finally {
      setTestResult(null);
      setSaveResult(null);
      setSheetError(null);
      onAdminAuthChange(false);
    }
  };

  const handleTestSheet = async () => {
    if (!sheetUrl.trim() || testing || saving) return;
    setTesting(true);
    setSheetError(null);
    setTestResult(null);
    setSaveResult(null);
    try {
      const res = await fetch('/api/admin/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'fetch',
        },
        body: JSON.stringify({
          sheetUrl: sheetUrl.trim(),
          sheetGid: sheetGid.trim(),
        }),
      });
      if (res.status === 401) {
        onAdminAuthChange(false);
        setAuthError('انتهت جلسة الإدارة. يرجى إدخال كلمة السر مرة أخرى.');
        return;
      }
      const data = (await res.json().catch(() => ({}))) as Partial<AdminSheetTestResponse> & {
        error?: string;
      };
      if (!res.ok) {
        setSheetError(data.error || 'تعذر قراءة الشيت. تأكد من الرابط وصلاحية المشاركة.');
        return;
      }
      setTestResult(data as AdminSheetTestResponse);
    } catch {
      setSheetError('تعذر الاتصال بالخادم لفحص الشيت.');
    } finally {
      setTesting(false);
    }
  };

  const handleSaveSheet = async () => {
    if (!sheetUrl.trim() || saving || testing) return;
    setSaving(true);
    setSheetError(null);
    setSaveResult(null);
    try {
      const res = await fetch('/api/admin/sheet', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'fetch',
        },
        body: JSON.stringify({
          sheetUrl: sheetUrl.trim(),
          sheetGid: sheetGid.trim(),
        }),
      });
      if (res.status === 401) {
        onAdminAuthChange(false);
        setAuthError('انتهت جلسة الإدارة. يرجى إدخال كلمة السر مرة أخرى.');
        return;
      }
      const data = (await res.json().catch(() => ({}))) as Partial<SaveResult> & {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.sheetId) {
        setSheetError(data.error || 'تعذر حفظ رابط الشيت.');
        return;
      }
      setSaveResult({
        sheetId: data.sheetId,
        sheetGid: data.sheetGid || '0',
        productCount: data.productCount ?? 0,
        groupCount: data.groupCount ?? 0,
        requiresEnvSyncForColdStart: Boolean(data.requiresEnvSyncForColdStart),
      });
      onSheetSaved();
    } catch {
      setSheetError('تعذر الاتصال بالخادم لحفظ الشيت.');
    } finally {
      setSaving(false);
    }
  };

  const activeCopyValues = saveResult
    ? { sheetId: saveResult.sheetId, sheetGid: saveResult.sheetGid }
    : testResult?.sheetId
    ? { sheetId: testResult.sheetId, sheetGid: testResult.sheetGid }
    : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#14261F]/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-sheet-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[480px] max-h-[90dvh] overflow-y-auto bg-[var(--surface)] border border-[var(--border)] rounded-[20px] shadow-[0_28px_70px_-24px_rgba(16,42,33,0.55)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="relative bg-gradient-to-l from-[#14362B] to-[#235747] text-white px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-[11px] bg-white/12 border border-[#E8CA82]/45 flex items-center justify-center shrink-0">
              <Link2 className="w-4 h-4 text-[#E8CA82]" />
            </span>
            <div className="min-w-0">
              <h2
                id="admin-sheet-modal-title"
                className="text-[16px] font-bold leading-snug truncate"
              >
                إدارة رابط شيت الكتالوج
              </h2>
              <p className="text-[12px] text-[#E8CA82] leading-tight mt-0.5">
                محمي بكلمة سر السيرفر
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-9 h-9 rounded-[10px] bg-white/10 hover:bg-white/20 flex items-center justify-center text-white shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
          <div
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 h-[2px] bg-gradient-to-l from-[#B98E3F] via-[#E8CA82] to-[#B98E3F]"
          />
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {!adminConfigured ? (
            <div className="rounded-[14px] bg-[#FBF4E4] border border-[#E8D5A7] p-4 space-y-2.5 text-[14px] text-[#4C3B16] leading-relaxed">
              <div className="flex items-center gap-2 font-bold text-[#3B2C0D]">
                <KeyRound className="w-4 h-4 text-[#B98E3F] shrink-0" />
                <span>تفعيل كلمة سر الإدارة</span>
              </div>
              <p>
                لضمان عدم وجود كلمة السر داخل الكود نهائياً، أضف متغير سري باسم{' '}
                <bdi dir="ltr" className="font-bold bg-white/80 px-1.5 py-0.5 rounded border border-[#E8D5A7]">
                  ADMIN_PASSWORD
                </bdi>{' '}
                في إعدادات الأسرار (Secrets) أو في Vercel Environment Variables ثم أعد فتح النافذة.
              </p>
            </div>
          ) : !adminAuthenticated ? (
            <form onSubmit={handleVerifyPassword} className="space-y-4">
              <p className="text-[14px] text-[var(--muted)] leading-relaxed">
                أدخل كلمة سر الإدارة لفحص أو تحديث رابط Google Sheet المرتبط بالكتالوج.
              </p>

              <div className="space-y-1.5">
                <label
                  htmlFor="admin-password-input"
                  className="block text-[13.5px] font-semibold text-[var(--text)]"
                >
                  كلمة سر الإدارة
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-[var(--muted)] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="admin-password-input"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="أدخل كلمة السر"
                    autoFocus
                    autoComplete="current-password"
                    className="w-full h-[46px] pr-10 pl-3.5 rounded-[12px] bg-[var(--bg)] border border-[var(--border)] text-[15px] text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] focus:border-[var(--accent)]"
                  />
                </div>
              </div>

              {authError && (
                <div className="flex items-start gap-2 rounded-[12px] bg-[#FCF4EE] border border-[#EBD4C4] p-3 text-[13.5px] text-[#7A3A1E]">
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>{authError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={!password.trim() || authLoading}
                className="w-full min-h-[46px] rounded-[12px] bg-[var(--accent)] text-white text-[15px] font-bold inline-flex items-center justify-center gap-2 hover:bg-[var(--accent-deep)] disabled:opacity-50 cursor-pointer transition-colors"
              >
                {authLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ShieldCheck className="w-4 h-4" />
                )}
                <span>دخول</span>
              </button>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2 text-[13px] px-3 py-2 rounded-[11px] bg-[#EDF5F0] border border-[#CFE0D7] text-[#1F4D3F]">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <ShieldCheck className="w-4 h-4" />
                  تم التحقق من الإدارة
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1 text-[12.5px] text-[#55625C] hover:text-[#17211D] cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>تسجيل خروج</span>
                </button>
              </div>

              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="admin-sheet-url"
                    className="block text-[13.5px] font-semibold text-[var(--text)]"
                  >
                    رابط Google Sheet أو معرّف الشيت
                  </label>
                  <input
                    id="admin-sheet-url"
                    type="text"
                    dir="ltr"
                    value={sheetUrl}
                    onChange={(e) => {
                      setSheetUrl(e.target.value);
                      setSheetError(null);
                      setTestResult(null);
                      setSaveResult(null);
                    }}
                    placeholder="https://docs.google.com/spreadsheets/d/.../edit#gid=0"
                    className="w-full h-[46px] px-3.5 rounded-[12px] bg-[var(--bg)] border border-[var(--border)] text-[13.5px] text-[var(--text)] text-left focus:outline-none focus:ring-2 focus:ring-[var(--accent)] focus:border-[var(--accent)]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="admin-sheet-gid"
                    className="block text-[13px] font-medium text-[var(--muted)]"
                  >
                    رقم الورقة (gid) — اختياري لو موجود داخل الرابط
                  </label>
                  <input
                    id="admin-sheet-gid"
                    type="text"
                    inputMode="numeric"
                    dir="ltr"
                    value={sheetGid}
                    onChange={(e) => {
                      setSheetGid(e.target.value);
                      setSheetError(null);
                      setTestResult(null);
                      setSaveResult(null);
                    }}
                    placeholder="0"
                    className="w-full h-[42px] px-3.5 rounded-[12px] bg-[var(--bg)] border border-[var(--border)] text-[14px] text-[var(--text)] text-left tabular-nums focus:outline-none focus:ring-2 focus:ring-[var(--accent)] focus:border-[var(--accent)]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleTestSheet}
                  disabled={!sheetUrl.trim() || testing || saving}
                  className="min-h-[44px] px-4 rounded-[12px] bg-[#EDF5F0] border border-[#CFE0D7] text-[#1F4D3F] text-[14px] font-bold inline-flex items-center justify-center gap-2 hover:bg-[#E0EFE6] disabled:opacity-50 cursor-pointer"
                >
                  {testing ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  <span>فحص الشيت الآن</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveSheet}
                  disabled={!sheetUrl.trim() || saving || testing}
                  className="min-h-[44px] px-4 rounded-[12px] bg-[var(--accent)] text-white text-[14px] font-bold inline-flex items-center justify-center gap-2 hover:bg-[var(--accent-deep)] disabled:opacity-50 cursor-pointer"
                >
                  {saving ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  <span>حفظ وتحديث الكتالوج</span>
                </button>
              </div>

              {sheetError && (
                <div className="flex items-start gap-2 rounded-[12px] bg-[#FCF4EE] border border-[#EBD4C4] p-3 text-[13.5px] text-[#7A3A1E] leading-relaxed">
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>{sheetError}</span>
                </div>
              )}

              {testResult && (
                <div
                  className={`rounded-[14px] border p-3.5 space-y-2.5 text-[13.5px] ${
                    testResult.ok
                      ? 'bg-[#EDF5F0] border-[#C9DDD2] text-[#17372C]'
                      : 'bg-[#FBF4E4] border-[#E8D5A7] text-[#4C3B16]'
                  }`}
                >
                  <div className="font-bold flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      {testResult.ok
                        ? 'الشيت سليم وجاهز للربط'
                        : 'تمت قراءة الشيت لكن الصور غير مكتملة'}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
                    <div className="rounded-[10px] bg-white/85 border border-black/5 py-2 px-1">
                      <div className="text-[16px] font-bold text-[#14362B]">
                        {testResult.withImageCount}
                      </div>
                      <div className="text-[11px] text-[var(--muted)]">بصور صالحة</div>
                    </div>
                    <div className="rounded-[10px] bg-white/85 border border-black/5 py-2 px-1">
                      <div className="text-[16px] font-bold text-[#17211D]">
                        {testResult.totalRows}
                      </div>
                      <div className="text-[11px] text-[var(--muted)]">إجمالي الصفوف</div>
                    </div>
                    <div className="rounded-[10px] bg-white/85 border border-black/5 py-2 px-1">
                      <div className="text-[16px] font-bold text-[#9E772C]">
                        {testResult.groupCount}
                      </div>
                      <div className="text-[11px] text-[var(--muted)]">مجموعات</div>
                    </div>
                  </div>
                  {testResult.error && (
                    <p className="text-[12.5px] leading-relaxed">{testResult.error}</p>
                  )}
                  {testResult.sampleNames.length > 0 && (
                    <div className="text-[12px] text-[var(--muted)] pt-1 border-t border-black/5">
                      أمثلة مقروءة: {testResult.sampleNames.join(' · ')}
                    </div>
                  )}
                </div>
              )}

              {saveResult && (
                <div className="rounded-[14px] bg-[#EDF5F0] border border-[#1F4D3F]/30 p-3.5 text-[13.5px] text-[#14362B] space-y-1.5">
                  <div className="font-bold flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-[#1F4D3F] shrink-0" />
                    <span>
                      تم تحديث الكتالوج فوراً ({saveResult.productCount} صنف ·{' '}
                      {saveResult.groupCount} مجموعة)
                    </span>
                  </div>
                  <p className="text-[12.5px] text-[#355348] leading-relaxed">
                    التحديث شغّال الآن على السيرفر الحالي. ولضمان ثباته بعد إعادة تشغيل
                    Vercel، انسخ القيم التالية وضعها في Environment Variables.
                  </p>
                </div>
              )}

              {activeCopyValues && (
                <div className="rounded-[14px] bg-[var(--bg)] border border-[var(--border)] p-3 space-y-2 text-[12.5px]">
                  <div className="font-semibold text-[var(--text)]">
                    قيم الربط الدائم (Vercel Environment Variables)
                  </div>
                  <div className="flex items-center justify-between gap-2 bg-white border border-[var(--border)] rounded-[10px] px-2.5 py-1.5">
                    <div className="min-w-0 truncate">
                      <span className="font-bold text-[#1F4D3F] ml-1.5" dir="ltr">
                        SHEET_ID=
                      </span>
                      <bdi dir="ltr" className="text-[var(--muted)]">
                        {activeCopyValues.sheetId}
                      </bdi>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy('id', activeCopyValues.sheetId)}
                      className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-[8px] bg-[#EDF5F0] text-[#1F4D3F] text-[11.5px] font-semibold cursor-pointer"
                    >
                      {copiedKey === 'id' ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedKey === 'id' ? 'تم النسخ' : 'نسخ'}</span>
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2 bg-white border border-[var(--border)] rounded-[10px] px-2.5 py-1.5">
                    <div className="min-w-0 truncate">
                      <span className="font-bold text-[#1F4D3F] ml-1.5" dir="ltr">
                        SHEET_GID=
                      </span>
                      <bdi dir="ltr" className="text-[var(--muted)] tabular-nums">
                        {activeCopyValues.sheetGid}
                      </bdi>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy('gid', activeCopyValues.sheetGid)}
                      className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-[8px] bg-[#EDF5F0] text-[#1F4D3F] text-[11.5px] font-semibold cursor-pointer"
                    >
                      {copiedKey === 'gid' ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedKey === 'gid' ? 'تم النسخ' : 'نسخ'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
