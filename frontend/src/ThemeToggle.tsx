import React from 'react';
import { Sun, Moon } from 'lucide-react';
import { useTheme } from './ThemeContext';

interface ThemeToggleProps {
  className?: string;
  variant?: 'pill' | 'icon' | 'badge';
  showLabel?: boolean;
}

export const ThemeToggle: React.FC<ThemeToggleProps> = ({
  className = '',
  variant = 'pill',
  showLabel = false,
}) => {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';

  const tooltip = isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode';

  if (variant === 'badge') {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        className={`touch-target-emergency inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all duration-300 focus:outline-none focus:ring-2 focus:ring-rose-500/30 ${
          isDark
            ? 'bg-slate-800 text-amber-300 hover:bg-slate-700 border border-slate-700'
            : 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-300'
        } ${className}`}
        title={tooltip}
        aria-label={tooltip}
      >
        {isDark ? (
          <Sun className="w-3.5 h-3.5 text-amber-400 transition-transform duration-300 rotate-0 hover:rotate-45" />
        ) : (
          <Moon className="w-3.5 h-3.5 text-slate-600 transition-transform duration-300 -rotate-12 hover:rotate-0" />
        )}
        <span className="font-mono text-[11px] uppercase tracking-wider">
          {isDark ? 'Dark' : 'Light'}
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      className={`touch-target-emergency relative inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all duration-300 active:scale-95 focus:outline-none focus:ring-2 focus:ring-rose-500/40 ${
        isDark
          ? 'bg-slate-800/90 text-amber-300 hover:bg-slate-700 border border-slate-700 shadow-sm'
          : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200 shadow-xs'
      } ${className}`}
      title={tooltip}
      aria-label={tooltip}
    >
      {isDark ? (
        <Sun className="w-4 h-4 text-amber-400 animate-in spin-in-180 duration-300" />
      ) : (
        <Moon className="w-4 h-4 text-slate-600 animate-in zoom-in-75 duration-300" />
      )}
      {showLabel && (
        <span className="hidden sm:inline font-sans text-xs">
          {isDark ? 'Light Mode' : 'Dark Mode'}
        </span>
      )}
      <span className="sr-only">{tooltip}</span>
    </button>
  );
};
