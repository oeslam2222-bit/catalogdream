import React, { useState } from 'react';
import { Lock, Loader2, AlertCircle } from 'lucide-react';

interface AccessGateProps {
  companyName: string;
  hasLogo: boolean;
  onSuccess: () => void;
}

export const AccessGate: React.FC<AccessGateProps> = ({
  companyName,
  hasLogo,
  onSuccess,
}) => {
  const [code, setCode] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = code.trim();
    if (!trimmed) {
      setError('يرجى إدخال كود الدخول.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const res = await fetch('/api/auth/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'fetch',
        },
        body: JSON.stringify({ code: trimmed }),
      });

      const data = (await res.json().catch(() => ({}))) as { error?: string };

      if (!res.ok) {
        setError(data.error || 'كود الدخول غير صحيح.');
        return;
      }

      onSuccess();
    } catch {
      setError('تعذر الاتصال بالخادم. تحقق من اتصال الإنترنت وحاول مرة أخرى.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)] flex items-center justify-center p-5">
      <div className="w-full max-w-[400px] bg-[var(--surface)] border border-[var(--border)] rounded-[12px] p-7 sm:p-8">
        <div className="mb-6">
          {hasLogo ? (
            <img src="/logo.svg" alt={companyName} className="h-9 w-auto mb-5" />
          ) : (
            <img
              src="/logo.png"
              alt={companyName}
              className="w-16 h-16 rounded-[14px] object-contain bg-white border border-[var(--border)] p-1 mb-4"
            />
          )}
          <div className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--muted)] mb-2">
            <Lock className="w-3.5 h-3.5 text-[var(--accent)]" strokeWidth={1.8} />
            <span>{companyName}</span>
          </div>
          <h1 className="text-[22px] font-bold text-[var(--text)] mb-2">
            دخول الكتالوج
          </h1>
          <p className="text-[15px] text-[var(--muted)] leading-relaxed">
            أدخل كود الدخول المخصص لمندوبي المبيعات للمتابعة.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="access-code-input" className="sr-only">
              كود الدخول
            </label>
            <input
              id="access-code-input"
              type="password"
              autoComplete="current-password"
              autoFocus
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                if (error) setError(null);
              }}
              placeholder="أدخل كود الدخول"
              className="w-full min-h-[48px] px-4 text-center text-[16px] tracking-[0.18em] bg-[var(--bg)] border border-[var(--border)] rounded-[10px] text-[var(--text)] placeholder:tracking-normal placeholder:text-[15px] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
            />
          </div>

          {error && (
            <div className="flex items-start gap-2 p-3 rounded-[10px] bg-[#FAF1EE] border border-[#E6CFC7] text-[14px] text-[#842D1B] leading-relaxed">
              <AlertCircle className="w-4 h-4 shrink-0 mt-1" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting || !code.trim()}
            className="w-full min-h-[48px] rounded-[10px] bg-[var(--accent)] text-white text-[15px] font-medium hover:opacity-95 disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2 transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>جاري التحقق...</span>
              </>
            ) : (
              <span>دخول</span>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};
