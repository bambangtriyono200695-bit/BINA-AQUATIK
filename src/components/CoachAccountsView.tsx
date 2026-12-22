import React, { useState } from 'react';
import { Pencil, Plus, ShieldCheck, Trash2, UserCheck } from 'lucide-react';
import {
  DEFAULT_HONOR_RATES,
  formatRupiah,
  getHonorSchemeForLevel,
  PROGRAM_LEVELS,
  type CoachAccount,
  type ProgramLevel,
} from '../types/club';
import {
  addCoachAccount,
  deleteCoachAccount,
  updateCoachAccount,
} from '../services/clubService';
import {
  EmptyState,
  FieldLabel,
  inputClass,
  levelTextColor,
  Modal,
  primaryBtnClass,
  secondaryBtnClass,
} from './UI';

interface CoachAccountsViewProps {
  coachAccounts: CoachAccount[];
  adminEmail: string;
  onRefreshData: () => Promise<void>;
}

const EMAIL_REGEX = /^[a-z0-9._\-+]+@[a-z0-9.\-]+\.[a-z]{2,}$/;

export function CoachAccountsView({
  coachAccounts,
  adminEmail,
  onRefreshData,
}: CoachAccountsViewProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [assignedLevels, setAssignedLevels] = useState<ProgramLevel[]>([]);
  const [honorRates, setHonorRates] = useState<Partial<Record<ProgramLevel, number>>>({});
  const [busy, setBusy] = useState(false);
  const [deletingEmail, setDeletingEmail] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  // Edit existing coach modal
  const [editingAccount, setEditingAccount] = useState<CoachAccount | null>(null);
  const [editName, setEditName] = useState('');
  const [editLevels, setEditLevels] = useState<ProgramLevel[]>([]);
  const [editRates, setEditRates] = useState<Partial<Record<ProgramLevel, number>>>({});
  const [editBusy, setEditBusy] = useState(false);

  const toggleLevel = (
    current: ProgramLevel[],
    level: ProgramLevel,
    setter: (next: ProgramLevel[]) => void,
    rates: Partial<Record<ProgramLevel, number>>,
    rateSetter: (next: Partial<Record<ProgramLevel, number>>) => void
  ) => {
    if (current.includes(level)) {
      setter(current.filter((l) => l !== level));
    } else {
      setter([...current, level]);
      if (rates[level] === undefined) {
        rateSetter({ ...rates, [level]: DEFAULT_HONOR_RATES[level] ?? 0 });
      }
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (cleanName.length < 2) {
      setFeedback({ type: 'error', message: 'Nama pelatih minimal 2 karakter.' });
      return;
    }
    if (!EMAIL_REGEX.test(cleanEmail)) {
      setFeedback({
        type: 'error',
        message: 'Format email tidak valid. Masukkan alamat email Gmail pelatih yang benar.',
      });
      return;
    }
    if (coachAccounts.some((c) => c.email.toLowerCase() === cleanEmail)) {
      setFeedback({
        type: 'error',
        message: `Email ${cleanEmail} sudah terdaftar sebagai pelatih.`,
      });
      return;
    }

    const filteredRates: Partial<Record<ProgramLevel, number>> = {};
    for (const lvl of assignedLevels) {
      filteredRates[lvl] = Math.max(0, Number(honorRates[lvl]) || 0);
    }

    setBusy(true);
    setFeedback(null);
    try {
      await addCoachAccount({
        email: cleanEmail,
        name: cleanName,
        assignedLevels,
        honorRates: filteredRates,
        addedBy: adminEmail || 'Admin Bina Aquatik SC',
      });
      setName('');
      setEmail('');
      setAssignedLevels([]);
      setHonorRates({});
      setFeedback({
        type: 'success',
        message: `Akses pelatih untuk ${cleanName} (${cleanEmail}) berhasil ditambahkan.`,
      });
      await onRefreshData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal menambahkan akun pelatih.',
      });
    } finally {
      setBusy(false);
    }
  };

  const openEditModal = (account: CoachAccount) => {
    setEditingAccount(account);
    setEditName(account.name);
    setEditLevels(account.assignedLevels ? [...account.assignedLevels] : []);
    setEditRates(account.honorRates ? { ...account.honorRates } : {});
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAccount) return;
    const cleanName = editName.trim();
    if (cleanName.length < 2) {
      setFeedback({ type: 'error', message: 'Nama pelatih minimal 2 karakter.' });
      return;
    }
    const filteredRates: Partial<Record<ProgramLevel, number>> = {};
    for (const lvl of editLevels) {
      filteredRates[lvl] = Math.max(0, Number(editRates[lvl]) || 0);
    }

    setEditBusy(true);
    setFeedback(null);
    try {
      await updateCoachAccount(editingAccount.email, {
        name: cleanName,
        assignedLevels: editLevels,
        honorRates: filteredRates,
        addedBy: adminEmail || editingAccount.addedBy || 'Admin Bina Aquatik SC',
      });
      setEditingAccount(null);
      setFeedback({
        type: 'success',
        message: `Pengaturan kelas & tarif honor untuk ${cleanName} berhasil disimpan.`,
      });
      await onRefreshData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal memperbarui akun pelatih.',
      });
    } finally {
      setEditBusy(false);
    }
  };

  const handleDelete = async (account: CoachAccount) => {
    if (
      !confirm(
        `Hapus akses pelatih untuk ${account.name} (${account.email})? Akun ini tidak akan bisa mengakses menu pelatih lagi.`
      )
    ) {
      return;
    }
    setDeletingEmail(account.email);
    setFeedback(null);
    try {
      await deleteCoachAccount(account.email);
      setFeedback({
        type: 'success',
        message: `Akses pelatih untuk ${account.name} (${account.email}) telah dihapus.`,
      });
      await onRefreshData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal menghapus akses pelatih.',
      });
    } finally {
      setDeletingEmail(null);
    }
  };

  const formatCreatedAt = (account: CoachAccount): string => {
    const ts = account.createdAt;
    if (!ts || typeof ts.toDate !== 'function') return '-';
    return ts.toDate().toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  };

  const renderLevelRatePicker = (
    selected: ProgramLevel[],
    rates: Partial<Record<ProgramLevel, number>>,
    onToggle: (lvl: ProgramLevel) => void,
    onRateChange: (lvl: ProgramLevel, val: number) => void
  ) => (
    <div className="space-y-2.5">
      <FieldLabel>Kelas yang Dipegang &amp; Tarif Honor (Rp)</FieldLabel>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {PROGRAM_LEVELS.map((lvl) => {
          const checked = selected.includes(lvl);
          const scheme = getHonorSchemeForLevel(lvl);
          const isPerAthlete = scheme === 'per_atlet';
          const stdRate = DEFAULT_HONOR_RATES[lvl] ?? 0;
          return (
            <div
              key={lvl}
              className={`border rounded-xl p-3 space-y-2 transition-colors ${
                checked ? 'border-sky-300 bg-sky-50/60' : 'border-slate-200 bg-white'
              }`}
            >
              <label className="flex items-center justify-between gap-2 cursor-pointer select-none">
                <span className="flex items-center gap-2 min-w-0">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onToggle(lvl)}
                    className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                  />
                  <span className={`text-xs font-bold truncate ${levelTextColor(lvl)}`}>{lvl}</span>
                </span>
                <span
                  className={`text-[10px] font-semibold px-1.5 py-0.5 rounded whitespace-nowrap shrink-0 ${
                    isPerAthlete ? 'bg-teal-50 text-teal-700' : 'bg-indigo-50 text-indigo-700'
                  }`}
                >
                  {isPerAthlete ? 'Per atlet' : 'Flat/sesi'}
                </span>
              </label>
              {checked ? (
                <div>
                  <input
                    type="number"
                    min={0}
                    step={5000}
                    value={rates[lvl] ?? ''}
                    onChange={(e) => onRateChange(lvl, Math.max(0, Number(e.target.value) || 0))}
                    placeholder={stdRate ? `Standar ${stdRate}` : 'Nominal tarif Rp'}
                    className={`${inputClass} py-1.5 text-xs font-mono`}
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    {formatRupiah(rates[lvl] ?? 0)} {isPerAthlete ? '/ atlet hadir' : '/ sesi'}
                  </p>
                </div>
              ) : (
                stdRate > 0 && (
                  <p className="text-[10px] text-slate-400 font-mono">
                    Standar: {formatRupiah(stdRate)} {isPerAthlete ? '/ atlet' : '/ sesi'}
                  </p>
                )
              )}
            </div>
          );
        })}
      </div>
      <p className="text-[11px] text-slate-500">
        Tarif standar otomatis terisi saat kelas dipilih (Reguler Rp35.000/atlet, Privat Rp70.000/atlet, Privat Istimewa Rp100.000/atlet, Atlet &amp; Pra-Atlet Rp50.000/sesi gabungan = 1x). Admin tetap bebas mengubah nominalnya.
      </p>
    </div>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Akun Pelatih &amp; Tarif Honor</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Daftarkan email Gmail pelatih, tentukan kelas yang dipegang, serta atur tarif honor per sesi untuk masing-masing kelas.
        </p>
      </div>

      {feedback && (
        <div
          className={`p-3 border rounded-lg text-xs font-medium ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.message}
        </div>
      )}

      {/* Add Coach Account Form */}
      <form
        onSubmit={handleAdd}
        className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5"
      >
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-sky-700" />
          <h2 className="text-base font-bold text-slate-900">Tambah Akses Pelatih</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <FieldLabel required>Nama Pelatih</FieldLabel>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Coach Budi Santoso"
              className={inputClass}
            />
          </div>
          <div>
            <FieldLabel required>Email Gmail Pelatih</FieldLabel>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="pelatih@gmail.com"
              className={inputClass}
            />
          </div>
        </div>

        {renderLevelRatePicker(
          assignedLevels,
          honorRates,
          (lvl) => toggleLevel(assignedLevels, lvl, setAssignedLevels, honorRates, setHonorRates),
          (lvl, val) => setHonorRates((prev) => ({ ...prev, [lvl]: val }))
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <p className="text-xs text-slate-500">
            Pelatih login memakai tombol <strong>Login Pelatih</strong> dengan akun Google terdaftar. Admin dapat mengubah kelas, tarif, atau mencabut akses kapan saja.
          </p>
          <button
            type="submit"
            disabled={busy}
            className={`${primaryBtnClass} shrink-0`}
          >
            <Plus className="w-4 h-4" />
            {busy ? 'Menyimpan...' : 'Tambah Pelatih'}
          </button>
        </div>
      </form>

      {/* List of Registered Coach Accounts */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">
            Daftar Pelatih Terdaftar
          </h2>
          <span className="text-xs text-slate-500 tabular-nums">
            {coachAccounts.length} akun
          </span>
        </div>

        {coachAccounts.length === 0 ? (
          <EmptyState
            icon={<UserCheck className="w-5 h-5" />}
            title="Belum Ada Akun Pelatih"
            description="Tambahkan email Gmail, kelas yang dipegang, dan tarif honor per sesi agar pelatih dapat mengisi absensi serta rapot."
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="text-left font-semibold px-4 py-3">Pelatih</th>
                    <th className="text-left font-semibold px-4 py-3">Kelas &amp; Tarif Honor / Sesi</th>
                    <th className="text-left font-semibold px-4 py-3">Ditambahkan</th>
                    <th className="text-right font-semibold px-4 py-3">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {coachAccounts.map((acc) => {
                    const levels = acc.assignedLevels || [];
                    return (
                      <tr key={acc.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{acc.name}</p>
                          <p className="text-xs font-mono text-slate-500 mt-0.5">{acc.email}</p>
                        </td>
                        <td className="px-4 py-3">
                          {levels.length === 0 ? (
                            <span className="text-xs text-amber-700 bg-amber-50 border border-amber-200 px-2 py-1 rounded-md inline-block">
                              Belum diatur — klik Atur
                            </span>
                          ) : (
                            <div className="flex flex-wrap gap-1.5">
                              {levels.map((lvl) => (
                                <span
                                  key={lvl}
                                  className="text-[11px] bg-sky-50 border border-sky-200 text-slate-800 px-2 py-0.5 rounded-md font-medium whitespace-nowrap"
                                >
                                  <span className={`font-bold ${levelTextColor(lvl)}`}>{lvl}</span>
                                  {' · '}
                                  <span className="font-mono">
                                    {formatRupiah(acc.honorRates?.[lvl] ?? 0)}
                                  </span>
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                          {formatCreatedAt(acc)}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(acc)}
                              title="Atur Kelas & Tarif Honor"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-sky-700 bg-sky-50 hover:bg-sky-100 rounded-md transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              Atur
                            </button>
                            <button
                              type="button"
                              disabled={deletingEmail === acc.email}
                              onClick={() => handleDelete(acc)}
                              title="Hapus Akses Pelatih"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 disabled:opacity-50 rounded-md transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Hapus
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Edit Coach Modal */}
      <Modal
        open={Boolean(editingAccount)}
        onClose={() => setEditingAccount(null)}
        title="Atur Kelas & Tarif Honor Pelatih"
        subtitle={editingAccount ? editingAccount.email : ''}
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div>
            <FieldLabel required>Nama Pelatih</FieldLabel>
            <input
              type="text"
              required
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className={inputClass}
            />
          </div>

          {renderLevelRatePicker(
            editLevels,
            editRates,
            (lvl) => toggleLevel(editLevels, lvl, setEditLevels, editRates, setEditRates),
            (lvl, val) => setEditRates((prev) => ({ ...prev, [lvl]: val }))
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditingAccount(null)}
              className={secondaryBtnClass}
            >
              Batal
            </button>
            <button type="submit" disabled={editBusy} className={primaryBtnClass}>
              {editBusy ? 'Menyimpan...' : 'Simpan Pengaturan'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

