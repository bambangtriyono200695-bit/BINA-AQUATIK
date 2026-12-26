import React, { useMemo, useState } from 'react';
import { ArrowUpRight, ClipboardCheck, Plus, Trash2 } from 'lucide-react';
import {
  buildMemberMap,
  formatDateID,
  getNextLevel,
  RECOMMENDATIONS,
  resolveMemberIdentity,
  type Evaluation,
  type Member,
  type RecommendationType,
} from '../types/club';
import {
  deleteEvaluation,
  promoteMemberLevel,
  saveEvaluation,
  syncMemberIdentityAcrossRecords,
} from '../services/clubService';
import {
  EmptyState,
  FieldLabel,
  inputClass,
  levelTextColor,
  Modal,
  primaryBtnClass,
  secondaryBtnClass,
  statusTextColor,
} from './UI';

interface EvaluationsViewProps {
  members: Member[];
  evaluations: Evaluation[];
  isCoachOnly?: boolean;
  coachDisplayName?: string;
  onRefreshData: () => Promise<void>;
}

export function EvaluationsView({
  members,
  evaluations,
  isCoachOnly = false,
  coachDisplayName,
  onRefreshData,
}: EvaluationsViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [memberId, setMemberId] = useState(members[0]?.id || '');
  const [period, setPeriod] = useState('Evaluasi Akhir Q4 2026');
  const [techniqueScore, setTechniqueScore] = useState(80);
  const [enduranceScore, setEnduranceScore] = useState(75);
  const [breathingScore, setBreathingScore] = useState(82);
  const [disciplineScore, setDisciplineScore] = useState(90);
  const [startTurnScore, setStartTurnScore] = useState(70);
  const [recommendation, setRecommendation] = useState<RecommendationType>('Lanjutkan Level Saat Ini');
  const [coachNotes, setCoachNotes] = useState('');
  const [evaluatedDate, setEvaluatedDate] = useState(new Date().toISOString().slice(0, 10));
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const memberMap = useMemo(() => buildMemberMap(members), [members]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const member = members.find((m) => m.id === memberId);
    if (!member) return;
    setBusy(true);
    try {
      await saveEvaluation({
        memberId: member.id,
        memberCode: member.memberCode,
        memberName: member.fullName,
        programLevel: member.programLevel,
        period,
        techniqueScore,
        enduranceScore,
        breathingScore,
        disciplineScore,
        startTurnScore,
        recommendation,
        coachNotes,
        coachName: coachDisplayName || member.coachName,
        evaluatedDate,
      });
      setModalOpen(false);
      setCoachNotes('');
      setFeedback(`Rapor evaluasi ${member.fullName} berhasil disimpan.`);
      await onRefreshData();
    } finally {
      setBusy(false);
    }
  };

  const handlePromote = async (ev: Evaluation) => {
    const member = members.find((m) => m.id === ev.memberId);
    if (!member) return;
    const next = getNextLevel(member.programLevel);
    if (!next) return;
    await promoteMemberLevel(member.id, next);
    await syncMemberIdentityAcrossRecords(member.id, {
      memberCode: member.memberCode,
      fullName: member.fullName,
      programLevel: next,
    });
    setFeedback(`${member.fullName} dipromosikan ke kelas ${next} dan disinkronkan ke menu lain.`);
    await onRefreshData();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Evaluasi &amp; Kenaikan Kelas</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Buat rapor penilaian berkala dari pelatih untuk menentukan kesiapan naik kelas (Pemula → Reguler → Pra-Atlet → Atlet).
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setMemberId(members[0]?.id || '');
            setModalOpen(true);
          }}
          disabled={members.length === 0}
          className={primaryBtnClass}
        >
          <Plus className="w-4 h-4" />
          Buat Evaluasi
        </button>
      </div>

      {feedback && (
        <div className="p-3 bg-sky-50 border border-sky-200 rounded-lg text-xs font-medium text-sky-900">
          {feedback}
        </div>
      )}

      {evaluations.length === 0 ? (
        <EmptyState
          icon={<ClipboardCheck className="w-5 h-5" />}
          title="Belum Ada Evaluasi Pelatih"
          description="Buat rapor pertama agar orang tua dapat melihat penilaian teknik, stamina, napas, disiplin, serta rekomendasi kenaikan kelas."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {evaluations.map((ev) => {
            const avg = Math.round(
              (ev.techniqueScore +
                ev.enduranceScore +
                ev.breathingScore +
                ev.disciplineScore +
                ev.startTurnScore) /
                5
            );
            const id = resolveMemberIdentity(memberMap, ev);
            const member = id.member;
            const nextLvl = member ? getNextLevel(member.programLevel) : null;
            return (
              <div key={ev.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs text-slate-500">
                      <span className="font-mono">{id.memberCode}</span> ·{' '}
                      <span className={`font-semibold ${levelTextColor(id.programLevel)}`}>
                        {id.programLevel}
                      </span>{' '}
                      · {formatDateID(ev.evaluatedDate)}
                    </p>
                    <h3 className="text-base font-bold text-slate-900 mt-0.5">{id.memberName}</h3>
                    <p className="text-xs text-slate-500">{ev.period} · {ev.coachName}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-lg font-mono font-bold text-slate-900 tabular-nums">{avg}/100</p>
                    <p className={`text-xs font-semibold ${statusTextColor(ev.recommendation)}`}>
                      {ev.recommendation}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-5 gap-2 text-center">
                  {[
                    ['Teknik', ev.techniqueScore],
                    ['Stamina', ev.enduranceScore],
                    ['Napas', ev.breathingScore],
                    ['Disiplin', ev.disciplineScore],
                    ['Start/Turn', ev.startTurnScore],
                  ].map(([lbl, val]) => (
                    <div key={String(lbl)} className="bg-slate-50 rounded-lg py-2 px-1">
                      <p className="text-[11px] text-slate-500">{lbl}</p>
                      <p className="text-sm font-mono font-bold text-slate-900 tabular-nums mt-0.5">{val}</p>
                    </div>
                  ))}
                </div>

                {ev.coachNotes && (
                  <p className="text-xs text-slate-600 leading-relaxed bg-slate-50/60 p-3 rounded-lg">
                    {ev.coachNotes}
                  </p>
                )}

                {!isCoachOnly && (
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    {ev.recommendation === 'Siap Naik Kelas' && nextLvl ? (
                      <button
                        type="button"
                        onClick={() => handlePromote(ev)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                      >
                        <ArrowUpRight className="w-3.5 h-3.5" />
                        Promosikan ke {nextLvl}
                      </button>
                    ) : (
                      <span />
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        if (!confirm(`Hapus rapor ${id.memberName}?`)) return;
                        await deleteEvaluation(ev.id);
                        await onRefreshData();
                      }}
                      className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-md cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Tambah Evaluasi */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Buat Rapor Evaluasi Pelatih"
        subtitle="Rapor akan langsung tampil di Portal Orang Tua pada tab Evaluasi Pelatih."
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel required>Perenang</FieldLabel>
              <select value={memberId} onChange={(e) => setMemberId(e.target.value)} className={inputClass}>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.memberCode} — {m.fullName} ({m.programLevel})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel required>Periode Evaluasi</FieldLabel>
              <input
                type="text"
                required
                value={period}
                onChange={(e) => setPeriod(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {[
              ['Teknik', techniqueScore, setTechniqueScore],
              ['Stamina', enduranceScore, setEnduranceScore],
              ['Napas', breathingScore, setBreathingScore],
              ['Disiplin', disciplineScore, setDisciplineScore],
              ['Start/Turn', startTurnScore, setStartTurnScore],
            ].map(([label, val, setter]) => (
              <div key={String(label)}>
                <FieldLabel>{label as string}</FieldLabel>
                <input
                  type="number"
                  min={0}
                  max={100}
                  required
                  value={val as number}
                  onChange={(e) => (setter as React.Dispatch<React.SetStateAction<number>>)(Number(e.target.value))}
                  className={`${inputClass} font-mono text-center`}
                />
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel required>Rekomendasi</FieldLabel>
              <select
                value={recommendation}
                onChange={(e) => setRecommendation(e.target.value as RecommendationType)}
                className={inputClass}
              >
                {RECOMMENDATIONS.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel required>Tanggal Evaluasi</FieldLabel>
              <input
                type="date"
                required
                value={evaluatedDate}
                onChange={(e) => setEvaluatedDate(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <FieldLabel>Catatan &amp; Arahan Pelatih</FieldLabel>
            <textarea
              rows={3}
              value={coachNotes}
              onChange={(e) => setCoachNotes(e.target.value)}
              className={inputClass}
              placeholder="Tuliskan perkembangan, kekuatan utama, serta target latihan berikutnya..."
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={secondaryBtnClass}>
              Batal
            </button>
            <button type="submit" disabled={busy} className={primaryBtnClass}>
              {busy ? 'Menyimpan...' : 'Simpan Evaluasi'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
