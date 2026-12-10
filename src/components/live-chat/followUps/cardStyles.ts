/** Tailwind classes shared by the follow-up settings card and its editors (dark and light). */
export interface CardStyles {
  isDark: boolean;
  cardBg: string;
  subBoxBg: string;
  inputCls: string;
  mutedText: string;
  headingText: string;
  borderColor: string;
  ghostButton: string;
}

export function getCardStyles(theme: 'dark' | 'light'): CardStyles {
  const isDark = theme === 'dark';
  return {
    isDark,
    cardBg: isDark ? 'bg-slate-900/80 border-slate-800/80 text-slate-100' : 'bg-white border-slate-200 text-slate-900',
    subBoxBg: isDark ? 'bg-slate-800/40 border-slate-700/60' : 'bg-slate-50 border-slate-200/90',
    inputCls: isDark
      ? 'bg-slate-800 border-slate-700 text-white placeholder:text-slate-500 focus:border-amber-500'
      : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-amber-500',
    mutedText: isDark ? 'text-slate-400' : 'text-slate-500',
    headingText: isDark ? 'text-white' : 'text-slate-900',
    borderColor: isDark ? 'border-slate-800' : 'border-slate-200',
    ghostButton: isDark
      ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
      : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200',
  };
}
