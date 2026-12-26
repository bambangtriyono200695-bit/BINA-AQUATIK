import React, { useMemo, useState } from 'react';
import { Award, Pencil, Plus, Printer, Star, Trash2 } from 'lucide-react';
import {
  buildMemberMap,
  formatDateID,
  getPbDiffInfo,
  getQuarterRange,
  REPORT_RATING_FIELDS,
  resolveMemberIdentity,
  type Attendance,
  type Member,
  type ReportCard,
  type ReportCardPb50m,
  type ReportCardRatings,
} from '../types/club';
import { deleteReportCard, saveReportCard } from '../services/clubService';
import {
  EmptyState,
  FieldLabel,
  inputClass,
  levelTextColor,
  Modal,
  primaryBtnClass,
  secondaryBtnClass,
} from './UI';
import { ReportCardSheet } from './ReportCardSheet';

interface ReportCardsViewProps {
  members: Member[];
  attendance: Attendance[];
  reportCards: ReportCard[];
  isCoachOnly?: boolean;
  coachDisplayName?: string;
  onRefreshData: () => Promise<void>;
}

const DEFAULT_RATINGS: ReportCardRatings = {
  freestyle: 3,
  breaststroke: 3,
  backstroke: 3,
  butterfly: 3,
  startTurn: 3,
  discipline: 4,
  spirit: 4,
  courage: 4,
};

const DEFAULT_PB50M: ReportCardPb50m = {
  freestylePrev: '',
  freestyleCurr: '',
  breaststrokePrev: '',
  breaststrokeCurr: '',
  backstrokePrev: '',
  backstrokeCurr: '',
  butterflyPrev: '',
  butterflyCurr: '',
};

export function ReportCardsView({
  members,
  attendance,
  reportCards,
  isCoachOnly = false,
  coachDisplayName,
  onRefreshData,
}: ReportCardsViewProps) {
  const now = new Date();
  const defaultQuarter = (Math.floor(now.getMonth() / 3) + 1) as 1 | 2 | 3 | 4;

  const [modalOpen, setModalOpen] = useState(false);
  const [previewReport, setPreviewReport] = useState<ReportCard | null>(null);
  const [editing, setEditing] = useState<ReportCard | null>(null);

  const [memberId, setMemberId] = useState(members[0]?.id || '');
  const [year, setYear] = useState(now.getFullYear());
  const [quarter, setQuarter] = useState<1 | 2 | 3 | 4>(defaultQuarter);
  const [ratings, setRatings] = useState<ReportCardRatings>(DEFAULT_RATINGS);
  const [pb50m, setPb50m] = useState<ReportCardPb50m>(DEFAULT_PB50M);
  const [coachNotes, setCoachNotes] = useState('');
  const [nextTargets, setNextTargets] = useState('');
  const [evaluatedDate, setEvaluatedDate] = useState(now.toISOString().slice(0, 10));
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const memberMap = useMemo(() => buildMemberMap(members), [members]);

  const selectedMember = useMemo(
    () => members.find((m) => m.id === memberId) || members[0] || null,
    [members, memberId]
  );

  const qRange = useMemo(() => getQuarterRange(year, quarter), [year, quarter]);

  const autoAttendance = useMemo(() => {
    if (!selectedMember) return { present: 0, total: 0 };
    const inPeriod = attendance.filter(
      (a) =>
        a.memberId === selectedMember.id &&
        a.sessionDate >= qRange.start &&
        a.sessionDate <= qRange.end
    );
    return {
      present: inPeriod.filter((a) => a.status === 'Hadir').length,
      total: inPeriod.length,
    };
  }, [attendance, selectedMember, qRange]);

  const openCreate = () => {
    setEditing(null);
    setMemberId(members[0]?.id || '');
    setYear(now.getFullYear());
    setQuarter(defaultQuarter);
    setRatings(DEFAULT_RATINGS);
    setPb50m(DEFAULT_PB50M);
    setCoachNotes('');
    setNextTargets('');
    setEvaluatedDate(now.toISOString().slice(0, 10));
    setModalOpen(true);
  };

  const openEdit = (rc: ReportCard) => {
    setEditing(rc);
    setMemberId(rc.memberId);
    const matchedYear = parseInt(rc.periodStart.slice(0, 4), 10);
    if (Number.isFinite(matchedYear)) setYear(matchedYear);
    const month = parseInt(rc.periodStart.slice(5, 7), 10);
    if (month >= 1 && month <= 3) setQuarter(1);
    else if (month >= 4 && month <= 6) setQuarter(2);
    else if (month >= 7 && month <= 9) setQuarter(3);
    else setQuarter(4);
    setRatings({ ...rc.ratings });
    setPb50m({ ...rc.pb50m });
    setCoachNotes(rc.coachNotes);
    setNextTargets(rc.nextTargets);
    setEvaluatedDate(rc.evaluatedDate);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMember) return;
    setBusy(true);
    setFeedback(null);
    try {
      await saveReportCard(
        {
          memberId: selectedMember.id,
          memberCode: selectedMember.memberCode,
          memberName: selectedMember.fullName,
          programLevel: selectedMember.programLevel,
          period: qRange.label,
          periodStart: qRange.start,
          periodEnd: qRange.end,
          attendancePresent: autoAttendance.present,
          attendanceTotal: autoAttendance.total,
          ratings,
          pb50m,
          coachNotes,
          nextTargets,
          coachName: coachDisplayName || selectedMember.coachName || 'Pelatih BASC',
          evaluatedDate,
        },
        editing?.id
      );
      setModalOpen(false);
      setFeedback(
        editing
          ? `Rapot ${selectedMember.fullName} periode ${qRange.label} berhasil diperbarui.`
          : `Rapot ${selectedMember.fullName} periode ${qRange.label} berhasil disimpan.`
      );
      await onRefreshData();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Gagal menyimpan rapot.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Rapot Perkembangan (3 Bulan)</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Penilaian bintang 1–5 tanpa ranking, kehadiran otomatis dari absensi, dan perbandingan PB 50m (opsional untuk Pemula).
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          disabled={members.length === 0}
          className={primaryBtnClass}
        >
          <Plus className="w-4 h-4" />
          Buat Rapot 3 Bulan
        </button>
      </div>

      {feedback && (
        <div className="no-print p-3 bg-sky-50 border border-sky-200 rounded-lg text-xs font-medium text-sky-900">
          {feedback}
        </div>
      )}

      {previewReport ? (
        <div className="space-y-4">
          <div className="no-print flex items-center justify-between">
            <button
              type="button"
              onClick={() => setPreviewReport(null)}
              className={secondaryBtnClass}
            >
              ← Kembali ke Daftar Rapot
            </button>
          </div>
          <div className="print-area">
            <ReportCardSheet
              report={{
                ...previewReport,
                ...(() => {
                  const id = resolveMemberIdentity(memberMap, previewReport);
                  return {
                    memberCode: id.memberCode,
                    memberName: id.memberName,
                    programLevel: id.programLevel,
                  };
                })(),
              }}
            />
          </div>
        </div>
      ) : reportCards.length === 0 ? (
        <EmptyState
          icon={<Award className="w-5 h-5" />}
          title="Belum Ada Rapot 3 Bulan"
          description="Buat rapot pertama untuk anak. Jumlah kehadiran akan dihitung otomatis dari catatan absensi harian."
          action={
            <button type="button" onClick={openCreate} disabled={members.length === 0} className={primaryBtnClass}>
              <Plus className="w-4 h-4" />
              Buat Rapot Pertama
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {reportCards.map((rc) => {
            const id = resolveMemberIdentity(memberMap, rc);
            const pct =
              rc.attendanceTotal > 0
                ? Math.round((rc.attendancePresent / rc.attendanceTotal) * 100)
                : 0;
            return (
              <div
                key={rc.id}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs text-slate-500">
                      <span className="font-mono">{id.memberCode}</span> ·{' '}
                      <span className={`font-semibold ${levelTextColor(id.programLevel)}`}>
                        {id.programLevel}
                      </span>
                    </p>
                    <h3 className="text-base font-bold text-slate-900 mt-0.5">{id.memberName}</h3>
                    <p className="text-xs text-sky-700 font-medium">
                      Periode {rc.period} · Hadir {rc.attendancePresent}/{rc.attendanceTotal} ({pct}%)
                    </p>
                  </div>
                  <span className="text-[11px] text-slate-400 whitespace-nowrap">
                    {formatDateID(rc.evaluatedDate)}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-slate-600">
                  {REPORT_RATING_FIELDS.slice(0, 4).map(({ key, label }) => (
                    <div key={key} className="flex items-center justify-between">
                      <span className="truncate">{label}</span>
                      <span className="inline-flex items-center gap-0.5 font-mono text-amber-600 font-bold">
                        {rc.ratings[key]}
                        <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                      </span>
                    </div>
                  ))}
                </div>

                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewReport(rc)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-800 bg-sky-50 hover:bg-sky-100 rounded-lg cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Lihat &amp; Cetak PDF
                  </button>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(rc)}
                      title="Edit Rapot"
                      className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    {!isCoachOnly && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (!confirm(`Hapus rapot ${id.memberName} (${rc.period})?`)) return;
                          await deleteReportCard(rc.id);
                          await onRefreshData();
                        }}
                        title="Hapus Rapot"
                        className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-md cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Form Rapot 3 Bulan */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Rapot 3 Bulan' : 'Buat Rapot 3 Bulan Baru'}
        subtitle="Kehadiran terhitung otomatis dari catatan absensi pada periode yang dipilih."
      >
        <form onSubmit={handleSave} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <FieldLabel required>Pilih Anak</FieldLabel>
              <select
                value={memberId}
                disabled={Boolean(editing)}
                onChange={(e) => setMemberId(e.target.value)}
                className={inputClass}
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName} ({m.programLevel})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel required>Tanggal Rapot</FieldLabel>
              <input
                type="date"
                required
                value={evaluatedDate}
                onChange={(e) => setEvaluatedDate(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <FieldLabel required>Periode 3 Bulan</FieldLabel>
              <select
                value={quarter}
                onChange={(e) => setQuarter(Number(e.target.value) as 1 | 2 | 3 | 4)}
                className={inputClass}
              >
                <option value={1}>Jan–Mar</option>
                <option value={2}>Apr–Jun</option>
                <option value={3}>Jul–Sep</option>
                <option value={4}>Okt–Des</option>
              </select>
            </div>
            <div>
              <FieldLabel required>Tahun</FieldLabel>
              <input
                type="number"
                min={2024}
                max={2035}
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                className={`${inputClass} font-mono`}
              />
            </div>
            <div className="p-2.5 bg-sky-50 border border-sky-200 rounded-lg text-xs">
              <p className="text-sky-700 font-medium">Kehadiran Otomatis</p>
              <p className="font-mono font-bold text-sky-900">
                {autoAttendance.present} / {autoAttendance.total} sesi
              </p>
            </div>
          </div>

          {/* Bintang 1-5 */}
          <div className="space-y-2.5">
            <p className="text-xs font-bold text-slate-800">Penilaian Bintang (1–5)</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {REPORT_RATING_FIELDS.map(({ key, label }) => (
                <div
                  key={key}
                  className="flex items-center justify-between gap-2 px-3 py-2 border border-slate-200 rounded-lg bg-slate-50/40"
                >
                  <span className="text-xs font-medium text-slate-800">{label}</span>
                  <div className="flex items-center gap-0.5">
                    {[1, 2, 3, 4, 5].map((starVal) => (
                      <button
                        key={starVal}
                        type="button"
                        onClick={() =>
                          setRatings((prev) => ({ ...prev, [key]: starVal }))
                        }
                        className="p-0.5 cursor-pointer"
                        aria-label={`${label} ${starVal} bintang`}
                      >
                        <Star
                          className={`w-5 h-5 ${
                            starVal <= ratings[key]
                              ? 'fill-amber-400 text-amber-400'
                              : 'fill-slate-100 text-slate-300'
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* PB 50m (Optional) */}
          <div className="space-y-2.5">
            <p className="text-xs font-bold text-slate-800">
              PB 50m Sekarang &amp; Sebelumnya{' '}
              <span className="font-normal text-slate-500">(opsional, boleh kosong untuk Pemula)</span>
            </p>
            <div className="space-y-2">
              {([
                ['50m Bebas', 'freestylePrev', 'freestyleCurr'],
                ['50m Dada', 'breaststrokePrev', 'breaststrokeCurr'],
                ['50m Punggung', 'backstrokePrev', 'backstrokeCurr'],
                ['50m Kupu', 'butterflyPrev', 'butterflyCurr'],
              ] as const).map(([label, prevKey, currKey]) => {
                const diff = getPbDiffInfo(pb50m[prevKey], pb50m[currKey]);
                return (
                  <div
                    key={label}
                    className="grid grid-cols-12 gap-2 items-center text-xs"
                  >
                    <span className="col-span-4 sm:col-span-3 font-medium text-slate-700">
                      {label}
                    </span>
                    <input
                      type="text"
                      placeholder="Sblm (00:42.50)"
                      value={pb50m[prevKey]}
                      onChange={(e) =>
                        setPb50m((p) => ({ ...p, [prevKey]: e.target.value }))
                      }
                      className="col-span-4 sm:col-span-3 px-2.5 py-1.5 font-mono text-xs bg-white border border-slate-200 rounded-lg"
                    />
                    <input
                      type="text"
                      placeholder="Skrg (00:40.20)"
                      value={pb50m[currKey]}
                      onChange={(e) =>
                        setPb50m((p) => ({ ...p, [currKey]: e.target.value }))
                      }
                      className="col-span-4 sm:col-span-3 px-2.5 py-1.5 font-mono text-xs bg-white border border-slate-200 rounded-lg"
                    />
                    <span
                      className={`col-span-12 sm:col-span-3 text-right font-mono font-semibold ${
                        diff?.faster
                          ? 'text-emerald-700'
                          : diff?.slower
                            ? 'text-amber-700'
                            : 'text-slate-400'
                      }`}
                    >
                      {diff ? diff.text : '-'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <FieldLabel>Catatan Pelatih</FieldLabel>
              <textarea
                rows={3}
                value={coachNotes}
                onChange={(e) => setCoachNotes(e.target.value)}
                className={inputClass}
                placeholder="Perkembangan teknik, sikap latihan..."
              />
            </div>
            <div>
              <FieldLabel>Target 3 Bulan Berikutnya</FieldLabel>
              <textarea
                rows={3}
                value={nextTargets}
                onChange={(e) => setNextTargets(e.target.value)}
                className={inputClass}
                placeholder="Target utama periode berikutnya..."
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={secondaryBtnClass}>
              Batal
            </button>
            <button type="submit" disabled={busy} className={primaryBtnClass}>
              {busy ? 'Menyimpan...' : 'Simpan Rapot'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
