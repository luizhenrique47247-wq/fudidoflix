import React, { useState, useEffect } from 'react';
import { Bell, CheckCircle2, AlertCircle, X } from 'lucide-react';

/**
 * Dispatches a global Netflix-style toast notification.
 */
export function showToast(message, type = 'info') {
  window.dispatchEvent(
    new CustomEvent('fudidoFlixToast', {
      detail: { id: Date.now() + Math.random(), message, type }
    })
  );
}

/**
 * Global toast container mounted once at app root.
 */
export default function ToastContainer() {
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    const handleToast = (e) => {
      const { id, message, type } = e.detail || {};
      if (!message) return;

      setToasts((prev) => [...prev.slice(-2), { id, message, type }]);

      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    };

    window.addEventListener('fudidoFlixToast', handleToast);
    return () => window.removeEventListener('fudidoFlixToast', handleToast);
  }, []);

  const dismiss = (id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-6 left-4 sm:left-6 z-[250] flex flex-col gap-2.5 max-w-sm w-[calc(100vw-2rem)] pointer-events-none select-none">
      {toasts.map((toast) => {
        const isSuccess = toast.type === 'success';
        const isError = toast.type === 'error';
        const accentColor = isSuccess
          ? 'bg-emerald-500'
          : isError
          ? 'bg-[#E50914]'
          : 'bg-[#E50914]';

        return (
          <div
            key={toast.id}
            className="pointer-events-auto relative overflow-hidden bg-[#181818]/95 border border-white/15 rounded-lg shadow-[0_14px_40px_rgba(0,0,0,0.85)] backdrop-blur-xl animate-scale-up"
          >
            <div className="flex items-center gap-3 px-4 py-3.5">
              <div
                className={`p-2 rounded-md shrink-0 ${
                  isSuccess
                    ? 'bg-emerald-500/15 text-emerald-400'
                    : isError
                    ? 'bg-red-500/15 text-[#E50914]'
                    : 'bg-red-500/15 text-[#E50914]'
                }`}
              >
                {isSuccess ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : isError ? (
                  <AlertCircle className="w-4 h-4" />
                ) : (
                  <Bell className="w-4 h-4" />
                )}
              </div>

              <span className="text-xs sm:text-sm font-medium text-zinc-100 flex-1 leading-snug">
                {toast.message}
              </span>

              <button
                onClick={() => dismiss(toast.id)}
                className="p-1 text-zinc-500 hover:text-white transition-colors cursor-pointer shrink-0"
                aria-label="Fechar aviso"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className={`h-[2px] w-full ${accentColor} animate-toast-progress`} />
          </div>
        );
      })}
    </div>
  );
}
