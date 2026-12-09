import React from 'react';

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}

/** Standardized centered empty-state placeholder for tables, tabs, and drawers. */
export default function EmptyState({
  icon,
  title,
  description,
  action,
  className = '',
}: EmptyStateProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center py-10 px-4 space-y-2.5 ${className}`}
    >
      {icon && (
        <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mb-1">
          {icon}
        </div>
      )}
      <p className="text-sm font-bold text-slate-700">{title}</p>
      {description && (
        <p className="text-xs text-slate-500 font-medium max-w-md">{description}</p>
      )}
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}
