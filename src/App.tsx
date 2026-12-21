import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  CalendarCheck,
  ClipboardCheck,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Settings2,
  Timer,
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
  fetchClubMeta,
  fetchInvoices,
  fetchPublicAnnouncements,
  fetchPublicAttendance,
  fetchPublicCoaches,
  fetchPublicEvaluations,
  fetchPublicEvents,
  fetchPublicMembers,
  fetchPublicPbRecords,
  fetchPublicSchedules,
  fetchRegistrations,
  upsertUserProfile,
} from './services/clubService';
import type {
  Announcement,
  Attendance,
  ClubMeta,
  Coach,
  Evaluation,
  Invoice,
  Member,
  PbRecord,
  Registration,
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
import { FinanceView } from './components/FinanceView';
import { ClubInfoView } from './components/ClubInfoView';

type AppView =
  | 'portal'
  | 'dashboard'
  | 'members'
  | 'attendance'
  | 'pb'
  | 'evaluations'
  | 'finance'
  | 'club';

function ClubApp() {
  const [authReady, setAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [activeView, setActiveView] = useState<AppView>('portal');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loadingData, setLoadingData] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  // Club State
  const [members, setMembers] = useState<Member[]>([]);
  const [pbRecords, setPbRecords] = useState<PbRecord[]>([]);
  const [attendance, setAttendance] = useState<Attendance[]>([]);
  const [evaluations, setEvaluations] = useState<Evaluation[]>([]);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [events, setEvents] = useState<SwimEvent[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [coaches, setCoaches] = useState<Coach[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [clubMeta, setClubMeta] = useState<ClubMeta | null>(null);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);
      if (user) {
        const emailMatch =
          user.emailVerified && user.email === BOOTSTRAPPED_ADMIN_EMAIL;
        const staffDoc = await checkIsAdminUser(user.uid);
        const adminFlag = emailMatch || staffDoc;
        setIsAdmin(adminFlag);
        if (user.emailVerified && user.email) {
          await upsertUserProfile({
            uid: user.uid,
            email: user.email,
            displayName: user.displayName || 'Orang Tua',
          });
        }
      } else {
        setIsAdmin(false);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const loadAllData = useCallback(async () => {
    setLoadingData(true);
    try {
      const [
        mbrs,
        pbs,
        atts,
        evls,
        schs,
        evts,
        anns,
        cchs,
        meta,
      ] = await Promise.all([
        fetchPublicMembers(),
        fetchPublicPbRecords(),
        fetchPublicAttendance(),
        fetchPublicEvaluations(),
        fetchPublicSchedules(),
        fetchPublicEvents(),
        fetchPublicAnnouncements(),
        fetchPublicCoaches(),
        fetchClubMeta(),
      ]);

      setMembers(mbrs);
      setPbRecords(pbs);
      setAttendance(atts);
      setEvaluations(evls);
      setSchedules(schs);
      setEvents(evts);
      setAnnouncements(anns);
      setCoaches(cchs);
      setClubMeta(meta);

      if (currentUser && currentUser.emailVerified) {
        const [invs, regs] = await Promise.all([
          fetchInvoices({
            isAdmin,
            userEmail: currentUser.email?.toLowerCase() || null,
            userId: currentUser.uid,
          }),
          fetchRegistrations({
            isAdmin,
            userId: currentUser.uid,
          }),
        ]);
        setInvoices(invs);
        setRegistrations(regs);
      } else {
        setInvoices([]);
        setRegistrations([]);
      }
    } finally {
      setLoadingData(false);
    }
  }, [currentUser, isAdmin]);

  useEffect(() => {
    if (!authReady) return;
    loadAllData();
  }, [authReady, loadAllData]);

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

  const handleSignOut = async () => {
    await signOutUser();
    setActiveView('portal');
  };

  const navItems: { id: AppView; label: string; icon: React.ReactNode; adminOnly?: boolean }[] = [
    { id: 'portal', label: 'Portal Orang Tua', icon: <Waves className="w-4 h-4" /> },
    { id: 'dashboard', label: 'Ringkasan Klub', icon: <LayoutDashboard className="w-4 h-4" />, adminOnly: true },
    { id: 'members', label: 'Anggota & Atlet', icon: <Users className="w-4 h-4" />, adminOnly: true },
    { id: 'attendance', label: 'Absensi & Sesi', icon: <CalendarCheck className="w-4 h-4" />, adminOnly: true },
    { id: 'pb', label: 'Catatan PB', icon: <Timer className="w-4 h-4" />, adminOnly: true },
    { id: 'evaluations', label: 'Evaluasi & Rapor', icon: <ClipboardCheck className="w-4 h-4" />, adminOnly: true },
    { id: 'finance', label: 'Keuangan & SPP', icon: <Wallet className="w-4 h-4" />, adminOnly: true },
    { id: 'club', label: 'Jadwal & Klub', icon: <Settings2 className="w-4 h-4" />, adminOnly: true },
  ];

  const visibleNav = navItems.filter((item) => !item.adminOnly || isAdmin);

  const switchView = (view: AppView) => {
    setActiveView(view);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Show crisp public top-bar layout for parents OR full sidebar workspace for admin/pelatih
  const showSidebarLayout = isAdmin;

  return (
    <div className="min-h-screen bg-[#F6F8FB] flex flex-col lg:flex-row">
      {/* Desktop Admin Sidebar */}
      {showSidebarLayout && (
        <aside className="no-print hidden lg:flex lg:flex-col lg:w-60 bg-[#0C1B2A] text-slate-100 shrink-0 sticky top-0 h-screen">
          <div className="px-5 py-5 border-b border-white/10">
            <button
              type="button"
              onClick={() => switchView('portal')}
              className="text-left cursor-pointer"
            >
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
                  {currentUser.displayName || 'Admin Klub'}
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
              className="font-display text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Bina Aquatik SC
            </button>
          </div>

          {/* Zone 2: Clean Text Nav Links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            {showSidebarLayout ? (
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

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center shrink-0">
            {currentUser ? (
              showSidebarLayout ? (
                <button
                  type="button"
                  onClick={() => switchView(activeView === 'portal' ? 'dashboard' : 'portal')}
                  className="px-4 py-2 text-xs font-semibold text-white bg-sky-600 rounded-lg hover:bg-sky-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {activeView === 'portal' ? 'Panel Admin' : 'Lihat Portal Wali'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Keluar
                </button>
              )
            ) : (
              <button
                type="button"
                onClick={handleSignIn}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-sky-600 rounded-lg hover:bg-sky-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                Masuk Google
              </button>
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
            <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs font-medium text-rose-800">
              {authError}
            </div>
          )}

          {loadingData && members.length === 0 ? (
            <div className="space-y-4">
              <div className="h-44 bg-white border border-slate-200 rounded-xl animate-pulse" />
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse" />
                <div className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse" />
                <div className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse" />
              </div>
            </div>
          ) : (
            <>
              {activeView === 'portal' && (
                <ParentPortalView
                  members={members}
                  pbRecords={pbRecords}
                  attendance={attendance}
                  evaluations={evaluations}
                  schedules={schedules}
                  events={events}
                  announcements={announcements}
                  coaches={coaches}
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
                  onNavigate={(v) => switchView(v as AppView)}
                  onRefreshData={loadAllData}
                />
              )}

              {activeView === 'members' && isAdmin && (
                <MembersView
                  members={members}
                  coaches={coaches}
                  onRefreshData={loadAllData}
                />
              )}

              {activeView === 'attendance' && isAdmin && (
                <AttendanceView
                  members={members}
                  attendance={attendance}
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

              {activeView === 'evaluations' && isAdmin && (
                <EvaluationsView
                  members={members}
                  evaluations={evaluations}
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

              {activeView === 'club' && isAdmin && (
                <ClubInfoView
                  schedules={schedules}
                  events={events}
                  announcements={announcements}
                  coaches={coaches}
                  registrations={registrations}
                  clubMeta={clubMeta}
                  onRefreshData={loadAllData}
                />
              )}
            </>
          )}
        </main>

        {/* Quiet Footer */}
        <footer className="no-print border-t border-slate-200 bg-white px-4 sm:px-6 lg:px-8 py-5 mt-8">
          <div className="max-w-[1280px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
            <p>© {new Date().getFullYear()} {clubMeta?.clubName || 'Bina Aquatik SC'} · Pembinaan Renang Pemula hingga Atlet</p>
            <p>{clubMeta?.poolAddress || 'Sistem Administrasi & Portal Orang Tua Online'}</p>
          </div>
        </footer>
      </div>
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
