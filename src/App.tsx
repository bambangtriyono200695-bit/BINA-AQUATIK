import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Award,
  Banknote,
  Calendar,
  CalendarCheck,
  ClipboardCheck,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Settings2,
  Timer,
  UserCheck,
  Users,
  Wallet,
  Waves,
  X,
} from 'lucide-react';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  signInWithGoogle,
  signOutUser,
} from './lib/firebase';
import {
  checkIsAdminUser,
  checkIsCoachAccount,
  ensureMonthlySppInvoices,
  fetchAllMemberPrivateContacts,
  fetchAttendanceDeletionLogs,
  fetchAuditResolvedSessions,
  fetchClubMeta,
  fetchCoachAccounts,
  fetchCoachHonors,
  fetchInvoices,
  fetchPublicAnnouncements,
  fetchPublicAttendance,
  fetchPublicCoaches,
  fetchPublicEvaluations,
  fetchPublicEvents,
  fetchPublicFeePackages,
  fetchPublicGalleryVideos,
  fetchPublicMembers,
  fetchPublicPbRecords,
  fetchPublicReportCards,
  fetchPublicSchedules,
  fetchRegistrations,
  upsertUserProfile,
} from './services/clubService';
import type {
  Announcement,
  Attendance,
  AttendanceDeletionLog,
  AuditResolvedSession,
  ClubMeta,
  Coach,
  CoachAccount,
  CoachHonor,
  Evaluation,
  FeePackage,
  GalleryVideo,
  Invoice,
  Member,
  MemberPrivateContact,
  PbRecord,
  Registration,
  ReportCard,
  Schedule,
  SwimEvent,
} from './types/club';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ParentPortalView } from './components/ParentPortalView';
import { DashboardView } from './components/DashboardView';
import { MembersView } from './components/MembersView';
import { AttendanceView } from './components/AttendanceView';
import { PbRecordsView } from './components/PbRecordsView';
import { EvaluationsView } from './components/EvaluationsView';
import { ReportCardsView } from './components/ReportCardsView';
import { CoachHonorView } from './components/CoachHonorView';
import { FinanceView } from './components/FinanceView';
import { ClubInfoView } from './components/ClubInfoView';
import { CoachAccountsView } from './components/CoachAccountsView';
import { CoachSchedulesView } from './components/CoachSchedulesView';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { FloatingWhatsApp } from './components/FloatingWhatsApp';

type AppView =
  | 'portal'
  | 'dashboard'
  | 'schedules'
  | 'members'
  | 'attendance'
  | 'reportCards'
  | 'pb'
  | 'evaluations'
  | 'finance'
  | 'coachHonors'
  | 'club'
  | 'coachAccounts';

function ClubApp() {
  const [authReady, setAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isCoach, setIsCoach] = useState(false);
  const [coachAccount, setCoachAccount] = useState<CoachAccount | null>(null);
  const [activeView, setActiveView] = useState<AppView>('portal');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loadingData, setLoadingData] = useState(true);
  const [privateLoaded, setPrivateLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  // Club State
  const [members, setMembers] = useState<Member[]>([]);
  const [pbRecords, setPbRecords] = useState<PbRecord[]>([]);
  const [attendance, setAttendance] = useState<Attendance[]>([]);
  const [evaluations, setEvaluations] = useState<Evaluation[]>([]);
  const [reportCards, setReportCards] = useState<ReportCard[]>([]);
  const [coachHonors, setCoachHonors] = useState<CoachHonor[]>([]);
  const [deletionLogs, setDeletionLogs] = useState<AttendanceDeletionLog[]>([]);
  const [resolvedAuditSessions, setResolvedAuditSessions] = useState<AuditResolvedSession[]>([]);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [events, setEvents] = useState<SwimEvent[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [coaches, setCoaches] = useState<Coach[]>([]);
  const [feePackages, setFeePackages] = useState<FeePackage[]>([]);
  const [galleryVideos, setGalleryVideos] = useState<GalleryVideo[]>([]);
  const [coachAccounts, setCoachAccounts] = useState<CoachAccount[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [memberContacts, setMemberContacts] = useState<Record<string, MemberPrivateContact>>({});
  const [clubMeta, setClubMeta] = useState<ClubMeta | null>(null);

  // Auth listener — never block UI or public data loading on profile upsert
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      if (user) {
        const emailMatch =
          user.emailVerified && user.email === BOOTSTRAPPED_ADMIN_EMAIL;
        if (emailMatch) setIsAdmin(true);
        checkIsAdminUser(user.uid)
          .then((staffDoc) => setIsAdmin(emailMatch || staffDoc))
          .catch(() => setIsAdmin(emailMatch));
        if (user.emailVerified && user.email) {
          checkIsCoachAccount(user.email)
            .then((acc) => {
              setCoachAccount(acc);
              setIsCoach(Boolean(acc));
            })
            .catch(() => {
              setCoachAccount(null);
              setIsCoach(false);
            });
          upsertUserProfile({
            uid: user.uid,
            email: user.email,
            displayName: user.displayName || 'Orang Tua',
          }).catch(() => {});
        } else {
          setCoachAccount(null);
          setIsCoach(false);
        }
      } else {
        setIsAdmin(false);
        setIsCoach(false);
        setCoachAccount(null);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const loadPublicData = useCallback(async () => {
    setLoadingData(true);
    setLoadError(null);
    const results = await Promise.allSettled([
      fetchPublicMembers(),
      fetchPublicPbRecords(),
      fetchPublicAttendance(),
      fetchPublicEvaluations(),
      fetchPublicSchedules(),
      fetchPublicEvents(),
      fetchPublicAnnouncements(),
      fetchPublicCoaches(),
      fetchClubMeta(),
      fetchPublicReportCards(),
      fetchPublicFeePackages(),
      fetchPublicGalleryVideos(),
    ]);

    if (results[0].status === 'fulfilled') setMembers(results[0].value);
    if (results[1].status === 'fulfilled') setPbRecords(results[1].value);
    if (results[2].status === 'fulfilled') setAttendance(results[2].value);
    if (results[3].status === 'fulfilled') setEvaluations(results[3].value);
    if (results[4].status === 'fulfilled') setSchedules(results[4].value);
    if (results[5].status === 'fulfilled') setEvents(results[5].value);
    if (results[6].status === 'fulfilled') setAnnouncements(results[6].value);
    if (results[7].status === 'fulfilled') setCoaches(results[7].value);
    if (results[8].status === 'fulfilled') setClubMeta(results[8].value);
    if (results[9].status === 'fulfilled') setReportCards(results[9].value);
    if (results[10].status === 'fulfilled') setFeePackages(results[10].value);
    if (results[11].status === 'fulfilled') setGalleryVideos(results[11].value);

    const failedPublic: string[] = [];
    if (results[0].status === 'rejected') failedPublic.push('data anggota');
    if (results[2].status === 'rejected') failedPublic.push('riwayat absensi');
    if (failedPublic.length > 0) {
      setLoadError(`Gagal memuat ${failedPublic.join(' dan ')} dari server. Periksa koneksi internet lalu tekan Muat Ulang.`);
    }
    setLoadingData(false);
  }, []);

  const loadPrivateData = useCallback(async () => {
    if (!currentUser || !currentUser.emailVerified) {
      setInvoices([]);
      setRegistrations([]);
      setCoachAccounts([]);
      setCoachHonors([]);
      setDeletionLogs([]);
      setResolvedAuditSessions([]);
      setPrivateLoaded(false);
      return;
    }
    // Coaches cannot view SPP, keuangan, pendaftaran, honor recap, or coach allowlist
    if (!isAdmin && isCoach) {
      setInvoices([]);
      setRegistrations([]);
      setCoachAccounts([]);
      setCoachHonors([]);
      setDeletionLogs([]);
      setResolvedAuditSessions([]);
      setPrivateLoaded(false);
      return;
    }
    const [invRes, regRes, coachAccRes, honorRes, delLogRes, resolvedAuditRes] = await Promise.allSettled([
      fetchInvoices({
        isAdmin,
        userEmail: currentUser.email?.toLowerCase() || null,
        userId: currentUser.uid,
      }),
      fetchRegistrations({
        isAdmin,
        userId: currentUser.uid,
      }),
      isAdmin ? fetchCoachAccounts() : Promise.resolve([]),
      isAdmin ? fetchCoachHonors() : Promise.resolve([]),
      isAdmin ? fetchAttendanceDeletionLogs() : Promise.resolve([]),
      isAdmin ? fetchAuditResolvedSessions() : Promise.resolve([]),
    ]);
    if (invRes.status === 'fulfilled') setInvoices(invRes.value);
    if (regRes.status === 'fulfilled') setRegistrations(regRes.value);
    if (coachAccRes.status === 'fulfilled') setCoachAccounts(coachAccRes.value);
    if (honorRes.status === 'fulfilled') setCoachHonors(honorRes.value);
    if (delLogRes.status === 'fulfilled') setDeletionLogs(delLogRes.value);
    if (resolvedAuditRes.status === 'fulfilled') setResolvedAuditSessions(resolvedAuditRes.value);
    if (isAdmin && honorRes.status === 'rejected') {
      setLoadError('Data honor pelatih belum bisa dimuat dari server. Periksa koneksi internet lalu tekan Muat Ulang.');
    }
    setPrivateLoaded(true);
  }, [currentUser, isAdmin, isCoach]);

  const loadAllData = useCallback(async () => {
    await Promise.all([loadPublicData(), loadPrivateData()]);
  }, [loadPublicData, loadPrivateData]);

  // Load public club data immediately on mount (0ms delay)
  useEffect(() => {
    loadPublicData();
  }, [loadPublicData]);

  // Load private invoices/registrations once auth resolves
  useEffect(() => {
    if (!authReady) return;
    loadPrivateData();
  }, [authReady, loadPrivateData]);

  // Load member private contacts strictly for Admin duplicate WA checking
  useEffect(() => {
    if (!authReady || !isAdmin || members.length === 0) {
      if (!isAdmin) setMemberContacts({});
      return;
    }
    fetchAllMemberPrivateContacts(members.map((m) => m.id))
      .then((map) => setMemberContacts(map))
      .catch(() => {});
  }, [authReady, isAdmin, members]);

  // Idempotently ensure monthly Rp250.000 SPP invoices for active admin sessions
  const sppSyncKeyRef = useRef<string>('');
  useEffect(() => {
    if (!authReady || !isAdmin || !privateLoaded || members.length === 0) return;
    const today = new Date().toISOString().slice(0, 10);
    const key = `${today}_${members.length}_${members.filter((m) => m.firstPaymentDate).length}`;
    if (sppSyncKeyRef.current === key) return;
    sppSyncKeyRef.current = key;
    ensureMonthlySppInvoices(members, invoices)
      .then((res) => {
        if (res.createdCount > 0 || res.markedLateCount > 0) {
          loadPrivateData();
        }
      })
      .catch(() => {
        // Non-fatal automatic sync; admin can trigger manually in FinanceView
      });
  }, [authReady, isAdmin, privateLoaded, members, invoices, loadPrivateData]);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(
        err instanceof Error ? 'Login Google dibatalkan atau gagal.' : 'Gagal masuk.'
      );
    }
  };

  const handleCoachSignIn = async (forcePopup = false) => {
    setAuthError(null);
    try {
      let user = currentUser;
      if (!user || forcePopup) {
        const cred = await signInWithGoogle();
        user = cred.user;
      }
      if (!user) return;
      const emailMatch =
        user.emailVerified && user.email === BOOTSTRAPPED_ADMIN_EMAIL;
      const adminDoc = await checkIsAdminUser(user.uid).catch(() => false);
      if (emailMatch || adminDoc) {
        setIsAdmin(true);
        switchView('dashboard');
        return;
      }
      const acc =
        user.emailVerified && user.email
          ? await checkIsCoachAccount(user.email)
          : null;
      if (acc) {
        setCoachAccount(acc);
        setIsCoach(true);
        switchView('schedules');
      } else {
        setCoachAccount(null);
        setIsCoach(false);
        setActiveView('portal');
        setAuthError(
          'Akun ini belum diberi akses pelatih. Hubungi admin Bina Aquatik SC.'
        );
      }
    } catch (err) {
      setAuthError(
        err instanceof Error ? 'Login Google dibatalkan atau gagal.' : 'Gagal masuk.'
      );
    }
  };

  const handleSignOut = async () => {
    setAuthError(null);
    await signOutUser();
    setActiveView('portal');
  };

  const isCoachOnly = isCoach && !isAdmin;
  const showSidebarLayout = isAdmin || isCoach;

  const navItems: {
    id: AppView;
    label: string;
    icon: React.ReactNode;
    roles: ('public' | 'admin' | 'coach')[];
  }[] = [
    { id: 'portal', label: 'Portal Orang Tua', icon: <Waves className="w-4 h-4" />, roles: ['public', 'admin', 'coach'] },
    { id: 'dashboard', label: 'Ringkasan Klub', icon: <LayoutDashboard className="w-4 h-4" />, roles: ['admin'] },
    { id: 'schedules', label: 'Jadwal Latihan', icon: <Calendar className="w-4 h-4" />, roles: ['coach'] },
    { id: 'members', label: 'Anggota & Atlet', icon: <Users className="w-4 h-4" />, roles: ['admin', 'coach'] },
    { id: 'attendance', label: isAdmin ? 'Absensi Peserta' : 'Absensi & Sesi', icon: <CalendarCheck className="w-4 h-4" />, roles: ['admin', 'coach'] },
    { id: 'reportCards', label: 'Rapot', icon: <Award className="w-4 h-4" />, roles: ['admin', 'coach'] },
    { id: 'pb', label: 'Catatan PB', icon: <Timer className="w-4 h-4" />, roles: ['admin'] },
    { id: 'evaluations', label: isCoachOnly ? 'Penilaian & Catatan' : 'Evaluasi Harian', icon: <ClipboardCheck className="w-4 h-4" />, roles: ['admin', 'coach'] },
    { id: 'finance', label: 'Keuangan & SPP', icon: <Wallet className="w-4 h-4" />, roles: ['admin'] },
    { id: 'coachHonors', label: 'Honor Pelatih', icon: <Banknote className="w-4 h-4" />, roles: ['admin'] },
    { id: 'club', label: 'Jadwal & Klub', icon: <Settings2 className="w-4 h-4" />, roles: ['admin'] },
    { id: 'coachAccounts', label: 'Akun Pelatih', icon: <UserCheck className="w-4 h-4" />, roles: ['admin'] },
  ];

  const visibleNav = navItems.filter((item) => {
    if (isAdmin) return item.roles.includes('admin');
    if (isCoach) return item.roles.includes('coach');
    return item.roles.includes('public');
  });

  const switchView = (view: AppView) => {
    setActiveView(view);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-[#F6F8FB] flex flex-col lg:flex-row">
      {/* Desktop Admin Sidebar */}
      {showSidebarLayout && (
        <aside className="no-print hidden lg:flex lg:flex-col lg:w-60 bg-[#0C1B2A] text-slate-100 shrink-0 sticky top-0 h-screen">
          <div className="px-5 py-5 border-b border-white/10">
            <button
              type="button"
              onClick={() => switchView('portal')}
              className="flex items-center gap-2.5 text-left cursor-pointer"
            >
              <img
                src="/basc-logo.png"
                alt="Logo BASC"
                className="w-9 h-9 object-contain shrink-0"
              />
              <span className="font-display text-lg font-extrabold tracking-tight text-white block whitespace-nowrap">
                Bina Aquatik SC
              </span>
            </button>
          </div>
          <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
            {visibleNav.map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => switchView(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
          <div className="p-4 border-t border-white/10 space-y-3">
            {currentUser && (
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white truncate">
                  {isCoachOnly
                    ? coachAccount?.name || currentUser.displayName || 'Pelatih'
                    : currentUser.displayName || 'Admin Klub'}
                </p>
                <p className="text-[11px] text-slate-400 truncate">
                  {currentUser.email}
                </p>
              </div>
            )}
            <button
              type="button"
              onClick={handleSignOut}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 bg-white/10 hover:bg-white/15 rounded-lg transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Keluar
            </button>
          </div>
        </aside>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract (strict 1 row, 3 zones) */}
        <header className="no-print sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Wordmark */}
          <div className="flex items-center gap-3 shrink-0">
            {showSidebarLayout && (
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Buka menu navigasi"
                className="lg:hidden p-2 text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                <Menu className="w-5 h-5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => switchView('portal')}
              className="flex items-center gap-2.5 font-display text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <img
                src="/basc-logo.png"
                alt="Logo BASC"
                className="w-9 h-9 object-contain shrink-0"
              />
              <span>Bina Aquatik SC</span>
            </button>
          </div>

          {/* Zone 2: Clean Text Nav Links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            {isAdmin ? (
              <>
                <button
                  type="button"
                  onClick={() => switchView('portal')}
                  className={`whitespace-nowrap shrink-0 hover:text-slate-900 cursor-pointer ${activeView === 'portal' ? 'text-sky-700 font-semibold' : ''}`}
                >
                  Portal Orang Tua
                </button>
                <button
                  type="button"
                  onClick={() => switchView('dashboard')}
                  className={`whitespace-nowrap shrink-0 hover:text-slate-900 cursor-pointer ${activeView === 'dashboard' ? 'text-sky-700 font-semibold' : ''}`}
                >
                  Ringkasan
                </button>
                <button
                  type="button"
                  onClick={() => switchView('members')}
                  className={`whitespace-nowrap shrink-0 hover:text-slate-900 cursor-pointer ${activeView === 'members' ? 'text-sky-700 font-semibold' : ''}`}
                >
                  Anggota
                </button>
                <button
                  type="button"
                  onClick={() => switchView('attendance')}
                  className={`whitespace-nowrap shrink-0 hover:text-slate-900 cursor-pointer ${activeView === 'attendance' ? 'text-sky-700 font-semibold' : ''}`}
                >
                  Pertemuan
                </button>
                <button
                  type="button"
                  onClick={() => switchView('pb')}
                  className={`whitespace-nowrap shrink-0 hover:text-slate-900 cursor-pointer ${activeView === 'pb' ? 'text-sky-700 font-semibold' : ''}`}
                >
                  Catatan PB
                </button>
              </>
            ) : isCoachOnly ? (
              <>
                <button
                  type="button"
                  onClick={() => switchView('portal')}
                  className={`whitespace-nowrap shrink-0 hover:text-slate-900 cursor-pointer ${activeView === 'portal' ? 'text-sky-700 font-semibold' : ''}`}
                >
                  Portal Orang Tua
                </button>
                <button
                  type="button"
                  onClick={() => switchView('schedules')}
                  className={`whitespace-nowrap shrink-0 hover:text-slate-900 cursor-pointer ${activeView === 'schedules' ? 'text-sky-700 font-semibold' : ''}`}
                >
                  Jadwal Latihan
                </button>
                <button
                  type="button"
                  onClick={() => switchView('members')}
                  className={`whitespace-nowrap shrink-0 hover:text-slate-900 cursor-pointer ${activeView === 'members' ? 'text-sky-700 font-semibold' : ''}`}
                >
                  Anggota
                </button>
                <button
                  type="button"
                  onClick={() => switchView('attendance')}
                  className={`whitespace-nowrap shrink-0 hover:text-slate-900 cursor-pointer ${activeView === 'attendance' ? 'text-sky-700 font-semibold' : ''}`}
                >
                  Absensi
                </button>
                <button
                  type="button"
                  onClick={() => switchView('reportCards')}
                  className={`whitespace-nowrap shrink-0 hover:text-slate-900 cursor-pointer ${activeView === 'reportCards' ? 'text-sky-700 font-semibold' : ''}`}
                >
                  Rapot
                </button>
              </>
            ) : (
              <>
                <a href="#cek-data-anak" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
                  Cek PB &amp; Pertemuan
                </a>
                <button
                  type="button"
                  onClick={() => switchView('portal')}
                  className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Jadwal &amp; Event
                </button>
              </>
            )}
          </nav>

          {/* Zone 3: Primary Action */}
          <div className="flex items-center gap-2 shrink-0">
            {currentUser ? (
              showSidebarLayout ? (
                <button
                  type="button"
                  onClick={() =>
                    switchView(
                      activeView === 'portal'
                        ? isAdmin
                          ? 'dashboard'
                          : 'schedules'
                        : 'portal'
                    )
                  }
                  className="px-4 py-2 text-xs font-semibold text-white bg-sky-600 rounded-lg hover:bg-sky-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {activeView === 'portal'
                    ? isAdmin
                      ? 'Panel Admin'
                      : 'Panel Pelatih'
                    : 'Lihat Portal Wali'}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => handleCoachSignIn(false)}
                    className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-sky-700 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    Login Pelatih
                  </button>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Keluar
                  </button>
                </>
              )
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => handleCoachSignIn(false)}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-sky-700 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  Login Pelatih
                </button>
                <button
                  type="button"
                  onClick={handleSignIn}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-sky-600 rounded-lg hover:bg-sky-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  Masuk Google
                </button>
              </>
            )}
          </div>
        </header>

        {/* Mobile Drawer for Admin */}
        {mobileMenuOpen && showSidebarLayout && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div
              className="fixed inset-0 bg-slate-950/50"
              onClick={() => setMobileMenuOpen(false)}
            />
            <aside className="relative w-64 max-w-[80vw] bg-[#0C1B2A] text-slate-100 h-full flex flex-col z-10">
              <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
                <span className="font-display text-base font-bold text-white">Bina Aquatik SC</span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 text-slate-300 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
                {visibleNav.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => switchView(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg cursor-pointer ${
                      activeView === item.id ? 'bg-sky-600 text-white' : 'text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                ))}
              </nav>
              <div className="p-4 border-t border-white/10">
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 bg-white/10 rounded-lg cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" /> Keluar
                </button>
              </div>
            </aside>
          </div>
        )}

        {/* Main Viewport */}
        <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {authError && (
            <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs font-medium text-rose-800 flex flex-wrap items-center justify-between gap-2">
              <span>{authError}</span>
              {currentUser && !isAdmin && !isCoach && (
                <button
                  type="button"
                  onClick={() => handleCoachSignIn(true)}
                  className="px-2.5 py-1 bg-white border border-rose-300 rounded-md text-xs font-semibold text-rose-800 hover:bg-rose-100 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Ganti Akun Google
                </button>
              )}
            </div>
          )}

          {loadError && (
            <div className="mb-4 p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs font-medium text-amber-900 flex items-center justify-between gap-3">
              <span>{loadError}</span>
              <button
                type="button"
                onClick={loadAllData}
                className="px-3 py-1 bg-white border border-amber-300 rounded-md text-xs font-semibold hover:bg-amber-100 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Muat Ulang
              </button>
            </div>
          )}

          {loadingData && members.length === 0 && (
            <p className="mb-3 text-xs text-slate-500">Menyinkronkan data terbaru dari server...</p>
          )}

          <>
              {activeView === 'portal' && (
                <ParentPortalView
                  members={members}
                  pbRecords={pbRecords}
                  attendance={attendance}
                  evaluations={evaluations}
                  reportCards={reportCards}
                  schedules={schedules}
                  events={events}
                  announcements={announcements}
                  coaches={coaches}
                  feePackages={feePackages}
                  galleryVideos={galleryVideos}
                  invoices={invoices}
                  clubMeta={clubMeta}
                  currentUser={
                    currentUser
                      ? {
                          uid: currentUser.uid,
                          email: currentUser.email,
                          displayName: currentUser.displayName,
                          emailVerified: currentUser.emailVerified,
                        }
                      : null
                  }
                  onRequestSignIn={handleSignIn}
                  onRefreshData={loadAllData}
                />
              )}

              {activeView === 'dashboard' && isAdmin && (
                <DashboardView
                  members={members}
                  pbRecords={pbRecords}
                  invoices={invoices}
                  schedules={schedules}
                  events={events}
                  announcements={announcements}
                  registrations={registrations}
                  clubMeta={clubMeta}
                  attendance={attendance}
                  coachHonors={coachHonors}
                  onNavigate={(v) => switchView(v as AppView)}
                  onRefreshData={loadAllData}
                />
              )}

              {activeView === 'schedules' && (isCoach || isAdmin) && (
                <CoachSchedulesView
                  schedules={schedules}
                  coaches={coaches}
                  coachName={coachAccount?.name || currentUser?.displayName || ''}
                  onRefreshData={loadAllData}
                />
              )}

              {activeView === 'members' && (isAdmin || isCoach) && (
                <MembersView
                  members={members}
                  attendance={attendance}
                  coaches={coaches}
                  memberContacts={isAdmin ? memberContacts : {}}
                  readOnly={isCoachOnly}
                  actorEmail={isAdmin ? currentUser?.email || '' : ''}
                  actorName={isAdmin ? currentUser?.displayName || 'Admin' : ''}
                  actorUid={isAdmin ? currentUser?.uid || '' : ''}
                  onRefreshData={loadAllData}
                />
              )}

              {activeView === 'attendance' && (isAdmin || isCoach) && (
                <AttendanceView
                  members={members}
                  attendance={attendance}
                  schedules={schedules}
                  coachHonors={isAdmin ? coachHonors : []}
                  deletionLogs={isAdmin ? deletionLogs : []}
                  resolvedAuditSessions={isAdmin ? resolvedAuditSessions : []}
                  memberContacts={isAdmin ? memberContacts : {}}
                  coachAccounts={isAdmin ? coachAccounts : []}
                  coaches={coaches}
                  isCoachOnly={isCoachOnly}
                  coachId={currentUser?.uid || undefined}
                  coachEmail={currentUser?.email || undefined}
                  coachDisplayName={
                    isCoachOnly
                      ? coachAccount?.name || currentUser?.displayName || undefined
                      : currentUser?.displayName || 'Admin'
                  }
                  assignedLevels={isCoachOnly ? coachAccount?.assignedLevels : undefined}
                  honorRates={isCoachOnly ? coachAccount?.honorRates : undefined}
                  onRefreshData={loadAllData}
                />
              )}

              {activeView === 'reportCards' && (isAdmin || isCoach) && (
                <ReportCardsView
                  members={members}
                  attendance={attendance}
                  reportCards={reportCards}
                  isCoachOnly={isCoachOnly}
                  coachDisplayName={isCoachOnly ? coachAccount?.name || currentUser?.displayName || undefined : undefined}
                  onRefreshData={loadAllData}
                />
              )}

              {activeView === 'pb' && isAdmin && (
                <PbRecordsView
                  members={members}
                  pbRecords={pbRecords}
                  onRefreshData={loadAllData}
                />
              )}

              {activeView === 'evaluations' && (isAdmin || isCoach) && (
                <EvaluationsView
                  members={members}
                  evaluations={evaluations}
                  isCoachOnly={isCoachOnly}
                  coachDisplayName={isCoachOnly ? coachAccount?.name || currentUser?.displayName || undefined : undefined}
                  onRefreshData={loadAllData}
                />
              )}

              {activeView === 'finance' && isAdmin && (
                <FinanceView
                  members={members}
                  invoices={invoices}
                  onRefreshData={loadAllData}
                />
              )}

              {activeView === 'coachHonors' && isAdmin && (
                <CoachHonorView
                  honors={coachHonors}
                  coachAccounts={coachAccounts}
                  coaches={coaches}
                  attendance={attendance}
                  members={members}
                  onGoToCoachAccounts={() => switchView('coachAccounts')}
                  onRefreshData={loadAllData}
                />
              )}

              {activeView === 'club' && isAdmin && (
                <ClubInfoView
                  members={members}
                  memberContacts={memberContacts}
                  schedules={schedules}
                  events={events}
                  announcements={announcements}
                  coaches={coaches}
                  feePackages={feePackages}
                  galleryVideos={galleryVideos}
                  registrations={registrations}
                  clubMeta={clubMeta}
                  onRefreshData={loadAllData}
                />
              )}

              {activeView === 'coachAccounts' && isAdmin && (
                <CoachAccountsView
                  coachAccounts={coachAccounts}
                  adminEmail={currentUser?.email || ''}
                  onRefreshData={loadAllData}
                />
              )}
            </>
        </main>

        {/* Quiet Footer */}
        <footer className="no-print border-t border-slate-200 bg-white px-4 sm:px-6 lg:px-8 py-5 mt-8">
          <div className="max-w-[1280px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
            <p>© {new Date().getFullYear()} {clubMeta?.clubName || 'Bina Aquatik SC'} · Pembinaan Renang Pemula hingga Atlet</p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <PWAInstallButton compact />
              {!isAdmin && !isCoach && (
                <button
                  type="button"
                  onClick={() => handleCoachSignIn(false)}
                  className="text-sky-700 hover:underline font-medium cursor-pointer"
                >
                  Login Pelatih
                </button>
              )}
              <p>{clubMeta?.poolAddress || 'Sistem Administrasi & Portal Orang Tua Online'}</p>
            </div>
          </div>
        </footer>
      </div>
      <FloatingWhatsApp
        phone={clubMeta?.whatsappNumber || clubMeta?.adminContact}
        clubName={clubMeta?.clubName}
      />
      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ClubApp />
    </ErrorBoundary>
  );
}
