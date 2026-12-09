import React from 'react';

export interface CardProps {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  badge?: React.ReactNode;
  action?: React.ReactNode;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  className?: string;
  children: React.ReactNode;
}

const PADDING_CLASSES = {
  none: '',
  sm: 'p-4',
  md: 'p-5 md:p-6',
  lg: 'p-6 md:p-7',
};

/** Standardized CRM surface container card. */
export function Card({
  title,
  subtitle,
  badge,
  action,
  padding = 'md',
  className = '',
  children,
}: CardProps) {
  return (
    <div
      className={`bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden ${PADDING_CLASSES[padding]} ${className}`}
    >
      {(title || subtitle || action) && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              {title && (
                <h3 className="text-[1.15rem] font-black text-slate-900 truncate">
                  {title}
                </h3>
              )}
              {badge}
            </div>
            {subtitle && (
              <p className="text-xs text-slate-500 font-medium mt-0.5">{subtitle}</p>
            )}
          </div>
          {action && <div className="flex items-center gap-2.5 shrink-0">{action}</div>}
        </div>
      )}
      {children}
    </div>
  );
}

export type StatCardTone = 'amber' | 'indigo' | 'emerald' | 'rose' | 'sky' | 'slate';

export interface StatCardProps {
  label: string;
  value: React.ReactNode;
  sublabel?: string;
  icon?: React.ReactNode;
  tone?: StatCardTone;
  active?: boolean;
  onClick?: () => void;
  className?: string;
}

const STAT_TONE_CLASSES: Record<StatCardTone, { iconBg: string; activeBorder: string }> = {
  amber: { iconBg: 'bg-amber-50 text-amber-600', activeBorder: 'border-amber-400 ring-2 ring-amber-500/20' },
  indigo: { iconBg: 'bg-indigo-50 text-indigo-600', activeBorder: 'border-indigo-400 ring-2 ring-indigo-500/20' },
  emerald: { iconBg: 'bg-emerald-50 text-emerald-600', activeBorder: 'border-emerald-400 ring-2 ring-emerald-500/20' },
  rose: { iconBg: 'bg-rose-50 text-rose-600', activeBorder: 'border-rose-400 ring-2 ring-rose-500/20' },
  sky: { iconBg: 'bg-sky-50 text-sky-600', activeBorder: 'border-sky-400 ring-2 ring-sky-500/20' },
  slate: { iconBg: 'bg-slate-100 text-slate-600', activeBorder: 'border-slate-400 ring-2 ring-slate-500/20' },
};

/** Standardized KPI / Metric stat card (supports clickable filter card mode). */
export function StatCard({
  label,
  value,
  sublabel,
  icon,
  tone = 'amber',
  active = false,
  onClick,
  className = '',
}: StatCardProps) {
  const styles = STAT_TONE_CLASSES[tone];
  const interactive = Boolean(onClick);
  const Tag = interactive ? 'button' : 'div';

  return (
    <Tag
      type={interactive ? 'button' : undefined}
      onClick={onClick}
      className={`w-full text-left bg-white rounded-2xl border p-4 shadow-xs transition-all flex items-center gap-3.5 ${
        active ? styles.activeBorder : 'border-slate-200'
      } ${interactive ? 'cursor-pointer hover:border-slate-300 hover:shadow-sm' : ''} ${className}`}
    >
      {icon && (
        <div
          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${styles.iconBg}`}
        >
          {icon}
        </div>
      )}
      <div className="min-w-0">
        <div className="text-xl font-black text-slate-900 leading-tight truncate">
          {value}
        </div>
        <div className="text-xs font-semibold text-slate-500 truncate mt-0.5">
          {label}
        </div>
        {sublabel && (
          <div className="text-[11px] font-medium text-slate-400 truncate mt-0.5">
            {sublabel}
          </div>
        )}
      </div>
    </Tag>
  );
}

export default Card;
