import React, { useMemo, useState } from 'react';
import {
  Award,
  Calendar,
  ChevronRight,
  Clock,
  CreditCard,
  ExternalLink,
  MapPin,
  Megaphone,
  Printer,
  Search,
  Send,
  Timer,
  Trophy,
  UserPlus,
  Waves,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  buildMemberMap,
  CLUB_IMAGES,
  formatDateID,
  formatMsToSwimTime,
  formatRupiah,
  getAgeGroup,
  getGraceEndDate,
  isSafeHttpUrl,
  isSafeImageSrc,
  PRESTASI_IMAGES,
  PROGRAM_LEVELS,
  resolveMemberIdentity,
  type Announcement,
  type Attendance,
  type ClubMeta,
  type Coach,
  type Evaluation,
  type FeePackage,
  type GalleryVideo,
  type Invoice,
  type Member,
  type PbRecord,
  type ProgramLevel,
  type RegistrationType,
  type ReportCard,
  type Schedule,
  type SwimEvent,
} from '../types/club';
import {
  parentConfirmInvoicePayment,
  submitRegistration,
} from '../services/clubService';
import { computeMemberSessionSummary } from '../utils/sessionCardExport';
import {
  EmptyState,
  FieldLabel,
  inputClass,
  levelTextColor,
  Modal,
  primaryBtnClass,
  ResilientImage,
  secondaryBtnClass,
  statusTextColor,
} from './UI';
import { ParentSppView } from './ParentSppView';
import { ReportCardSheet } from './ReportCardSheet';

interface ParentPortalProps {
  members: Member[];
  pbRecords: PbRecord[];
  attendance: Attendance[];
  evaluations: Evaluation[];
  reportCards: ReportCard[];
  schedules: Schedule[];
  events: SwimEvent[];
  announcements: Announcement[];
  coaches: Coach[];
  feePackages?: FeePackage[];
  galleryVideos?: GalleryVideo[];
  invoices: Invoice[];
  clubMeta: ClubMeta | null;
  currentUser: {
    uid: string;
    email: string | null;
    displayName: string | null;
    emailVerified: boolean;
  } | null;
  onRequestSignIn: () => void;
  onRefreshData: () => Promise<void>;
}

export function ParentPortalView({
  members,
  pbRecords,
  attendance,
  evaluations,
  reportCards,
  schedules,
  events,
  announcements,
  coaches,
  feePackages = [],
  galleryVideos = [],
  invoices,
  clubMeta,
  currentUser,
  onRequestSignIn,
  onRefreshData,
}: ParentPortalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [levelFilter, setLevelFilter] = useState<'Semua' | ProgramLevel>('Semua');
  const [selectedMemberId, setSelectedMemberId] = useState<string>(members[0]?.id || '');
  const [activeTab, setActiveTab] = useState<'ringkasan' | 'pb' | 'pertemuan' | 'rapot' | 'evaluasi' | 'tagihan'>('ringkasan');
  const [selectedPbEvent, setSelectedPbEvent] = useState<string>('ALL');

  // Online Registration Modal
  const [regModalOpen, setRegModalOpen] = useState(false);
  const [regType, setRegType] = useState<RegistrationType>('Anggota Baru');
  const [regApplicant, setRegApplicant] = useState(currentUser?.displayName || '');
  const [regSwimmer, setRegSwimmer] = useState('');
  const [regCode, setRegCode] = useState('');
  const [regLevel, setRegLevel] = useState<ProgramLevel>('Pemula');
  const [regEvent, setRegEvent] = useState('');
  const [regBirthDate, setRegBirthDate] = useState('');
  const [regAddress, setRegAddress] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regNotes, setRegNotes] = useState('');
  const [regBusy, setRegBusy] = useState(false);
  const [regFeedback, setRegFeedback] = useState<string | null>(null);
  const [regSubmittedSuccess, setRegSubmittedSuccess] = useState(false);

  // Payment Confirmation Modal
  const [payInvoice, setPayInvoice] = useState<Invoice | null>(null);
  const [payMethod, setPayMethod] = useState('Transfer Bank BCA');
  const [payNotes, setPayNotes] = useState('');
  const [payBusy, setPayBusy] = useState(false);

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return members.filter((m) => {
      const matchLevel = levelFilter === 'Semua' || m.programLevel === levelFilter;
      if (!matchLevel) return false;
      if (!q) return true;
      return (
        m.fullName.toLowerCase().includes(q) ||
        m.nickname.toLowerCase().includes(q) ||
        m.memberCode.toLowerCase().includes(q) ||
        m.groupName.toLowerCase().includes(q)
      );
    });
  }, [members, searchQuery, levelFilter]);

  const memberMap = useMemo(() => buildMemberMap(members), [members]);

  const activeMember = useMemo(() => {
    const found = members.find((m) => m.id === selectedMemberId);
    if (found) return found;
    return filteredMembers[0] || members[0] || null;
  }, [members, selectedMemberId, filteredMembers]);

  const memberPbs = useMemo(() => {
    if (!activeMember) return [];
    return pbRecords.filter((p) => p.memberId === activeMember.id);
  }, [pbRecords, activeMember]);

  // Best PB per event+course for the active member
  const bestPbByEvent = useMemo(() => {
    const map = new Map<string, PbRecord>();
    for (const r of memberPbs) {
      const key = `${r.eventName}__${r.course}`;
      const existing = map.get(key);
      if (!existing || r.timeMs < existing.timeMs) {
        map.set(key, r);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.stroke.localeCompare(b.stroke) || a.distance - b.distance);
  }, [memberPbs]);

  const pbEventOptions = useMemo(() => {
    const set = new Set<string>();
    memberPbs.forEach((p) => set.add(`${p.eventName} (${p.course})`));
    return Array.from(set);
  }, [memberPbs]);

  const chartData = useMemo(() => {
    if (!activeMember || memberPbs.length === 0) return [];
    const targetKey = selectedPbEvent === 'ALL' ? pbEventOptions[0] : selectedPbEvent;
    if (!targetKey) return [];
    return memberPbs
      .filter((p) => `${p.eventName} (${p.course})` === targetKey)
      .sort((a, b) => a.meetDate.localeCompare(b.meetDate))
      .map((p) => ({
        date: formatDateID(p.meetDate),
        seconds: Number((p.timeMs / 1000).toFixed(2)),
        timeStr: p.timeStr,
        meetName: p.meetName,
      }));
  }, [activeMember, memberPbs, selectedPbEvent, pbEventOptions]);

  const memberAttendance = useMemo(() => {
    if (!activeMember) return [];
    return attendance.filter((a) => a.memberId === activeMember.id);
  }, [attendance, activeMember]);

  const memberEvaluations = useMemo(() => {
    if (!activeMember) return [];
    return evaluations.filter((e) => e.memberId === activeMember.id);
  }, [evaluations, activeMember]);

  const memberReportCards = useMemo(() => {
    if (!activeMember) return [];
    return reportCards.filter((r) => r.memberId === activeMember.id);
  }, [reportCards, activeMember]);

  const memberSchedules = useMemo(() => {
    if (!activeMember) return schedules;
    return schedules.filter(
      (s) => s.programLevel === activeMember.programLevel || s.programLevel === 'Semua Level'
    );
  }, [schedules, activeMember]);

  const memberInvoices = useMemo(() => {
    if (!activeMember) return [];
    return invoices.filter((i) => i.memberId === activeMember.id);
  }, [invoices, activeMember]);

  const relevantAnnouncements = useMemo(() => {
    if (!activeMember) return announcements.slice(0, 4);
    return announcements
      .filter(
        (a) => a.targetLevel === 'Semua Level' || a.targetLevel === activeMember.programLevel
      )
      .slice(0, 4);
  }, [announcements, activeMember]);

  const schedulesByClass = useMemo(() => {
    const map = new Map<string, Schedule[]>();
    for (const s of schedules) {
      const list = map.get(s.programLevel) || [];
      list.push(s);
      map.set(s.programLevel, list);
    }
    return Array.from(map.entries());
  }, [schedules]);

  const mapsHref = useMemo(() => {
    if (clubMeta?.googleMapsUrl && isSafeHttpUrl(clubMeta.googleMapsUrl)) {
      return clubMeta.googleMapsUrl.trim();
    }
    if (clubMeta?.poolAddress?.trim()) {
      return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(clubMeta.poolAddress.trim())}`;
    }
    return '';
  }, [clubMeta]);

  const openRegistration = (type: RegistrationType, eventTitle = '') => {
    if (!currentUser) {
      onRequestSignIn();
      return;
    }
    setRegType(type);
    setRegApplicant(currentUser.displayName || '');
    setRegSwimmer(type === 'Tautan Wali' && activeMember ? activeMember.fullName : '');
    setRegCode(type === 'Tautan Wali' && activeMember ? activeMember.memberCode : '');
    setRegLevel(activeMember?.programLevel || 'Pemula');
    setRegEvent(eventTitle);
    setRegBirthDate('');
    setRegAddress('');
    setRegNotes('');
    setRegFeedback(null);
    setRegSubmittedSuccess(false);
    setRegModalOpen(true);
  };

  const handleSubmitRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    if (!regApplicant.trim() || !regSwimmer.trim()) {
      setRegFeedback('Mohon lengkapi nama orang tua dan nama anak.');
      return;
    }
    if (regType === 'Anggota Baru') {
      if (!regBirthDate) {
        setRegFeedback('Mohon pilih tanggal lahir anak.');
        return;
      }
      if (!regPhone.trim()) {
        setRegFeedback('Mohon isi nomor WhatsApp.');
        return;
      }
      if (!regAddress.trim()) {
        setRegFeedback('Mohon isi alamat singkat.');
        return;
      }
    }
    setRegBusy(true);
    setRegFeedback(null);
    try {
      await submitRegistration({
        ownerId: currentUser.uid,
        requestType: regType,
        applicantName: regApplicant,
        swimmerName: regSwimmer,
        memberCode: regType === 'Anggota Baru' ? '' : regCode,
        programLevel: regLevel,
        eventTitle: regType === 'Anggota Baru' ? '' : regEvent,
        birthDate: regType === 'Anggota Baru' ? regBirthDate : '',
        address: regType === 'Anggota Baru' ? regAddress : '',
        phone: regPhone,
        email: currentUser.email || '',
        notes: regType === 'Anggota Baru' ? '' : regNotes,
      });
      setRegFeedback('Pendaftaran berhasil terkirim. Menunggu persetujuan admin Bina Aquatik SC.');
      setRegSubmittedSuccess(true);
      setRegSwimmer('');
      setRegBirthDate('');
      setRegAddress('');
      setRegNotes('');
      await onRefreshData();
    } catch (err) {
      setRegFeedback(err instanceof Error ? err.message : 'Gagal mengirim pendaftaran.');
    } finally {
      setRegBusy(false);
    }
  };

  const handleConfirmPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payInvoice) return;
    setPayBusy(true);
    try {
      await parentConfirmInvoicePayment(payInvoice.id, payMethod, payNotes);
      setPayInvoice(null);
      setPayNotes('');
      await onRefreshData();
    } finally {
      setPayBusy(false);
    }
  };

  const activeSessionSummary = activeMember
    ? computeMemberSessionSummary(activeMember, attendance)
    : null;
  const sessionRemaining = activeSessionSummary ? activeSessionSummary.remaining : 0;
  const sessionUsedCount = activeSessionSummary ? activeSessionSummary.usedCount : 0;
  const sessionPercent =
    activeSessionSummary && activeSessionSummary.totalQuota > 0
      ? Math.min(100, Math.round((sessionUsedCount / activeSessionSummary.totalQuota) * 100))
      : 0;

  return (
    <div className="space-y-8 print-area">
      {/* Hero Banner */}
      <section className="no-print grid grid-cols-1 lg:grid-cols-12 gap-0 bg-white border border-slate-200 rounded-xl overflow-hidden items-stretch">
        <div className="lg:col-span-7 p-6 sm:p-8 lg:p-10 flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <p className="text-xs font-semibold tracking-wide text-sky-700">
              Portal Orang Tua &amp; Informasi Online · {clubMeta?.clubName || 'Bina Aquatik SC'}
            </p>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-tight max-w-xl" style={{ textWrap: 'balance' }}>
              {clubMeta?.heroTitle?.trim() || 'Pantau Perkembangan Renang Anak dari Pemula hingga Atlet'}
            </h1>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-xl">
              {clubMeta?.heroDescription?.trim() || 'Akses online setiap saat untuk memeriksa catatan Personal Best (PB) tiap event, sisa pertemuan kelas Pemula, rapor evaluasi pelatih, jadwal kolam, dan kalender kejuaraan.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => openRegistration('Anggota Baru')}
              className={primaryBtnClass}
            >
              <UserPlus className="w-4 h-4" />
              Daftar Anggota Baru
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('tagihan');
                const el = document.getElementById('cek-data-anak');
                el?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-sky-800 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CreditCard className="w-4 h-4" />
              Cek SPP
            </button>
            <button
              type="button"
              onClick={() => {
                const el = document.getElementById('cek-data-anak');
                el?.scrollIntoView({ behavior: 'smooth' });
              }}
              className={secondaryBtnClass}
            >
              <Search className="w-4 h-4" />
              Cari Data Anak
            </button>
          </div>
        </div>
        <div className="lg:col-span-5 relative min-h-[220px] lg:min-h-0">
          <ResilientImage
            src={
              clubMeta?.heroImageUrl && isSafeImageSrc(clubMeta.heroImageUrl)
                ? clubMeta.heroImageUrl
                : CLUB_IMAGES.hero
            }
            alt={clubMeta?.heroTitle?.trim() || 'Kolam latihan Bina Aquatik SC'}
            fallbackTitle="Bina Aquatik SC"
            className="w-full h-full object-cover lg:h-full"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/65 via-transparent to-transparent flex items-end p-5">
            <div className="text-white">
              <p className="text-xs text-sky-200 font-medium">Pembinaan Berjenjang</p>
              <p className="text-sm font-semibold">Pemula · Reguler · Privat · Privat Istimewa · Pra-Atlet · Atlet</p>
            </div>
          </div>
        </div>
      </section>

      {/* Pengumuman Penting di Beranda */}
      {announcements.length > 0 && (
        <section className="no-print bg-sky-50 border border-sky-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-sky-600 text-white flex items-center justify-center shrink-0">
            <Megaphone className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-0 space-y-1">
            <p className="text-[11px] font-semibold text-sky-700">
              Pengumuman Klub · {announcements[0].category} · {formatDateID(announcements[0].publishedDate)}
              {announcements[0].isPinned ? ' · Disematkan' : ''}
            </p>
            <h3 className="text-sm sm:text-base font-bold text-slate-900">
              {announcements[0].title}
            </h3>
            <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
              {announcements[0].content}
            </p>
          </div>
        </section>
      )}

      {/* Prestasi Kami Gallery (3 large clean photos without text captions) */}
      <section className="no-print space-y-4">
        <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
          Prestasi Kami
        </h2>
        <div className="space-y-4">
          <div className="w-full h-[260px] sm:h-[400px] lg:h-[460px] rounded-2xl overflow-hidden bg-sky-50 border border-slate-200">
            <ResilientImage
              src={PRESTASI_IMAGES.utama}
              alt="Prestasi Bina Aquatik SC"
              fallbackTitle="Bina Aquatik SC"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="w-full h-[220px] sm:h-[300px] lg:h-[340px] rounded-2xl overflow-hidden bg-sky-50 border border-slate-200">
              <ResilientImage
                src={PRESTASI_IMAGES.dua}
                alt="Prestasi Bina Aquatik SC"
                fallbackTitle="Bina Aquatik SC"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="w-full h-[220px] sm:h-[300px] lg:h-[340px] rounded-2xl overflow-hidden bg-sky-50 border border-slate-200">
              <ResilientImage
                src={PRESTASI_IMAGES.tiga}
                alt="Prestasi Bina Aquatik SC"
                fallbackTitle="Bina Aquatik SC"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>

        {/* Galeri Video (YouTube / Instagram / TikTok) */}
        {galleryVideos.length > 0 && (
          <div className="pt-4 space-y-3">
            <h3 className="text-lg font-bold text-slate-900">Galeri Video</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {galleryVideos.map((v) => (
                <div key={v.id} className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
                  {v.platform === 'tiktok' ? (
                    <div className="bg-slate-950 flex items-center justify-center py-2">
                      <div className="w-full max-w-[300px] aspect-[9/16] max-h-[520px]">
                        <iframe
                          src={v.embedUrl}
                          title={v.title}
                          className="w-full h-full border-0"
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                          allowFullScreen
                          loading="lazy"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="aspect-video bg-slate-900">
                      <iframe
                        src={v.embedUrl}
                        title={v.title}
                        className="w-full h-full border-0"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                      />
                    </div>
                  )}
                  <div className="px-4 py-3 flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-900 truncate">{v.title}</p>
                    <a
                      href={v.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:underline whitespace-nowrap shrink-0"
                    >
                      Buka <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Program Tier Overview Strip */}
      <section className="no-print grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col sm:flex-row items-stretch">
          <div className="sm:w-44 h-44 sm:h-auto shrink-0">
            <ResilientImage
              src={CLUB_IMAGES.pemula}
              alt="Kelas Pemula Bina Aquatik SC"
              fallbackTitle="Kelas Pemula"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="p-5 flex flex-col justify-center gap-2">
            <p className="text-xs font-semibold text-teal-700">Kelas Pemula, Reguler &amp; Privat</p>
            <h3 className="text-base font-bold text-slate-900">Pantauan Pertemuan Terukur</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Setiap sesi kelas Pemula mencatat nomor pertemuan (mis. 6/8), sisa kuota paket, materi pengenalan air hingga koordinasi 25m, serta catatan langsung dari pelatih.
            </p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col sm:flex-row items-stretch">
          <div className="sm:w-44 h-44 sm:h-auto shrink-0">
            <ResilientImage
              src={CLUB_IMAGES.atlet}
              alt="Kelas Atlet Bina Aquatik SC"
              fallbackTitle="Kelas Atlet"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="p-5 flex flex-col justify-center gap-2">
            <p className="text-xs font-semibold text-indigo-700">Pra-Atlet &amp; Skuad Atlet</p>
            <h3 className="text-base font-bold text-slate-900">Catatan PB &amp; Grafik Prestasi</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Database Personal Best resmi untuk setiap gaya dan nomor lomba (SCM 25m / LCM 50m), dilengkapi grafik penurunan waktu dari time trial ke kejuaraan resmi.
            </p>
          </div>
        </div>
      </section>

      {/* Main Parent Child Lookup & Report Section */}
      <section id="cek-data-anak" className="space-y-5">
        <div className="no-print flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Cek Data &amp; Rapor Perenang</h2>
            <p className="text-sm text-slate-500 mt-0.5">
              Pilih nama anak atau ketik Kode Anggota (contoh: <span className="font-mono text-slate-700">BA-2026-001</span>) untuk melihat perkembangan lengkap.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
              {(['Semua', ...PROGRAM_LEVELS] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setLevelFilter(lvl)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    levelFilter === lvl
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Search Input */}
        <div className="no-print relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama anak atau kode anggota (mis. BA-2026-005)..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-600"
          />
        </div>

        {members.length === 0 ? (
          <EmptyState
            icon={<Waves className="w-5 h-5" />}
            title="Data Anggota Belum Tersedia"
            description="Admin Bina Aquatik SC belum menambahkan data perenang ke sistem online. Silakan masuk sebagai admin atau hubungi pengurus klub."
          />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Member Picker List */}
            <aside className="no-print lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">Daftar Perenang</span>
                <span className="text-xs text-slate-500 tabular-nums">{filteredMembers.length} anggota</span>
              </div>
              <div className="divide-y divide-slate-100 max-h-[520px] overflow-y-auto">
                {filteredMembers.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    Tidak ditemukan perenang dengan kata kunci tersebut.
                  </div>
                ) : (
                  filteredMembers.map((m) => {
                    const isSelected = activeMember?.id === m.id;
                    const rem = computeMemberSessionSummary(m, attendance).remaining;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setSelectedMemberId(m.id);
                          setSelectedPbEvent('ALL');
                        }}
                        className={`w-full text-left px-4 py-3.5 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                          isSelected ? 'bg-sky-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className={`text-sm font-semibold truncate ${isSelected ? 'text-sky-900' : 'text-slate-900'}`}>
                            {m.fullName}
                          </p>
                          <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-0.5 flex-wrap">
                            <span className="font-mono tabular-nums">{m.memberCode}</span>
                            <span aria-hidden="true">·</span>
                            <span className={`font-medium ${levelTextColor(m.programLevel)}`}>{m.programLevel}</span>
                            {m.sessionQuota > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className={`tabular-nums ${rem <= 2 ? 'text-rose-700 font-medium' : ''}`}>
                                  Sisa {rem} sesi
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                        <ChevronRight className={`w-4 h-4 shrink-0 ${isSelected ? 'text-sky-600' : 'text-slate-300'}`} />
                      </button>
                    );
                  })
                )}
              </div>
            </aside>

            {/* Right Active Child Report Panel */}
            <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
              {activeMember && (
                <>
                  {/* Member Header */}
                  <div className="p-6 border-b border-slate-200 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2 text-xs text-slate-500 mb-1.5 flex-wrap">
                        <span className="font-mono font-medium text-slate-700 tabular-nums">{activeMember.memberCode}</span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-semibold ${levelTextColor(activeMember.programLevel)}`}>
                          Kelas {activeMember.programLevel}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{getAgeGroup(activeMember.birthYear)}</span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-medium ${statusTextColor(activeMember.status)}`}>
                          {activeMember.status}
                        </span>
                      </div>
                      <h3 className="text-2xl font-bold text-slate-900">{activeMember.fullName}</h3>
                      <p className="text-xs text-slate-500 mt-1">
                        Kelompok: {activeMember.groupName} · Pelatih: {activeMember.coachName} · Bergabung {formatDateID(activeMember.joinDate)}
                      </p>
                    </div>
                    <div className="no-print flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openRegistration('Tautan Wali')}
                        className={secondaryBtnClass}
                      >
                        Tautkan Wali
                      </button>
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className={secondaryBtnClass}
                      >
                        <Printer className="w-4 h-4" />
                        Cetak Rapor
                      </button>
                    </div>
                  </div>

                  {/* Key Metrics Strip */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 border-b border-slate-200 bg-slate-50/50">
                    <div className="p-4">
                      <p className="text-xs text-slate-500">Nomor PB Tercatat</p>
                      <p className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-0.5">
                        {bestPbByEvent.length}
                      </p>
                    </div>
                    <div className="p-4">
                      <p className="text-xs text-slate-500">Kehadiran Tercatat</p>
                      <p className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-0.5">
                        {memberAttendance.length} sesi
                      </p>
                    </div>
                    <div className="p-4">
                      <p className="text-xs text-slate-500">Sisa Kuota Paket</p>
                      <p className={`text-xl font-bold font-mono tabular-nums mt-0.5 ${activeMember.sessionQuota > 0 && sessionRemaining <= 2 ? 'text-rose-700' : 'text-slate-900'}`}>
                        {activeMember.sessionQuota > 0 ? `${sessionRemaining} / ${activeMember.sessionQuota}` : 'Bulanan'}
                      </p>
                    </div>
                    <div className="p-4">
                      <p className="text-xs text-slate-500">Evaluasi Pelatih</p>
                      <p className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-0.5">
                        {memberEvaluations.length} rapor
                      </p>
                    </div>
                  </div>

                  {/* Inner Navigation Tabs */}
                  <div className="no-print px-6 pt-3 border-b border-slate-200 flex items-center gap-6 overflow-x-auto">
                    {([
                      ['ringkasan', 'Ringkasan'],
                      ['pb', 'Catatan PB'],
                      ['pertemuan', 'Pertemuan & Absensi'],
                      ['rapot', 'Rapot 3 Bulan'],
                      ['evaluasi', 'Evaluasi Pelatih'],
                      ['tagihan', 'SPP & Tagihan'],
                    ] as const).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setActiveTab(key)}
                        className={`pb-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          activeTab === key
                            ? 'border-sky-600 text-sky-700'
                            : 'border-transparent text-slate-500 hover:text-slate-900'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {/* Tab Content */}
                  <div className="p-6 space-y-6">
                    {/* RINGKASAN */}
                    {activeTab === 'ringkasan' && (
                      <div className="space-y-6">
                        {activeMember.sessionQuota > 0 && (
                          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
                            <div className="flex items-center justify-between gap-4">
                              <div>
                                <h4 className="text-sm font-bold text-slate-900">
                                  Progres Pertemuan Kelas {activeMember.programLevel}
                                </h4>
                                <p className="text-xs text-slate-500">
                                  Pertemuan ke-{sessionUsedCount} dari {activeMember.sessionQuota} sesi paket aktif
                                </p>
                              </div>
                              <span className={`text-sm font-bold font-mono tabular-nums ${sessionRemaining <= 2 ? 'text-rose-700' : 'text-sky-700'}`}>
                                Sisa {sessionRemaining} sesi
                              </span>
                            </div>
                            <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
                              <div
                                className={`h-full transition-all ${sessionRemaining <= 2 ? 'bg-amber-500' : 'bg-sky-600'}`}
                                style={{ width: `${sessionPercent}%` }}
                              />
                            </div>
                            {sessionRemaining <= 2 && (
                              <p className="text-xs text-amber-800 font-medium">
                                Perhatian: Kuota pertemuan hampir habis. Silakan hubungi admin untuk perpanjangan paket sesi berikutnya.
                              </p>
                            )}
                          </div>
                        )}

                        <div>
                          <h4 className="text-sm font-bold text-slate-900 mb-3">Catatan PB Terbaik Saat Ini</h4>
                          {bestPbByEvent.length === 0 ? (
                            <p className="text-xs text-slate-500 py-4 border border-dashed border-slate-200 rounded-lg text-center">
                              Belum ada catatan waktu PB resmi untuk perenang ini.
                            </p>
                          ) : (
                            <div className="overflow-x-auto border border-slate-200 rounded-lg">
                              <table className="w-full text-sm">
                                <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                                  <tr>
                                    <th className="text-left font-semibold px-4 py-2.5">Nomor Lomba</th>
                                    <th className="text-left font-semibold px-4 py-2.5">Kolam</th>
                                    <th className="text-right font-semibold px-4 py-2.5">Waktu PB</th>
                                    <th className="text-left font-semibold px-4 py-2.5">Event / Tanggal</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {bestPbByEvent.slice(0, 5).map((pb) => (
                                    <tr key={pb.id} className="hover:bg-slate-50/70">
                                      <td className="px-4 py-2.5 font-medium text-slate-900">{pb.eventName}</td>
                                      <td className="px-4 py-2.5 text-xs text-slate-600">{pb.course}</td>
                                      <td className="px-4 py-2.5 text-right font-mono font-bold text-sky-700 tabular-nums">
                                        {pb.timeStr}
                                      </td>
                                      <td className="px-4 py-2.5 text-xs text-slate-500">
                                        {pb.meetName} · {formatDateID(pb.meetDate)}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>

                        <div>
                          <h4 className="text-sm font-bold text-slate-900 mb-3">Riwayat Pertemuan Terakhir</h4>
                          {memberAttendance.length === 0 ? (
                            <p className="text-xs text-slate-500 py-4 border border-dashed border-slate-200 rounded-lg text-center">
                              Belum ada catatan kehadiran latihan.
                            </p>
                          ) : (
                            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                              {memberAttendance.slice(0, 3).map((att) => (
                                <div key={att.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                  <div>
                                    <p className="text-sm font-medium text-slate-900">
                                      {att.totalSessions > 0
                                        ? `Pertemuan ${att.sessionNumber}/${att.totalSessions} — `
                                        : ''}
                                      {att.materialCovered || 'Latihan Reguler'}
                                    </p>
                                    <p className="text-xs text-slate-500 mt-0.5">
                                      {formatDateID(att.sessionDate)} · {att.coachName}
                                      {att.notes ? ` · ${att.notes}` : ''}
                                    </p>
                                  </div>
                                  <span className={`text-xs font-semibold shrink-0 ${statusTextColor(att.status)}`}>
                                    {att.status}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* CATATAN PB */}
                    {activeTab === 'pb' && (
                      <div className="space-y-6">
                        {chartData.length > 0 && (
                          <div className="space-y-3">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <h4 className="text-sm font-bold text-slate-900">Grafik Perkembangan Waktu</h4>
                              <select
                                value={selectedPbEvent === 'ALL' ? pbEventOptions[0] : selectedPbEvent}
                                onChange={(e) => setSelectedPbEvent(e.target.value)}
                                className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
                              >
                                {pbEventOptions.map((opt) => (
                                  <option key={opt} value={opt}>{opt}</option>
                                ))}
                              </select>
                            </div>
                            <div className="h-56 w-full border border-slate-200 rounded-lg p-3 bg-slate-50/40">
                              <ResponsiveContainer width="100%" height="100%">
                                <LineChart data={chartData}>
                                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} />
                                  <YAxis
                                    domain={['auto', 'auto']}
                                    tick={{ fontSize: 11, fill: '#64748B' }}
                                    tickFormatter={(v) => `${v}s`}
                                  />
                                  <Tooltip
                                    formatter={(value: unknown) => [formatMsToSwimTime(Number(value) * 1000), 'Waktu']}
                                    labelFormatter={(label) => `Tanggal: ${label}`}
                                  />
                                  <Line
                                    type="monotone"
                                    dataKey="seconds"
                                    stroke="#0284C7"
                                    strokeWidth={2.5}
                                    dot={{ r: 4, fill: '#0284C7' }}
                                    activeDot={{ r: 6 }}
                                  />
                                </LineChart>
                              </ResponsiveContainer>
                            </div>
                          </div>
                        )}

                        <div>
                          <h4 className="text-sm font-bold text-slate-900 mb-3">Seluruh Riwayat Waktu per Event</h4>
                          {memberPbs.length === 0 ? (
                            <p className="text-xs text-slate-500 py-8 text-center border border-dashed border-slate-200 rounded-lg">
                              Belum ada catatan PB untuk perenang ini.
                            </p>
                          ) : (
                            <div className="overflow-x-auto border border-slate-200 rounded-lg">
                              <table className="w-full text-sm">
                                <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                                  <tr>
                                    <th className="text-left font-semibold px-4 py-2.5">Tanggal</th>
                                    <th className="text-left font-semibold px-4 py-2.5">Event / Kejuaraan</th>
                                    <th className="text-left font-semibold px-4 py-2.5">Nomor Lomba</th>
                                    <th className="text-left font-semibold px-4 py-2.5">Kolam</th>
                                    <th className="text-right font-semibold px-4 py-2.5">Waktu</th>
                                    <th className="text-left font-semibold px-4 py-2.5">Status</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {memberPbs.map((pb) => (
                                    <tr key={pb.id} className="hover:bg-slate-50/70">
                                      <td className="px-4 py-2.5 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                                        {formatDateID(pb.meetDate)}
                                      </td>
                                      <td className="px-4 py-2.5">
                                        <p className="font-medium text-slate-900">{pb.meetName}</p>
                                        {pb.notes && <p className="text-xs text-slate-500 mt-0.5">{pb.notes}</p>}
                                      </td>
                                      <td className="px-4 py-2.5 text-slate-700 whitespace-nowrap">{pb.eventName}</td>
                                      <td className="px-4 py-2.5 text-xs text-slate-500 whitespace-nowrap">{pb.course}</td>
                                      <td className="px-4 py-2.5 text-right font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                                        {pb.timeStr}
                                      </td>
                                      <td className="px-4 py-2.5 text-xs font-semibold whitespace-nowrap">
                                        <span className={pb.isOfficialPB ? 'text-emerald-700' : 'text-slate-500'}>
                                          {pb.isOfficialPB ? 'PB Resmi' : 'Riwayat'}
                                        </span>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* PERTEMUAN & ABSENSI */}
                    {activeTab === 'pertemuan' && (
                      <div className="space-y-5">
                        {activeMember.sessionQuota > 0 && (
                          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-sm font-semibold text-slate-900">
                                Kuota Paket Pertemuan Aktif
                              </span>
                              <span className="text-sm font-mono font-bold text-slate-900 tabular-nums">
                                {sessionUsedCount} terpakai · {sessionRemaining} tersisa (Total {activeMember.sessionQuota})
                              </span>
                            </div>
                            <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
                              <div
                                className={`h-full ${sessionRemaining <= 2 ? 'bg-amber-500' : 'bg-sky-600'}`}
                                style={{ width: `${sessionPercent}%` }}
                              />
                            </div>
                          </div>
                        )}
                        {memberAttendance.length === 0 ? (
                          <p className="text-xs text-slate-500 py-8 text-center border border-dashed border-slate-200 rounded-lg">
                            Belum ada log pertemuan atau absensi tercatat.
                          </p>
                        ) : (
                          <div className="overflow-x-auto border border-slate-200 rounded-lg">
                            <table className="w-full text-sm">
                              <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                                <tr>
                                  <th className="text-left font-semibold px-4 py-2.5">Tanggal</th>
                                  <th className="text-left font-semibold px-4 py-2.5">Pertemuan</th>
                                  <th className="text-left font-semibold px-4 py-2.5">Materi Latihan</th>
                                  <th className="text-left font-semibold px-4 py-2.5">Pelatih</th>
                                  <th className="text-left font-semibold px-4 py-2.5">Status</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {memberAttendance.map((att) => (
                                  <tr key={att.id} className="hover:bg-slate-50/70">
                                    <td className="px-4 py-2.5 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                                      {formatDateID(att.sessionDate)}
                                    </td>
                                    <td className="px-4 py-2.5 font-mono text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                                      {att.totalSessions > 0 ? `Ke-${att.sessionNumber} / ${att.totalSessions}` : `Sesi ${att.sessionNumber || '-'}`}
                                    </td>
                                    <td className="px-4 py-2.5">
                                      <p className="text-slate-900">{att.materialCovered || '-'}</p>
                                      {att.notes && <p className="text-xs text-slate-500 mt-0.5">{att.notes}</p>}
                                    </td>
                                    <td className="px-4 py-2.5 text-xs text-slate-600 whitespace-nowrap">{att.coachName}</td>
                                    <td className="px-4 py-2.5 text-xs font-semibold whitespace-nowrap">
                                      <span className={statusTextColor(att.status)}>{att.status}</span>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}

                    {/* RAPOT PERKEMBANGAN 3 BULAN */}
                    {activeTab === 'rapot' && (
                      <div className="space-y-6">
                        {memberReportCards.length === 0 ? (
                          <p className="text-xs text-slate-500 py-8 text-center border border-dashed border-slate-200 rounded-lg">
                            Belum ada Rapot Perkembangan 3 Bulan dari pelatih untuk perenang ini.
                          </p>
                        ) : (
                          memberReportCards.map((rc) => {
                            const id = resolveMemberIdentity(memberMap, rc);
                            return (
                              <ReportCardSheet
                                key={rc.id}
                                report={{
                                  ...rc,
                                  memberCode: id.memberCode,
                                  memberName: id.memberName,
                                  programLevel: id.programLevel,
                                }}
                              />
                            );
                          })
                        )}
                      </div>
                    )}

                    {/* EVALUASI PELATIH */}
                    {activeTab === 'evaluasi' && (
                      <div className="space-y-4">
                        {memberEvaluations.length === 0 ? (
                          <p className="text-xs text-slate-500 py-8 text-center border border-dashed border-slate-200 rounded-lg">
                            Belum ada rapor evaluasi dari pelatih.
                          </p>
                        ) : (
                          memberEvaluations.map((ev) => {
                            const avg = Math.round(
                              (ev.techniqueScore +
                                ev.enduranceScore +
                                ev.breathingScore +
                                ev.disciplineScore +
                                ev.startTurnScore) /
                                5
                            );
                            return (
                              <div key={ev.id} className="border border-slate-200 rounded-lg p-5 space-y-4">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                                  <div>
                                    <h4 className="text-sm font-bold text-slate-900">{ev.period}</h4>
                                    <p className="text-xs text-slate-500">
                                      {formatDateID(ev.evaluatedDate)} · {ev.coachName}
                                    </p>
                                  </div>
                                  <div className="text-left sm:text-right">
                                    <p className="text-xs font-semibold text-sky-700">{ev.recommendation}</p>
                                    <p className="text-xs text-slate-500 font-mono tabular-nums">
                                      Rata-rata: {avg}/100
                                    </p>
                                  </div>
                                </div>
                                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                                  {[
                                    ['Teknik', ev.techniqueScore],
                                    ['Stamina', ev.enduranceScore],
                                    ['Napas', ev.breathingScore],
                                    ['Disiplin', ev.disciplineScore],
                                    ['Start/Turn', ev.startTurnScore],
                                  ].map(([label, score]) => (
                                    <div key={String(label)} className="bg-slate-50 rounded-lg p-3 text-center">
                                      <p className="text-[11px] text-slate-500">{label}</p>
                                      <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                                        {score}
                                      </p>
                                    </div>
                                  ))}
                                </div>
                                {ev.coachNotes && (
                                  <p className="text-sm text-slate-700 leading-relaxed bg-slate-50/70 rounded-lg p-3.5">
                                    {ev.coachNotes}
                                  </p>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}

                    {/* TAGIHAN & SPP */}
                    {activeTab === 'tagihan' && (
                      <ParentSppView
                        member={activeMember}
                        invoices={memberInvoices}
                        clubMeta={clubMeta}
                        currentUser={currentUser}
                        onRequestSignIn={onRequestSignIn}
                        onOpenLinkRequest={() => openRegistration('Tautan Wali')}
                        onOpenConfirmPay={(inv) => {
                          setPayInvoice(inv);
                          setPayMethod('Transfer Bank BCA');
                          setPayNotes('');
                        }}
                      />
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Public Schedules, Events, Announcements */}
      <section className="no-print grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Jadwal */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900">Jadwal Latihan</h3>
            <Clock className="w-4 h-4 text-slate-400" />
          </div>
          {memberSchedules.length === 0 ? (
            <p className="text-xs text-slate-500">Jadwal latihan belum ditambahkan.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {memberSchedules.map((s) => (
                <div key={s.id} className="py-3 first:pt-0 last:pb-0">
                  <p className="text-sm font-semibold text-slate-900">{s.title}</p>
                  <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
                    {s.dayOfWeek} · {s.startTime}–{s.endTime}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {s.poolLocation} ({s.laneInfo}) · {s.coachName}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Event & Kejuaraan */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900">Kalender Kejuaraan</h3>
            <Trophy className="w-4 h-4 text-slate-400" />
          </div>
          {events.length === 0 ? (
            <p className="text-xs text-slate-500">Belum ada jadwal lomba terdekat.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {events.slice(0, 3).map((ev) => (
                <div key={ev.id} className="py-3 first:pt-0 last:pb-0 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-900">{ev.title}</p>
                  </div>
                  <p className="text-xs text-slate-600 tabular-nums">
                    {formatDateID(ev.eventDate)} · {ev.course} ·{' '}
                    <span className={`font-medium ${statusTextColor(ev.status)}`}>{ev.status}</span>
                  </p>
                  <p className="text-xs text-slate-500">
                    {ev.location} · Biaya {formatRupiah(ev.entryFee)}
                  </p>
                  {ev.status === 'Buka Pendaftaran' && (
                    <button
                      type="button"
                      onClick={() => openRegistration('Daftar Lomba', ev.title)}
                      className="text-xs font-semibold text-sky-700 hover:text-sky-800 hover:underline pt-0.5 cursor-pointer"
                    >
                      Daftar Lomba Online →
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Pengumuman */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900">Pengumuman Klub</h3>
            <Calendar className="w-4 h-4 text-slate-400" />
          </div>
          {relevantAnnouncements.length === 0 ? (
            <p className="text-xs text-slate-500">Belum ada pengumuman terbaru.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {relevantAnnouncements.map((ann) => (
                <div key={ann.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                  <p className="text-[11px] text-slate-500">
                    {ann.category} · {formatDateID(ann.publishedDate)}
                    {ann.isPinned ? ' · Disematkan' : ''}
                  </p>
                  <p className="text-sm font-semibold text-slate-900">{ann.title}</p>
                  <p className="text-xs text-slate-600 leading-relaxed line-clamp-3">{ann.content}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Jadwal Latihan per Kelas */}
      {schedulesByClass.length > 0 && (
        <section className="no-print bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-lg font-bold text-slate-900">Jadwal Latihan per Kelas</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Hari, jam, dan lokasi latihan aktif Bina Aquatik SC.
              </p>
            </div>
            <Clock className="w-5 h-5 text-slate-400" />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {schedulesByClass.map(([lvl, list]) => (
              <div key={lvl} className="border border-slate-200 rounded-xl p-4 space-y-2.5 bg-slate-50/40">
                <p className={`text-xs font-bold uppercase tracking-wide ${levelTextColor(lvl)}`}>
                  Kelas {lvl}
                </p>
                <div className="space-y-2 divide-y divide-slate-200/70">
                  {list.map((s) => (
                    <div key={s.id} className="pt-2 first:pt-0 space-y-0.5">
                      <p className="text-sm font-semibold text-slate-900">{s.dayOfWeek}</p>
                      <p className="text-xs font-mono font-semibold text-sky-700 tabular-nums">
                        {s.startTime}–{s.endTime} WIB
                      </p>
                      <p className="text-xs text-slate-600">
                        {s.poolLocation}{s.laneInfo ? ` (${s.laneInfo})` : ''}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Info Biaya */}
      {feePackages.length > 0 && (
        <section className="no-print bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-lg font-bold text-slate-900">Info Biaya &amp; Paket Latihan</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Pilihan paket pertemuan dan iuran bulanan program Bina Aquatik SC.
              </p>
            </div>
            <CreditCard className="w-5 h-5 text-slate-400" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {feePackages.map((p) => (
              <div key={p.id} className="border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-2.5 bg-slate-50/40">
                <div>
                  <p className="text-xs font-semibold text-sky-700">{p.programLevel || 'Semua Level'}</p>
                  <h4 className="text-base font-bold text-slate-900 mt-0.5">{p.name}</h4>
                  <p className="text-xs text-slate-500 mt-0.5">{p.sessionInfo}</p>
                </div>
                <p className="text-xl font-bold font-mono text-sky-800 tabular-nums">
                  {formatRupiah(p.price)}
                </p>
                {p.description && (
                  <p className="text-xs text-slate-600 leading-relaxed">{p.description}</p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Profil Pelatih */}
      {coaches.length > 0 && (
        <section className="no-print bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-lg font-bold text-slate-900">Profil Pelatih Bina Aquatik SC</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Pelatih bersertifikasi mendampingi setiap jenjang dari pengenalan air hingga prestasi.
              </p>
            </div>
            <Award className="w-5 h-5 text-slate-400" />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {coaches.map((c) => {
              const hasPhoto = Boolean(c.photoUrl && isSafeImageSrc(c.photoUrl));
              const initials = c.name
                .replace(/^coach\s+/i, '')
                .split(/\s+/)
                .slice(0, 2)
                .map((w) => w[0]?.toUpperCase() || '')
                .join('');
              return (
                <div key={c.id} className="border border-slate-200 rounded-xl p-4 space-y-2.5 bg-slate-50/40">
                  <div className="flex items-center gap-3">
                    {hasPhoto ? (
                      <img
                        src={c.photoUrl}
                        alt={c.name}
                        referrerPolicy="no-referrer"
                        className="w-14 h-14 rounded-full object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-full bg-sky-100 text-sky-800 font-bold text-base flex items-center justify-center shrink-0">
                        {initials || 'C'}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-sky-700 truncate">{c.role}</p>
                      <h4 className="text-sm font-bold text-slate-900 truncate">{c.name}</h4>
                      <p className="text-[11px] text-slate-500 truncate">{c.license}</p>
                    </div>
                  </div>
                  {c.assignedLevels && c.assignedLevels.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {c.assignedLevels.map((lvl) => (
                        <span
                          key={lvl}
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded bg-white border border-slate-200 ${levelTextColor(lvl)}`}
                        >
                          {lvl}
                        </span>
                      ))}
                    </div>
                  )}
                  <p className="text-xs text-slate-600 leading-relaxed">{c.bio}</p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Lokasi Kolam */}
      <section className="no-print bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-sky-50 border border-sky-200 text-sky-700 flex items-center justify-center shrink-0">
            <MapPin className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">Lokasi Kolam Latihan</h3>
            <p className="text-sm text-slate-600 mt-0.5">
              {clubMeta?.poolAddress || 'Kolam Renang Bina Aquatik SC'}
            </p>
          </div>
        </div>
        {mapsHref && (
          <a
            href={mapsHref}
            target="_blank"
            rel="noopener noreferrer"
            className={primaryBtnClass}
          >
            <MapPin className="w-4 h-4" />
            Buka di Google Maps
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        )}
      </section>

      {/* Modal Pendaftaran Online */}
      <Modal
        open={regModalOpen}
        onClose={() => setRegModalOpen(false)}
        title={
          regType === 'Anggota Baru'
            ? 'Pendaftaran Anggota Baru Online'
            : regType === 'Daftar Lomba'
              ? 'Pendaftaran Event Lomba Online'
              : 'Ajukan Tautan Akun Orang Tua'
        }
        subtitle="Data akan langsung masuk ke admin Bina Aquatik SC untuk diverifikasi."
      >
        <form onSubmit={handleSubmitRegistration} className="space-y-4">
          <div>
            <FieldLabel required>Jenis Pengajuan</FieldLabel>
            <select
              value={regType}
              onChange={(e) => {
                const nextType = e.target.value as RegistrationType;
                setRegType(nextType);
                if (nextType === 'Anggota Baru') {
                  setRegCode('');
                  setRegEvent('');
                  setRegNotes('');
                }
                setRegSubmittedSuccess(false);
                setRegFeedback(null);
              }}
              className={inputClass}
            >
              <option value="Anggota Baru">Anggota Baru</option>
              <option value="Daftar Lomba">Daftar Lomba</option>
              <option value="Tautan Wali">Tautan Wali (Akses SPP)</option>
            </select>
          </div>

          {regType === 'Anggota Baru' ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <FieldLabel required>Nama Anak</FieldLabel>
                  <input
                    type="text"
                    required
                    value={regSwimmer}
                    onChange={(e) => setRegSwimmer(e.target.value)}
                    className={inputClass}
                    placeholder="Nama lengkap anak"
                  />
                </div>
                <div>
                  <FieldLabel required>Tanggal Lahir</FieldLabel>
                  <input
                    type="date"
                    required
                    max={new Date().toISOString().slice(0, 10)}
                    value={regBirthDate}
                    onChange={(e) => setRegBirthDate(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <FieldLabel required>Kelas Pilihan</FieldLabel>
                  <select
                    value={regLevel}
                    onChange={(e) => setRegLevel(e.target.value as ProgramLevel)}
                    className={inputClass}
                  >
                    {PROGRAM_LEVELS.map((l) => (
                      <option key={l} value={l}>{l}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <FieldLabel required>Nama Orang Tua</FieldLabel>
                  <input
                    type="text"
                    required
                    value={regApplicant}
                    onChange={(e) => setRegApplicant(e.target.value)}
                    className={inputClass}
                    placeholder="Nama ayah/bunda/wali"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <FieldLabel required>Nomor WA</FieldLabel>
                  <input
                    type="tel"
                    required
                    placeholder="0812xxxxxxxx"
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <FieldLabel required>Alamat Singkat</FieldLabel>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: Jl. Melati No. 12"
                    value={regAddress}
                    onChange={(e) => setRegAddress(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>
            </>
          ) : (
            <>
              <div>
                <FieldLabel required>Level Program</FieldLabel>
                <select
                  value={regLevel}
                  onChange={(e) => setRegLevel(e.target.value as ProgramLevel)}
                  className={inputClass}
                >
                  {PROGRAM_LEVELS.map((l) => (
                    <option key={l} value={l}>{l}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <FieldLabel required>Nama Orang Tua / Wali</FieldLabel>
                  <input
                    type="text"
                    required
                    value={regApplicant}
                    onChange={(e) => setRegApplicant(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <FieldLabel required>Nama Lengkap Perenang</FieldLabel>
                  <input
                    type="text"
                    required
                    value={regSwimmer}
                    onChange={(e) => setRegSwimmer(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <FieldLabel>Kode Anggota (jika sudah terdaftar)</FieldLabel>
                  <input
                    type="text"
                    placeholder="BA-2026-001"
                    value={regCode}
                    onChange={(e) => setRegCode(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <FieldLabel>Nomor WhatsApp</FieldLabel>
                  <input
                    type="tel"
                    placeholder="0812xxxxxxxx"
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>

              {regType === 'Daftar Lomba' && (
                <div>
                  <FieldLabel>Event / Kejuaraan</FieldLabel>
                  <input
                    type="text"
                    value={regEvent}
                    onChange={(e) => setRegEvent(e.target.value)}
                    className={inputClass}
                  />
                </div>
              )}

              <div>
                <FieldLabel>Catatan Tambahan</FieldLabel>
                <textarea
                  rows={3}
                  value={regNotes}
                  onChange={(e) => setRegNotes(e.target.value)}
                  className={inputClass}
                  placeholder="Catatan tambahan untuk admin..."
                />
              </div>
            </>
          )}

          {regFeedback && (
            <p
              className={`text-xs font-medium rounded-lg px-3 py-2 border ${
                regSubmittedSuccess
                  ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                  : 'text-sky-800 bg-sky-50 border-sky-200'
              }`}
            >
              {regFeedback}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            {regSubmittedSuccess ? (
              <button type="button" onClick={() => setRegModalOpen(false)} className={primaryBtnClass}>
                Tutup
              </button>
            ) : (
              <>
                <button type="button" onClick={() => setRegModalOpen(false)} className={secondaryBtnClass}>
                  Batal
                </button>
                <button type="submit" disabled={regBusy} className={primaryBtnClass}>
                  <Send className="w-4 h-4" />
                  {regBusy ? 'Mengirim...' : 'Kirim Permohonan'}
                </button>
              </>
            )}
          </div>
        </form>
      </Modal>

      {/* Modal Konfirmasi Pembayaran */}
      <Modal
        open={Boolean(payInvoice)}
        onClose={() => setPayInvoice(null)}
        title="Kirim Bukti Pembayaran"
        subtitle={
          payInvoice
            ? `${resolveMemberIdentity(memberMap, payInvoice).memberName} · ${formatRupiah(payInvoice.amount)} · silakan dibayar paling lambat ${formatDateID(getGraceEndDate(payInvoice.dueDate))}`
            : ''
        }
      >
        <form onSubmit={handleConfirmPay} className="space-y-4">
          {clubMeta?.bankInfo && (
            <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3">
              Transfer ke: <strong className="text-slate-900">{clubMeta.bankInfo}</strong>
            </p>
          )}
          <div>
            <FieldLabel required>Metode Pembayaran</FieldLabel>
            <select
              value={payMethod}
              onChange={(e) => setPayMethod(e.target.value)}
              className={inputClass}
            >
              <option value="Transfer Bank BCA">Transfer Bank BCA</option>
              <option value="Transfer Bank Mandiri">Transfer Bank Mandiri</option>
              <option value="QRIS Club">QRIS Club</option>
              <option value="Tunai di Kolam">Tunai di Kolam</option>
            </select>
          </div>
          <div>
            <FieldLabel>Keterangan Pengirim / Tanggal Transfer</FieldLabel>
            <textarea
              rows={2}
              value={payNotes}
              onChange={(e) => setPayNotes(e.target.value)}
              className={inputClass}
              placeholder="Contoh: Transfer a/n Budi Santoso tanggal 20 Des 2026"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPayInvoice(null)} className={secondaryBtnClass}>
              Batal
            </button>
            <button type="submit" disabled={payBusy} className={primaryBtnClass}>
              <Timer className="w-4 h-4" />
              {payBusy ? 'Menyimpan...' : 'Kirim Konfirmasi'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
