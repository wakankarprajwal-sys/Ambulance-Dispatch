import React, { createContext, useContext, useState, useCallback } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  title?: string;
  message: string;
}

interface ToastContextType {
  toast: (msg: { type: 'success' | 'error' | 'info'; title?: string; message: string }) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const toast = useCallback(({ type, title, message }: { type: 'success' | 'error' | 'info'; title?: string; message: string }) => {
    const id = `toast-${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, type, title, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div className="fixed top-16 right-4 z-[9999] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-3">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto p-3.5 steel-frame text-xs flex items-start gap-3 border-l-2 ${
              t.type === 'success'
                ? 'border-l-ops-teal border-ops-teal-border text-emerald-200'
                : t.type === 'error'
                ? 'border-l-ops-red border-ops-red-border text-red-200'
                : 'border-l-ops-cyan border-ops-cyan-border text-cyan-100'
            }`}
          >
            {t.type === 'success' && <CheckCircle2 className="w-4 h-4 text-ops-teal flex-shrink-0 mt-0.5" />}
            {t.type === 'error' && <AlertCircle className="w-4 h-4 text-ops-red flex-shrink-0 mt-0.5" />}
            {t.type === 'info' && <Info className="w-4 h-4 text-ops-cyan flex-shrink-0 mt-0.5" />}

            <div className="flex-1 min-w-0">
              {t.title && <div className="font-display tracking-wide uppercase font-semibold text-white text-[13px] leading-tight mb-0.5">{t.title}</div>}
              <div className="text-resq-300 leading-relaxed">{t.message}</div>
            </div>

            <button
              onClick={() => removeToast(t.id)}
              className="text-resq-500 hover:text-white p-1 transition"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
};
