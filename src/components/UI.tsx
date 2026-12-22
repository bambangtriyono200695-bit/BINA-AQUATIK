import React, { useState } from 'react';
import { X, Waves } from 'lucide-react';
import type { ProgramLevel } from '../types/club';

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = 'max-w-xl',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className={`w-full ${maxWidth} max-h-[90vh] flex flex-col bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200 shrink-0">
          <div>
            <h3 className="text-lg font-bold text-slate-900">{title}</h3>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="px-6 py-5 overflow-y-auto flex-1">{children}</div>
      </div>
    </div>
  );
}

export function ResilientImage({
  src,
  alt,
  className = '',
  fallbackTitle,
}: {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#0C1B2A] via-sky-900 to-sky-700 text-white p-6 ${className}`}
      >
        <Waves className="w-8 h-8 mb-2 opacity-80" />
        {fallbackTitle && (
          <span className="text-xs font-medium tracking-wide text-sky-100 text-center">
            {fallbackTitle}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export function levelTextColor(level: ProgramLevel | string): string {
  switch (level) {
    case 'Pemula':
    case 'Reguler':
      return 'text-teal-700';
    case 'Privat':
      return 'text-cyan-700';
    case 'Privat Istimewa':
      return 'text-violet-700';
    case 'Lanjutan':
      return 'text-sky-700';
    case 'Pra-Atlet':
      return 'text-indigo-700';
    case 'Atlet':
      return 'text-slate-900';
    default:
      return 'text-slate-600';
  }
}

export function statusTextColor(status: string): string {
  switch (status) {
    case 'Aktif':
    case 'Hadir':
    case 'Lunas':
    case 'Disetujui':
    case 'Buka Pendaftaran':
    case 'Siap Naik Kelas':
      return 'text-emerald-700';
    case 'Izin':
    case 'Sakit':
    case 'Cuti':
    case 'Menunggu':
    case 'Menunggu Verifikasi':
    case 'Segera':
      return 'text-amber-700';
    case 'Alfa':
    case 'Nonaktif':
    case 'Belum Bayar':
    case 'Terlambat':
    case 'Ditolak':
    case 'Perlu Pendampingan Ekstra':
      return 'text-rose-700';
    default:
      return 'text-slate-600';
  }
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-6 bg-white border border-slate-200 rounded-xl">
      <div className="w-11 h-11 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center mb-3">
        {icon}
      </div>
      <h4 className="text-sm font-bold text-slate-900 mb-1">{title}</h4>
      <p className="text-xs text-slate-500 max-w-sm leading-relaxed mb-4">{description}</p>
      {action}
    </div>
  );
}

export function FieldLabel({
  htmlFor,
  children,
  required,
}: {
  htmlFor?: string;
  children: React.ReactNode;
  required?: boolean;
}) {
  return (
    <label htmlFor={htmlFor} className="block text-xs font-semibold text-slate-700 mb-1.5">
      {children}
      {required && <span className="text-rose-600 ml-0.5">*</span>}
    </label>
  );
}

export const inputClass =
  'w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-600 transition-colors';

export const primaryBtnClass =
  'inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer';

export const secondaryBtnClass =
  'inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer';
