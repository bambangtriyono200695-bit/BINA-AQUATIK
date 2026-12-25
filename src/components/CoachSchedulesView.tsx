import React, { useMemo, useRef, useState } from 'react';
import { Calendar, Camera, Upload } from 'lucide-react';
import {
  isSafeImageSrc,
  type Coach,
  type Schedule,
} from '../types/club';
import { formatFriendlyError, updateCoachPhoto } from '../services/clubService';
import { compressImageFile } from '../utils/imageUpload';
import { EmptyState, primaryBtnClass, secondaryBtnClass } from './UI';

interface CoachSchedulesViewProps {
  schedules: Schedule[];
  coaches?: Coach[];
  coachName?: string;
  onRefreshData?: () => Promise<void>;
}

export function CoachSchedulesView({
  schedules,
  coaches = [],
  coachName = '',
  onRefreshData,
}: CoachSchedulesViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedCoachId, setSelectedCoachId] = useState<string>('');
  const [previewPhoto, setPreviewPhoto] = useState<string | null>(null);
  const [photoSizeKb, setPhotoSizeKb] = useState<number | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const matchedCoach = useMemo(() => {
    if (coaches.length === 0) return null;
    if (selectedCoachId) {
      return coaches.find((c) => c.id === selectedCoachId) || null;
    }
    const clean = coachName.trim().toLowerCase().replace(/^coach\s+/i, '');
    if (clean) {
      const match = coaches.find((c) => {
        const cn = c.name.trim().toLowerCase().replace(/^coach\s+/i, '');
        return cn === clean || cn.includes(clean) || clean.includes(cn);
      });
      if (match) return match;
    }
    return null;
  }, [coaches, coachName, selectedCoachId]);

  const activePhotoSrc =
    previewPhoto !== null
      ? previewPhoto
      : matchedCoach?.photoUrl && isSafeImageSrc(matchedCoach.photoUrl)
        ? matchedCoach.photoUrl
        : '';

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFeedback(null);
    setCompressing(true);
    try {
      const compressed = await compressImageFile(file, {
        maxDim: 360,
        maxChars: 180000,
      });
      setPreviewPhoto(compressed.dataUrl);
      setPhotoSizeKb(compressed.sizeKb);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal memproses foto.',
      });
    } finally {
      setCompressing(false);
    }
  };

  const handleSavePhoto = async () => {
    if (!matchedCoach || previewPhoto === null) return;
    setSaving(true);
    setFeedback(null);
    try {
      await updateCoachPhoto(matchedCoach.id, previewPhoto);
      setPreviewPhoto(null);
      setPhotoSizeKb(null);
      setFeedback({
        type: 'success',
        text: `Foto profil ${matchedCoach.name} berhasil disimpan dan tampil di halaman utama.`,
      });
      if (onRefreshData) await onRefreshData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: formatFriendlyError(err, 'Gagal menyimpan foto profil'),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Jadwal Latihan</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Daftar jadwal latihan mingguan Bina Aquatik SC (akses lihat untuk pelatih).
        </p>
      </div>

      {/* Coach Profile Photo Upload */}
      {coaches.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              {activePhotoSrc ? (
                <img
                  src={activePhotoSrc}
                  alt={matchedCoach?.name || 'Foto Pelatih'}
                  referrerPolicy="no-referrer"
                  className="w-16 h-16 rounded-full object-cover border border-slate-200 shrink-0"
                />
              ) : (
                <div className="w-16 h-16 rounded-full bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
                  <Camera className="w-6 h-6" />
                </div>
              )}
              <div className="min-w-0">
                <p className="text-xs font-semibold text-sky-700">Foto Profil Pelatih</p>
                <h2 className="text-base font-bold text-slate-900 truncate">
                  {matchedCoach ? matchedCoach.name : 'Pilih Profil Anda'}
                </h2>
                <p className="text-xs text-slate-500">
                  Foto otomatis dikompres agar ringan &amp; langsung tampil di daftar coach beranda.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {coaches.length > 1 && !matchedCoach && (
                <select
                  value={selectedCoachId}
                  onChange={(e) => {
                    setSelectedCoachId(e.target.value);
                    setPreviewPhoto(null);
                    setPhotoSizeKb(null);
                  }}
                  className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
                >
                  <option value="">Pilih nama coach...</option>
                  {coaches.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFileChange}
                className="hidden"
              />
              {matchedCoach && (
                <button
                  type="button"
                  disabled={compressing || saving}
                  onClick={() => fileInputRef.current?.click()}
                  className={secondaryBtnClass}
                >
                  <Upload className="w-4 h-4" />
                  {compressing ? 'Mengompres...' : 'Upload Foto'}
                </button>
              )}
              {matchedCoach && previewPhoto !== null && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSavePhoto}
                  className={primaryBtnClass}
                >
                  {saving ? 'Menyimpan...' : 'Simpan Foto'}
                </button>
              )}
            </div>
          </div>

          {photoSizeKb !== null && (
            <p className="text-[11px] text-emerald-700 font-medium">
              Pratinjau siap disimpan (terkompres ringan: ~{photoSizeKb} KB).
            </p>
          )}
          {feedback && (
            <div
              className={`p-3 rounded-lg border text-xs font-medium ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              {feedback.text}
            </div>
          )}
        </section>
      )}

      {schedules.length === 0 ? (
        <EmptyState
          icon={<Calendar className="w-5 h-5" />}
          title="Belum Ada Jadwal Latihan"
          description="Admin Bina Aquatik SC belum menambahkan jadwal latihan kolam."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {schedules.map((s) => (
            <div
              key={s.id}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5"
            >
              <p className="text-xs font-semibold text-sky-700">{s.programLevel}</p>
              <h3 className="text-base font-bold text-slate-900">{s.title}</h3>
              <p className="text-sm text-slate-700 tabular-nums">
                {s.dayOfWeek} · {s.startTime}–{s.endTime}
              </p>
              <p className="text-xs text-slate-500">
                {s.poolLocation} ({s.laneInfo}) · {s.coachName}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
