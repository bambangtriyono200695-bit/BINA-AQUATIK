import React from 'react';
import { Calendar } from 'lucide-react';
import type { Schedule } from '../types/club';
import { EmptyState } from './UI';

interface CoachSchedulesViewProps {
  schedules: Schedule[];
}

export function CoachSchedulesView({ schedules }: CoachSchedulesViewProps) {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Jadwal Latihan</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Daftar jadwal latihan mingguan Bina Aquatik SC (akses lihat untuk pelatih).
        </p>
      </div>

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
