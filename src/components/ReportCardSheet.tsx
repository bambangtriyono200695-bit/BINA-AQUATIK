import React from 'react';
import { Printer, Star } from 'lucide-react';
import {
  CLUB_IMAGES,
  formatDateID,
  getPbDiffInfo,
  REPORT_RATING_FIELDS,
  type ReportCard,
} from '../types/club';

interface ReportCardSheetProps {
  report: ReportCard;
  showPrintButton?: boolean;
}

const PB_ROWS: {
  label: string;
  prevKey: keyof ReportCard['pb50m'];
  currKey: keyof ReportCard['pb50m'];
}[] = [
  { label: '50m Gaya Bebas', prevKey: 'freestylePrev', currKey: 'freestyleCurr' },
  { label: '50m Gaya Dada', prevKey: 'breaststrokePrev', currKey: 'breaststrokeCurr' },
  { label: '50m Gaya Punggung', prevKey: 'backstrokePrev', currKey: 'backstrokeCurr' },
  { label: '50m Gaya Kupu-Kupu', prevKey: 'butterflyPrev', currKey: 'butterflyCurr' },
];

export function ReportCardSheet({ report, showPrintButton = true }: ReportCardSheetProps) {
  const attendancePct =
    report.attendanceTotal > 0
      ? Math.round((report.attendancePresent / report.attendanceTotal) * 100)
      : 0;

  const hasAnyPb = PB_ROWS.some(
    (r) => report.pb50m[r.prevKey]?.trim() || report.pb50m[r.currKey]?.trim()
  );

  return (
    <div className="bg-white border border-sky-200 rounded-2xl overflow-hidden shadow-sm print:shadow-none print:border-sky-300 print:rounded-none">
      {/* Aquatic Blue Branded Header */}
      <div className="bg-gradient-to-br from-sky-700 via-sky-600 to-cyan-500 text-white px-6 py-5 sm:px-7 sm:py-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <img
              src={CLUB_IMAGES.logo}
              alt="Logo Bina Aquatik SC"
              className="w-14 h-14 sm:w-16 sm:h-16 object-contain shrink-0 drop-shadow-sm"
            />
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-100">
                Bina Aquatik SC
              </p>
              <h3 className="text-lg sm:text-xl font-extrabold tracking-tight text-white">
                Rapot Perkembangan 3 Bulan
              </h3>
              <p className="text-xs text-sky-100 mt-0.5">Periode {report.period}</p>
            </div>
          </div>
          {showPrintButton && (
            <button
              type="button"
              onClick={() => window.print()}
              className="no-print inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-bold text-sky-900 bg-white hover:bg-sky-50 rounded-xl transition-colors cursor-pointer shrink-0"
            >
              <Printer className="w-4 h-4" />
              Download / Print PDF
            </button>
          )}
        </div>
      </div>

      {/* Body (compact single-page layout for PDF) */}
      <div className="p-5 sm:p-6 space-y-5 text-sm">
        {/* Identity & Auto Attendance */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-sky-50/70 border border-sky-100 rounded-xl p-4">
          <div>
            <p className="text-[11px] font-medium text-sky-700">Nama Perenang</p>
            <p className="font-bold text-slate-900 mt-0.5">{report.memberName}</p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-sky-700">Kelas</p>
            <p className="font-bold text-sky-900 mt-0.5">{report.programLevel}</p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-sky-700">Periode</p>
            <p className="font-semibold text-slate-800 mt-0.5">{report.period}</p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-sky-700">Kehadiran (Otomatis)</p>
            <p className="font-bold font-mono text-sky-900 tabular-nums mt-0.5">
              {report.attendancePresent}/{report.attendanceTotal} sesi
              {report.attendanceTotal > 0 ? ` (${attendancePct}%)` : ''}
            </p>
          </div>
        </div>

        {/* 8 Star Ratings */}
        <div className="space-y-2.5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-sky-800">
            Penilaian Perkembangan (1–5 Bintang)
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {REPORT_RATING_FIELDS.map(({ key, label }) => {
              const value = report.ratings[key] || 0;
              return (
                <div
                  key={key}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white"
                >
                  <span className="text-xs font-semibold text-slate-800">{label}</span>
                  <div className="flex items-center gap-0.5" aria-label={`${value} dari 5 bintang`}>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Star
                        key={n}
                        className={`w-4 h-4 ${
                          n <= value
                            ? 'fill-amber-400 text-amber-400'
                            : 'fill-slate-100 text-slate-300'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Optional 50m PB Comparison */}
        {hasAnyPb && (
          <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-sky-800">
              Catatan Waktu PB 50m
            </h4>
            <div className="overflow-x-auto border border-sky-100 rounded-xl">
              <table className="w-full text-xs">
                <thead className="bg-sky-50 text-sky-900 border-b border-sky-100">
                  <tr>
                    <th className="text-left font-semibold px-3.5 py-2">Nomor</th>
                    <th className="text-right font-semibold px-3.5 py-2">Sebelumnya</th>
                    <th className="text-right font-semibold px-3.5 py-2">Sekarang</th>
                    <th className="text-right font-semibold px-3.5 py-2">Selisih</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {PB_ROWS.map((row) => {
                    const prev = report.pb50m[row.prevKey] || '';
                    const curr = report.pb50m[row.currKey] || '';
                    if (!prev && !curr) return null;
                    const diff = getPbDiffInfo(prev, curr);
                    return (
                      <tr key={row.label}>
                        <td className="px-3.5 py-2 font-semibold text-slate-800">{row.label}</td>
                        <td className="px-3.5 py-2 text-right font-mono tabular-nums text-slate-600">
                          {prev || '-'}
                        </td>
                        <td className="px-3.5 py-2 text-right font-mono font-bold tabular-nums text-sky-900">
                          {curr || '-'}
                        </td>
                        <td className="px-3.5 py-2 text-right font-mono font-semibold tabular-nums">
                          {diff ? (
                            <span
                              className={
                                diff.faster
                                  ? 'text-emerald-700'
                                  : diff.slower
                                    ? 'text-amber-700'
                                    : 'text-slate-500'
                              }
                            >
                              {diff.text}
                            </span>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Notes & Next Targets */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
            <p className="text-xs font-bold text-sky-800">Catatan Pelatih</p>
            <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
              {report.coachNotes || '-'}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-sky-50/60 border border-sky-200 space-y-1">
            <p className="text-xs font-bold text-sky-800">Target 3 Bulan Berikutnya</p>
            <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
              {report.nextTargets || '-'}
            </p>
          </div>
        </div>

        {/* Footer Signature */}
        <div className="pt-3 border-t border-slate-200 flex items-end justify-between gap-4 text-xs text-slate-500">
          <div>
            <p>Tanggal penilaian: {formatDateID(report.evaluatedDate)}</p>
            <p className="text-[11px] text-sky-700 font-medium mt-0.5">
              Bina Aquatik SC — Setiap anak berkembang sesuai langkah terbaiknya.
            </p>
          </div>
          <div className="text-right shrink-0">
            <p className="text-[11px] text-slate-400">Pelatih Pembina</p>
            <p className="font-bold text-slate-900 mt-4">{report.coachName}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
