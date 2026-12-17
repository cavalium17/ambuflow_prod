import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  BarChart,
  Bar,
  Area,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  Cell
} from 'recharts';
import {
  BarChart3,
  TrendingUp,
  TrendingDown,
  Clock,
  Calendar,
  ArrowUpRight
} from 'lucide-react';
import { Shift, ServiceStatus, AppTab } from '../types';
import {
  calculateTotalDurationMinutes,
  getLocalDateString,
  parseLocalDate
} from '../src/lib/dateUtils';

type TimeRangeMode = '6m' | '12m' | 'year';
type OvertimeViewMode = 'stacked' | 'overtimeOnly';

interface ChartsTabProps {
  darkMode?: boolean;
  shifts: Shift[];
  appCurrentTime: Date;
  activeShiftId?: string | null;
  status?: ServiceStatus;
  weeklyContractHours: number;
  payRateMode: '100_percent' | '90_percent';
  workRegime: string;
  overtimeMode?: 'weekly' | 'biweekly' | 'modulation' | 'annualized';
  cpCalculationMode?: '25' | '30';
  setActiveTab: React.Dispatch<React.SetStateAction<AppTab>>;
}

interface MonthlyChartDatum {
  monthKey: string;
  monthShort: string;
  monthFull: string;
  totalMinutes: number;
  workedMinutes: number;
  creditedMinutes: number;
  normalMinutes: number;
  overtime25Minutes: number;
  overtime50Minutes: number;
  overtimeTotalMinutes: number;
  nightMinutes: number;
  targetMinutes: number;
  varianceMinutes: number;
  shiftsCount: number;
  totalHours: number;
  workedHours: number;
  creditedHours: number;
  normalHours: number;
  overtime25Hours: number;
  overtime50Hours: number;
  overtimeTotalHours: number;
  nightHours: number;
  targetHours: number;
  varianceHours: number;
  isCurrentMonth: boolean;
}

const formatMinutes = (totalMin: number): string => {
  const sign = totalMin < 0 ? '-' : '';
  const abs = Math.round(Math.abs(totalMin));
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `${sign}${h}h${m.toString().padStart(2, '0')}`;
};

const formatHoursDecimal = (minutes: number): number => {
  return Number((minutes / 60).toFixed(2));
};

const calculateOverlap = (s1: number, e1: number, s2: number, e2: number): number => {
  return Math.max(0, Math.min(e1, e2) - Math.max(s1, s2));
};

const getMondayStart = (date: Date): Date => {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  d.setDate(diff);
  return d;
};

interface ShiftComputedStats {
  workedMinutes: number;
  creditedMinutes: number;
  nightMinutes: number;
  isWorkShift: boolean;
}

const computeShiftMinutes = (
  shift: Shift,
  activeShiftId: string | null | undefined,
  status: ServiceStatus | undefined,
  currentTime: Date,
  payRateMode: '100_percent' | '90_percent',
  weeklyContractHours: number,
  cpCalculationMode: '25' | '30'
): ShiftComputedStats => {
  const isCP =
    shift.isCP === true ||
    (shift as any).isCP === 'true' ||
    shift.type === 'CP' ||
    (shift as any).absenceType === 'CP' ||
    shift.leaveType === 'CP';

  const isFerie =
    shift.isFerieChome === true ||
    (shift as any).isFerieChome === 'true' ||
    shift.type === 'FERIE';

  if (isCP || isFerie) {
    return {
      workedMinutes: 0,
      creditedMinutes: 420,
      nightMinutes: 0,
      isWorkShift: false
    };
  }

  if (shift.isLeave || shift.vehicle === 'CONGÉ') {
    if (shift.leaveType === 'CSS') {
      return { workedMinutes: 0, creditedMinutes: 0, nightMinutes: 0, isWorkShift: false };
    }
    if (shift.leaveType === 'SOLIDARITE' || shift.isUnpaidButCounted) {
      return {
        workedMinutes: 0,
        creditedMinutes: Math.round((shift.hours || 5) * 60),
        nightMinutes: 0,
        isWorkShift: false
      };
    }
    const baseHours = weeklyContractHours || 35;
    const hoursPerDay = baseHours / (cpCalculationMode === '25' ? 5 : 6);
    return {
      workedMinutes: 0,
      creditedMinutes: Math.round(hoursPerDay * 60),
      nightMinutes: 0,
      isWorkShift: false
    };
  }

  if (shift.start && shift.start !== '--:--' && shift.end && shift.end !== '--:--') {
    const [h1, m1] = shift.start.split(':').map((v) => parseInt(v, 10) || 0);
    const [h2, m2] = shift.end.split(':').map((v) => parseInt(v, 10) || 0);
    const startMin = h1 * 60 + m1;
    const endMin = h2 * 60 + m2;
    let amplitudeMin = endMin - startMin;
    if (amplitudeMin < 0) amplitudeMin += 1440;

    const workedMinutes =
      payRateMode === '90_percent'
        ? Math.round(amplitudeMin * 0.9)
        : calculateTotalDurationMinutes(shift);

    const sStart = startMin;
    const sEnd = endMin < startMin ? endMin + 1440 : endMin;
    let nightMinutes = 0;
    nightMinutes += calculateOverlap(sStart, sEnd, 0, 300);
    nightMinutes += calculateOverlap(sStart, sEnd, 1320, 1440);
    nightMinutes += calculateOverlap(sStart, sEnd, 1440, 1740);
    nightMinutes += calculateOverlap(sStart, sEnd, 2760, 2880);

    return {
      workedMinutes: Math.max(0, workedMinutes),
      creditedMinutes: 0,
      nightMinutes: Math.max(0, nightMinutes),
      isWorkShift: true
    };
  }

  if (activeShiftId && shift.id === activeShiftId && shift.start && shift.start !== '--:--') {
    const [h1, m1] = shift.start.split(':').map((v) => parseInt(v, 10) || 0);
    const [year, month, day] = shift.day.split('-').map(Number);
    if (!year || !month || !day || isNaN(year) || isNaN(month) || isNaN(day)) {
      return { workedMinutes: 0, creditedMinutes: 0, nightMinutes: 0, isWorkShift: false };
    }
    const startDate = new Date(year, month - 1, day, h1, m1, 0, 0);

    const isInBreak = status === ServiceStatus.BREAK;
    const lastBreak =
      isInBreak && shift.breaks && shift.breaks.length > 0
        ? shift.breaks[shift.breaks.length - 1]
        : null;

    let endDate = new Date(currentTime);
    if (isInBreak && lastBreak?.start) {
      const [hb, mb] = lastBreak.start.split(':').map((v) => parseInt(v, 10) || 0);
      endDate = new Date(year, month - 1, day, hb, mb, 0, 0);
      if (endDate.getTime() < startDate.getTime()) {
        endDate.setDate(endDate.getDate() + 1);
      }
    }

    let durationMin = Math.max(0, Math.floor((endDate.getTime() - startDate.getTime()) / 60000));
    if (payRateMode === '90_percent') {
      durationMin = Math.round(durationMin * 0.9);
    } else if (shift.breaks) {
      shift.breaks.forEach((b) => {
        if (b.end !== '--:--' && b.id !== lastBreak?.id) {
          const rawDur = Number(b.duration) || 0;
          const accountedDur = b.isMeal
            ? Math.max(30, Math.min(90, rawDur))
            : Math.max(20, Math.min(90, rawDur));
          durationMin -= Math.min(90, accountedDur);
        }
      });
    }

    return {
      workedMinutes: Math.max(0, durationMin),
      creditedMinutes: 0,
      nightMinutes: 0,
      isWorkShift: true
    };
  }

  return { workedMinutes: 0, creditedMinutes: 0, nightMinutes: 0, isWorkShift: false };
};

interface ChartTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: MonthlyChartDatum }>;
  darkMode: boolean;
  variant: 'trend' | 'overtime' | 'variance';
}

const MonthlyTooltip: React.FC<ChartTooltipProps> = ({ active, payload, darkMode, variant }) => {
  if (!active || !payload || !payload.length) return null;
  const item = payload[0].payload;

  return (
    <div
      className={`px-3.5 py-3 rounded-2xl border shadow-xl text-xs min-w-[195px] ${
        darkMode
          ? 'bg-slate-900/95 border-white/10 text-slate-100'
          : 'bg-white/95 border-slate-200 text-slate-900'
      }`}
    >
      <div className="flex items-center justify-between gap-3 mb-2">
        <span className="font-bold capitalize">{item.monthFull}</span>
        {item.isCurrentMonth && (
          <span className="text-[10px] font-semibold text-indigo-500">En cours</span>
        )}
      </div>

      {variant === 'trend' && (
        <div className="space-y-1.5 tabular-nums">
          <div className="flex items-center justify-between gap-4">
            <span className={darkMode ? 'text-slate-400' : 'text-slate-500'}>Total effectif</span>
            <span className="font-black text-indigo-500">{formatMinutes(item.totalMinutes)}</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className={darkMode ? 'text-slate-400' : 'text-slate-500'}>Travail terrain</span>
            <span className="font-semibold">{formatMinutes(item.workedMinutes)}</span>
          </div>
          {item.creditedMinutes > 0 && (
            <div className="flex items-center justify-between gap-4">
              <span className={darkMode ? 'text-slate-400' : 'text-slate-500'}>CP / Férié</span>
              <span className="font-semibold text-amber-500">{formatMinutes(item.creditedMinutes)}</span>
            </div>
          )}
          <div className={`pt-1.5 mt-1 border-t flex items-center justify-between gap-4 ${darkMode ? 'border-white/10' : 'border-slate-100'}`}>
            <span className={darkMode ? 'text-slate-400' : 'text-slate-500'}>Écart contrat</span>
            <span className={`font-bold ${item.varianceMinutes >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
              {item.varianceMinutes >= 0 ? '+' : ''}
              {formatMinutes(item.varianceMinutes)}
            </span>
          </div>
        </div>
      )}

      {variant === 'overtime' && (
        <div className="space-y-1.5 tabular-nums">
          <div className="flex items-center justify-between gap-4">
            <span className={darkMode ? 'text-slate-400' : 'text-slate-500'}>Heures normales</span>
            <span className="font-semibold">{formatMinutes(item.normalMinutes)}</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-amber-500 font-medium">HS +25%</span>
            <span className="font-bold text-amber-500">{formatMinutes(item.overtime25Minutes)}</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-rose-500 font-medium">HS +50%</span>
            <span className="font-bold text-rose-500">{formatMinutes(item.overtime50Minutes)}</span>
          </div>
          <div className={`pt-1.5 mt-1 border-t flex items-center justify-between gap-4 ${darkMode ? 'border-white/10' : 'border-slate-100'}`}>
            <span className={darkMode ? 'text-slate-400' : 'text-slate-500'}>Total heures sup.</span>
            <span className="font-black text-amber-500">{formatMinutes(item.overtimeTotalMinutes)}</span>
          </div>
        </div>
      )}

      {variant === 'variance' && (
        <div className="space-y-1.5 tabular-nums">
          <div className="flex items-center justify-between gap-4">
            <span className={darkMode ? 'text-slate-400' : 'text-slate-500'}>Réalisé</span>
            <span className="font-semibold">{formatMinutes(item.totalMinutes)}</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className={darkMode ? 'text-slate-400' : 'text-slate-500'}>Base contrat</span>
            <span className="font-semibold">{formatMinutes(item.targetMinutes)}</span>
          </div>
          <div className={`pt-1.5 mt-1 border-t flex items-center justify-between gap-4 ${darkMode ? 'border-white/10' : 'border-slate-100'}`}>
            <span className={darkMode ? 'text-slate-400' : 'text-slate-500'}>Solde mensuel</span>
            <span className={`font-black ${item.varianceMinutes >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
              {item.varianceMinutes >= 0 ? '+' : ''}
              {formatMinutes(item.varianceMinutes)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};

export const ChartsTab: React.FC<ChartsTabProps> = ({
  darkMode = false,
  shifts,
  appCurrentTime,
  activeShiftId,
  status,
  weeklyContractHours,
  payRateMode,
  workRegime,
  overtimeMode = 'weekly',
  cpCalculationMode = '25',
  setActiveTab
}) => {
  const [rangeMode, setRangeMode] = useState<TimeRangeMode>('6m');
  const [overtimeView, setOvertimeView] = useState<OvertimeViewMode>('stacked');
  const [selectedMonthKey, setSelectedMonthKey] = useState<string | null>(null);

  const safeWeeklyHours = Number(weeklyContractHours) > 0 ? Number(weeklyContractHours) : 35;
  const monthlyTargetMinutes = Math.round(((safeWeeklyHours * 52) / 12) * 60);
  const monthlyTargetHours = formatHoursDecimal(monthlyTargetMinutes);
  const isFortnightly = workRegime === 'fortnightly' || overtimeMode === 'biweekly';

  // Agrégation exacte de tous les shifts par semaine (ou quinzaine) puis répartition par mois calendaire
  const { allMonthsMap, hasAnyRecordedData } = useMemo(() => {
    interface EnrichedShift {
      shift: Shift;
      monthKey: string;
      blockKey: string;
      workedMinutes: number;
      creditedMinutes: number;
      nightMinutes: number;
      totalMinutes: number;
      isWorkShift: boolean;
    }

    const enriched: EnrichedShift[] = [];
    const fortnightAnchor = new Date(2024, 0, 1, 0, 0, 0, 0);

    shifts.forEach((shift) => {
      if (!shift || !shift.day) return;
      const stats = computeShiftMinutes(
        shift,
        activeShiftId,
        status,
        appCurrentTime,
        payRateMode,
        safeWeeklyHours,
        cpCalculationMode
      );
      const totalMinutes = stats.workedMinutes + stats.creditedMinutes;
      if (totalMinutes <= 0 && stats.nightMinutes <= 0) return;

      const date = parseLocalDate(shift.day);
      const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      const monday = getMondayStart(date);

      let blockKey = getLocalDateString(monday);
      if (isFortnightly) {
        const diffDays = Math.floor((monday.getTime() - fortnightAnchor.getTime()) / (1000 * 60 * 60 * 24));
        const periodIndex = Math.floor(diffDays / 14);
        const periodStart = new Date(fortnightAnchor);
        periodStart.setDate(fortnightAnchor.getDate() + periodIndex * 14);
        blockKey = getLocalDateString(periodStart);
      }

      enriched.push({
        shift,
        monthKey,
        blockKey,
        workedMinutes: stats.workedMinutes,
        creditedMinutes: stats.creditedMinutes,
        nightMinutes: stats.nightMinutes,
        totalMinutes,
        isWorkShift: stats.isWorkShift
      });
    });

    enriched.sort((a, b) => {
      const dayCmp = a.shift.day.localeCompare(b.shift.day);
      if (dayCmp !== 0) return dayCmp;
      return (a.shift.start || '').localeCompare(b.shift.start || '');
    });

    const periodMultiplier = isFortnightly ? 2 : 1;
    const baseThresholdMin = safeWeeklyHours * 60 * periodMultiplier;
    const tier50ThresholdMin = (safeWeeklyHours + 8) * 60 * periodMultiplier;

    const blockAccumulator = new Map<string, number>();
    const monthTotals = new Map<
      string,
      {
        workedMinutes: number;
        creditedMinutes: number;
        normalMinutes: number;
        overtime25Minutes: number;
        overtime50Minutes: number;
        nightMinutes: number;
        shiftsCount: number;
      }
    >();

    enriched.forEach((item) => {
      const prevCumul = blockAccumulator.get(item.blockKey) || 0;
      const nextCumul = prevCumul + item.totalMinutes;
      blockAccumulator.set(item.blockKey, nextCumul);

      // Découpage progressif des tranches : Heures normales -> HS +25% -> HS +50%
      const normalStart = Math.min(prevCumul, baseThresholdMin);
      const normalEnd = Math.min(nextCumul, baseThresholdMin);
      const normalSlice = Math.max(0, normalEnd - normalStart);

      const ot25Start = Math.max(prevCumul, baseThresholdMin);
      const ot25End = Math.min(nextCumul, tier50ThresholdMin);
      const ot25Slice = Math.max(0, ot25End - ot25Start);

      const ot50Start = Math.max(prevCumul, tier50ThresholdMin);
      const ot50End = nextCumul;
      const ot50Slice = Math.max(0, ot50End - ot50Start);

      const currentMonth = monthTotals.get(item.monthKey) || {
        workedMinutes: 0,
        creditedMinutes: 0,
        normalMinutes: 0,
        overtime25Minutes: 0,
        overtime50Minutes: 0,
        nightMinutes: 0,
        shiftsCount: 0
      };

      currentMonth.workedMinutes += item.workedMinutes;
      currentMonth.creditedMinutes += item.creditedMinutes;
      currentMonth.normalMinutes += normalSlice;
      currentMonth.overtime25Minutes += ot25Slice;
      currentMonth.overtime50Minutes += ot50Slice;
      currentMonth.nightMinutes += item.nightMinutes;
      if (item.isWorkShift) {
        currentMonth.shiftsCount += 1;
      }

      monthTotals.set(item.monthKey, currentMonth);
    });

    return {
      allMonthsMap: monthTotals,
      hasAnyRecordedData: enriched.length > 0
    };
  }, [
    shifts,
    activeShiftId,
    status,
    appCurrentTime,
    payRateMode,
    safeWeeklyHours,
    cpCalculationMode,
    isFortnightly
  ]);

  // Construction de la fenêtre temporelle sélectionnée
  const chartMonths: MonthlyChartDatum[] = useMemo(() => {
    const currentYear = appCurrentTime.getFullYear();
    const currentMonth = appCurrentTime.getMonth();
    const currentMonthKey = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}`;

    const monthDates: Date[] = [];
    if (rangeMode === 'year') {
      for (let m = 0; m < 12; m++) {
        monthDates.push(new Date(currentYear, m, 1));
      }
    } else {
      const count = rangeMode === '12m' ? 12 : 6;
      for (let i = count - 1; i >= 0; i--) {
        monthDates.push(new Date(currentYear, currentMonth - i, 1));
      }
    }

    return monthDates.map((d) => {
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const agg = allMonthsMap.get(key) || {
        workedMinutes: 0,
        creditedMinutes: 0,
        normalMinutes: 0,
        overtime25Minutes: 0,
        overtime50Minutes: 0,
        nightMinutes: 0,
        shiftsCount: 0
      };

      const totalMinutes = agg.workedMinutes + agg.creditedMinutes;
      const overtimeTotalMinutes = agg.overtime25Minutes + agg.overtime50Minutes;
      const varianceMinutes = totalMinutes > 0 ? totalMinutes - monthlyTargetMinutes : 0;

      const shortMonthRaw = d.toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '');
      const shortMonthLabel =
        rangeMode === '12m' || d.getFullYear() !== currentYear
          ? `${shortMonthRaw} ${String(d.getFullYear()).slice(-2)}`
          : shortMonthRaw.charAt(0).toUpperCase() + shortMonthRaw.slice(1);

      return {
        monthKey: key,
        monthShort: shortMonthLabel,
        monthFull: d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }),
        totalMinutes,
        workedMinutes: agg.workedMinutes,
        creditedMinutes: agg.creditedMinutes,
        normalMinutes: agg.normalMinutes,
        overtime25Minutes: agg.overtime25Minutes,
        overtime50Minutes: agg.overtime50Minutes,
        overtimeTotalMinutes,
        nightMinutes: agg.nightMinutes,
        targetMinutes: monthlyTargetMinutes,
        varianceMinutes,
        shiftsCount: agg.shiftsCount,
        totalHours: formatHoursDecimal(totalMinutes),
        workedHours: formatHoursDecimal(agg.workedMinutes),
        creditedHours: formatHoursDecimal(agg.creditedMinutes),
        normalHours: formatHoursDecimal(agg.normalMinutes),
        overtime25Hours: formatHoursDecimal(agg.overtime25Minutes),
        overtime50Hours: formatHoursDecimal(agg.overtime50Minutes),
        overtimeTotalHours: formatHoursDecimal(overtimeTotalMinutes),
        nightHours: formatHoursDecimal(agg.nightMinutes),
        targetHours: monthlyTargetHours,
        varianceHours: formatHoursDecimal(varianceMinutes),
        isCurrentMonth: key === currentMonthKey
      };
    });
  }, [appCurrentTime, rangeMode, allMonthsMap, monthlyTargetMinutes, monthlyTargetHours]);

  const summary = useMemo(() => {
    const activeMonths = chartMonths.filter((m) => m.totalMinutes > 0);
    const totalPeriodMinutes = chartMonths.reduce((acc, m) => acc + m.totalMinutes, 0);
    const totalOvertime25Minutes = chartMonths.reduce((acc, m) => acc + m.overtime25Minutes, 0);
    const totalOvertime50Minutes = chartMonths.reduce((acc, m) => acc + m.overtime50Minutes, 0);
    const totalOvertimeMinutes = totalOvertime25Minutes + totalOvertime50Minutes;
    const totalNightMinutes = chartMonths.reduce((acc, m) => acc + m.nightMinutes, 0);
    const totalVarianceMinutes = activeMonths.reduce((acc, m) => acc + m.varianceMinutes, 0);
    const avgMonthMinutes = activeMonths.length > 0 ? Math.round(totalPeriodMinutes / activeMonths.length) : 0;

    const peakMonth = activeMonths.reduce<MonthlyChartDatum | null>(
      (best, m) => (!best || m.totalMinutes > best.totalMinutes ? m : best),
      null
    );

    const overtimeSharePct =
      totalPeriodMinutes > 0 ? Math.round((totalOvertimeMinutes / totalPeriodMinutes) * 100) : 0;

    // Comparaison mois actuel vs mois précédent dans la fenêtre
    const currentIdx = chartMonths.findIndex((m) => m.isCurrentMonth);
    const currentM = currentIdx >= 0 ? chartMonths[currentIdx] : activeMonths[activeMonths.length - 1];
    const prevM = currentIdx > 0 ? chartMonths[currentIdx - 1] : null;
    const momDeltaMinutes = currentM && prevM ? currentM.totalMinutes - prevM.totalMinutes : 0;

    return {
      activeMonthsCount: activeMonths.length,
      totalPeriodMinutes,
      avgMonthMinutes,
      totalOvertime25Minutes,
      totalOvertime50Minutes,
      totalOvertimeMinutes,
      overtimeSharePct,
      totalNightMinutes,
      totalVarianceMinutes,
      peakMonth,
      momDeltaMinutes,
      hasPrevComparison: !!(currentM && prevM && (currentM.totalMinutes > 0 || prevM.totalMinutes > 0))
    };
  }, [chartMonths]);

  const activeSelectedMonth = useMemo(() => {
    if (!selectedMonthKey) return null;
    return chartMonths.find((m) => m.monthKey === selectedMonthKey) || null;
  }, [chartMonths, selectedMonthKey]);

  const gridStroke = darkMode ? 'rgba(255, 255, 255, 0.06)' : 'rgba(15, 23, 42, 0.07)';
  const axisTickColor = darkMode ? '#94a3b8' : '#64748b';
  const surfaceClass = darkMode
    ? 'bg-slate-900/45 border-white/10'
    : 'bg-white border-slate-200/80 shadow-sm';
  const regimeLabel =
    workRegime === 'fortnightly'
      ? 'Quinzaine'
      : workRegime === 'modulation'
      ? 'Modulation'
      : workRegime === 'annualization'
      ? 'Annualisation'
      : 'Hebdomadaire';

  return (
    <div className="py-2 sm:py-4 space-y-5 sm:space-y-6 animate-fadeIn pb-28 sm:pb-32">
      {/* En-tête de section & filtres temporels */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <BarChart3 size={18} className="text-indigo-500 shrink-0" />
            <h2 className={`text-xl sm:text-2xl font-black tracking-tight truncate ${darkMode ? 'text-white' : 'text-slate-900'}`}>
              Tendances & Heures sup.
            </h2>
          </div>
          <p className={`text-xs sm:text-sm mt-1 tabular-nums ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            Base contrat {safeWeeklyHours}h/sem · Référence {monthlyTargetHours.toFixed(1)}h/mois · Régime {regimeLabel}
          </p>
        </div>

        {/* Sélecteur de période fonctionnel */}
        <div
          role="group"
          aria-label="Période d'analyse"
          className={`inline-flex items-center gap-1 p-1 rounded-2xl border self-start sm:self-auto ${
            darkMode ? 'bg-slate-900/60 border-white/10' : 'bg-slate-100/90 border-slate-200'
          }`}
        >
          {(
            [
              { id: '6m', label: '6 mois' },
              { id: '12m', label: '12 mois' },
              { id: 'year', label: `Année ${appCurrentTime.getFullYear()}` }
            ] as const
          ).map((option) => {
            const active = rangeMode === option.id;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => setRangeMode(option.id)}
                className={`min-h-[40px] px-3 sm:px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-all ${
                  active
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : darkMode
                    ? 'text-slate-400 hover:text-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* État vide si aucune garde enregistrée */}
      {!hasAnyRecordedData ? (
        <section className={`p-8 sm:p-12 rounded-[28px] border text-center space-y-4 ${surfaceClass}`}>
          <div className={`w-12 h-12 mx-auto rounded-2xl flex items-center justify-center ${
            darkMode ? 'bg-indigo-500/10 text-indigo-400' : 'bg-indigo-50 text-indigo-600'
          }`}>
            <BarChart3 size={24} />
          </div>
          <div className="max-w-md mx-auto space-y-1.5">
            <h3 className={`text-base sm:text-lg font-black ${darkMode ? 'text-white' : 'text-slate-900'}`}>
              Aucune donnée d'heures à afficher
            </h3>
            <p className={`text-xs sm:text-sm leading-relaxed ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
              Enregistrez vos premiers services ou ajoutez des gardes dans votre agenda pour visualiser l'évolution mensuelle et vos heures supplémentaires.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('planning')}
            className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-colors whitespace-nowrap"
          >
            <span>Ouvrir l'Agenda</span>
            <ArrowUpRight size={15} />
          </button>
        </section>
      ) : (
        <>
          {/* Bandeau de synthèse 4 KPI (valeurs tabulaires, surface unique) */}
          <div className={`grid grid-cols-2 lg:grid-cols-4 rounded-[24px] sm:rounded-[28px] border divide-y lg:divide-y-0 lg:divide-x ${
            darkMode ? 'bg-slate-900/45 border-white/10 divide-white/10' : 'bg-white border-slate-200/80 divide-slate-100 shadow-sm'
          }`}>
            <div className="p-4 sm:p-5">
              <div className={`text-xs font-medium ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                Cumul période ({summary.activeMonthsCount} mois actifs)
              </div>
              <div className={`text-xl sm:text-2xl font-black tabular-nums mt-1 ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                {formatMinutes(summary.totalPeriodMinutes)}
              </div>
              <div className={`text-xs tabular-nums mt-1 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                Moyenne : {formatMinutes(summary.avgMonthMinutes)} / mois
              </div>
            </div>

            <div className="p-4 sm:p-5">
              <div className={`text-xs font-medium ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                Heures supplémentaires
              </div>
              <div className="text-xl sm:text-2xl font-black tabular-nums mt-1 text-amber-500">
                {formatMinutes(summary.totalOvertimeMinutes)}
              </div>
              <div className={`text-xs tabular-nums mt-1 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                +25% : {formatMinutes(summary.totalOvertime25Minutes)} · +50% : {formatMinutes(summary.totalOvertime50Minutes)}
              </div>
            </div>

            <div className="p-4 sm:p-5">
              <div className={`text-xs font-medium ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                Écart cumulé vs contrat
              </div>
              <div className={`text-xl sm:text-2xl font-black tabular-nums mt-1 flex items-center gap-1.5 ${
                summary.totalVarianceMinutes >= 0 ? 'text-emerald-500' : 'text-rose-500'
              }`}>
                {summary.totalVarianceMinutes >= 0 ? <TrendingUp size={18} /> : <TrendingDown size={18} />}
                <span>
                  {summary.totalVarianceMinutes >= 0 ? '+' : ''}
                  {formatMinutes(summary.totalVarianceMinutes)}
                </span>
              </div>
              <div className={`text-xs tabular-nums mt-1 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                Part HS : {summary.overtimeSharePct}% du temps total
              </div>
            </div>

            <div className="p-4 sm:p-5">
              <div className={`text-xs font-medium ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                Mois le plus chargé & Nuit
              </div>
              <div className={`text-xl sm:text-2xl font-black tabular-nums mt-1 ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                {summary.peakMonth ? formatMinutes(summary.peakMonth.totalMinutes) : '0h00'}
              </div>
              <div className={`text-xs tabular-nums mt-1 capitalize truncate ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                {summary.peakMonth ? summary.peakMonth.monthShort : '—'} · Nuit : {formatMinutes(summary.totalNightMinutes)}
              </div>
            </div>
          </div>

          {/* Graphique principal : Tendance mensuelle des heures travaillées */}
          <section
            aria-label="Tendance mensuelle des heures travaillées"
            className={`p-4 sm:p-6 rounded-[24px] sm:rounded-[32px] border ${surfaceClass}`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
              <div>
                <h3 className={`text-base sm:text-lg font-black tracking-tight ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                  Évolution mensuelle des heures travaillées
                </h3>
                <p className={`text-xs mt-0.5 tabular-nums ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                  Travail terrain, assimilé CP/Férié et courbe de tendance face à l'objectif contractuel
                </p>
              </div>

              {summary.hasPrevComparison && (
                <div className={`inline-flex items-center gap-1.5 text-xs font-bold tabular-nums ${
                  summary.momDeltaMinutes >= 0 ? 'text-emerald-500' : 'text-rose-500'
                }`}>
                  {summary.momDeltaMinutes >= 0 ? <TrendingUp size={15} /> : <TrendingDown size={15} />}
                  <span>
                    {summary.momDeltaMinutes >= 0 ? '+' : ''}
                    {formatMinutes(summary.momDeltaMinutes)} vs mois précédent
                  </span>
                </div>
              )}
            </div>

            <div className="relative h-[250px] sm:h-[300px] w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <ComposedChart
                  data={chartMonths}
                  margin={{ top: 12, right: 8, left: -16, bottom: 0 }}
                  onClick={(state) => {
                    const idx = state?.activeTooltipIndex;
                    if (typeof idx === 'number' && chartMonths[idx]) {
                      setSelectedMonthKey((prev) =>
                        prev === chartMonths[idx].monthKey ? null : chartMonths[idx].monthKey
                      );
                    }
                  }}
                >
                  <defs>
                    <linearGradient id="ambuflowTrendFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#6366f1" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#6366f1" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                  <XAxis
                    dataKey="monthShort"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: axisTickColor, fontSize: 11, fontWeight: 600 }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    unit="h"
                    allowDecimals={false}
                    domain={[0, (dataMax: number) => Math.max(Math.ceil(monthlyTargetHours + 20), Math.ceil(dataMax + 15))]}
                    tick={{ fill: axisTickColor, fontSize: 11, fontWeight: 600 }}
                  />
                  <ReferenceLine
                    y={monthlyTargetHours}
                    stroke="#10b981"
                    strokeDasharray="5 5"
                    strokeWidth={1.5}
                    label={{
                      value: `Contrat ${monthlyTargetHours.toFixed(0)}h`,
                      position: 'insideTopRight',
                      fill: '#10b981',
                      fontSize: 10,
                      fontWeight: 700
                    }}
                  />
                  <Tooltip
                    cursor={{
                      stroke: darkMode ? 'rgba(255,255,255,0.16)' : 'rgba(99,102,241,0.2)',
                      strokeWidth: 1
                    }}
                    content={<MonthlyTooltip darkMode={darkMode} variant="trend" />}
                  />
                  <Area
                    type="monotone"
                    dataKey="totalHours"
                    stroke="none"
                    fill="url(#ambuflowTrendFill)"
                    animationDuration={400}
                  />
                  <Bar
                    dataKey="workedHours"
                    stackId="monthlyHours"
                    fill={darkMode ? '#818cf8' : '#4f46e5'}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={32}
                    animationDuration={400}
                  />
                  <Bar
                    dataKey="creditedHours"
                    stackId="monthlyHours"
                    fill="#f59e0b"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={32}
                    animationDuration={400}
                  />
                  <Line
                    type="monotone"
                    dataKey="totalHours"
                    stroke="#6366f1"
                    strokeWidth={2.5}
                    dot={{ r: 3.5, fill: '#6366f1', strokeWidth: 2, stroke: darkMode ? '#0f172a' : '#ffffff' }}
                    activeDot={{ r: 5.5, fill: '#6366f1', stroke: '#ffffff', strokeWidth: 2 }}
                    animationDuration={450}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>

            <div className={`flex flex-wrap items-center justify-between gap-3 mt-4 pt-3 border-t text-xs ${
              darkMode ? 'border-white/5 text-slate-400' : 'border-slate-100 text-slate-500'
            }`}>
              <div className="flex flex-wrap items-center gap-4">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-indigo-500 inline-block" />
                  <span>Travail terrain</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-amber-500 inline-block" />
                  <span>Assimilé CP / Férié</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-3.5 h-0.5 bg-emerald-500 inline-block" />
                  <span>Référence mensuelle ({monthlyTargetHours.toFixed(1)}h)</span>
                </span>
              </div>
              <span className="tabular-nums opacity-75">Cliquez sur un mois pour le mettre en avant</span>
            </div>
          </section>

          {/* Grille secondaire 2 colonnes : Comparaison HS & Écart au contrat */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 lg:gap-6 items-stretch">
            {/* Comparaison des heures supplémentaires par mois */}
            <section
              aria-label="Comparaison mensuelle des heures supplémentaires"
              className={`p-4 sm:p-6 rounded-[24px] sm:rounded-[32px] border flex flex-col justify-between ${surfaceClass}`}
            >
              <div>
                <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
                  <div>
                    <h3 className={`text-base font-black tracking-tight ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                      Comparaison des heures supplémentaires
                    </h3>
                    <p className={`text-xs mt-0.5 tabular-nums ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                      Répartition par tranches ({isFortnightly ? 'cycle 14j' : 'seuil hebdo'} {safeWeeklyHours}h)
                    </p>
                  </div>

                  <div
                    role="group"
                    aria-label="Mode d'affichage des heures supplémentaires"
                    className={`inline-flex items-center gap-1 p-1 rounded-xl border ${
                      darkMode ? 'bg-slate-950/60 border-white/10' : 'bg-slate-100 border-slate-200'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setOvertimeView('stacked')}
                      className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition-colors ${
                        overtimeView === 'stacked'
                          ? 'bg-indigo-600 text-white'
                          : darkMode
                          ? 'text-slate-400 hover:text-slate-200'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Empilé
                    </button>
                    <button
                      type="button"
                      onClick={() => setOvertimeView('overtimeOnly')}
                      className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition-colors ${
                        overtimeView === 'overtimeOnly'
                          ? 'bg-amber-500 text-slate-950'
                          : darkMode
                          ? 'text-slate-400 hover:text-slate-200'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      HS +25% / +50%
                    </button>
                  </div>
                </div>

                <div className="relative h-[230px] sm:h-[250px] w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <BarChart
                      data={chartMonths}
                      margin={{ top: 10, right: 6, left: -18, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                      <XAxis
                        dataKey="monthShort"
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: axisTickColor, fontSize: 11, fontWeight: 600 }}
                      />
                      <YAxis
                        axisLine={false}
                        tickLine={false}
                        unit="h"
                        allowDecimals={false}
                        tick={{ fill: axisTickColor, fontSize: 11, fontWeight: 600 }}
                      />
                      <Tooltip
                        cursor={{
                          fill: darkMode ? 'rgba(255, 255, 255, 0.04)' : 'rgba(99, 102, 241, 0.05)',
                          radius: 8
                        }}
                        content={<MonthlyTooltip darkMode={darkMode} variant="overtime" />}
                      />
                      {overtimeView === 'stacked' && (
                        <Bar
                          dataKey="normalHours"
                          stackId="ot"
                          fill={darkMode ? '#334155' : '#cbd5e1'}
                          radius={[0, 0, 0, 0]}
                          maxBarSize={28}
                          animationDuration={350}
                        />
                      )}
                      <Bar
                        dataKey="overtime25Hours"
                        stackId={overtimeView === 'stacked' ? 'ot' : undefined}
                        fill="#f59e0b"
                        radius={overtimeView === 'stacked' ? [0, 0, 0, 0] : [6, 6, 0, 0]}
                        maxBarSize={28}
                        animationDuration={350}
                      />
                      <Bar
                        dataKey="overtime50Hours"
                        stackId={overtimeView === 'stacked' ? 'ot' : undefined}
                        fill="#f43f5e"
                        radius={[6, 6, 0, 0]}
                        maxBarSize={28}
                        animationDuration={350}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className={`flex flex-wrap items-center justify-between gap-3 mt-4 pt-3 border-t text-xs ${
                darkMode ? 'border-white/5 text-slate-400' : 'border-slate-100 text-slate-500'
              }`}>
                <div className="flex flex-wrap items-center gap-4">
                  {overtimeView === 'stacked' && (
                    <span className="flex items-center gap-1.5">
                      <span className={`w-2.5 h-2.5 rounded-sm inline-block ${darkMode ? 'bg-slate-700' : 'bg-slate-300'}`} />
                      <span>Heures normales</span>
                    </span>
                  )}
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-amber-500 inline-block" />
                    <span>HS +25%</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-rose-500 inline-block" />
                    <span>HS +50%</span>
                  </span>
                </div>
                <span className="tabular-nums font-semibold">
                  Total HS : {formatMinutes(summary.totalOvertimeMinutes)}
                </span>
              </div>
            </section>

            {/* Écart mensuel au contrat (Surplus / Déficit) */}
            <section
              aria-label="Écart mensuel par rapport au contrat"
              className={`p-4 sm:p-6 rounded-[24px] sm:rounded-[32px] border flex flex-col justify-between ${surfaceClass}`}
            >
              <div>
                <div className="flex items-start justify-between gap-3 mb-4">
                  <div>
                    <h3 className={`text-base font-black tracking-tight ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                      Écart mensuel vs base contrat
                    </h3>
                    <p className={`text-xs mt-0.5 tabular-nums ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                      Solde positif ou négatif par rapport à {monthlyTargetHours.toFixed(1)}h/mois
                    </p>
                  </div>
                  <div className={`text-xs font-bold tabular-nums px-2.5 py-1 rounded-lg ${
                    summary.totalVarianceMinutes >= 0
                      ? 'bg-emerald-500/10 text-emerald-500'
                      : 'bg-rose-500/10 text-rose-500'
                  }`}>
                    {summary.totalVarianceMinutes >= 0 ? '+' : ''}
                    {formatMinutes(summary.totalVarianceMinutes)}
                  </div>
                </div>

                <div className="relative h-[230px] sm:h-[250px] w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <BarChart
                      data={chartMonths}
                      margin={{ top: 10, right: 6, left: -18, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                      <XAxis
                        dataKey="monthShort"
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: axisTickColor, fontSize: 11, fontWeight: 600 }}
                      />
                      <YAxis
                        axisLine={false}
                        tickLine={false}
                        unit="h"
                        allowDecimals={false}
                        tick={{ fill: axisTickColor, fontSize: 11, fontWeight: 600 }}
                      />
                      <ReferenceLine
                        y={0}
                        stroke={darkMode ? 'rgba(148, 163, 184, 0.35)' : 'rgba(100, 116, 139, 0.35)'}
                      />
                      <Tooltip
                        cursor={{
                          fill: darkMode ? 'rgba(255, 255, 255, 0.04)' : 'rgba(99, 102, 241, 0.05)',
                          radius: 8
                        }}
                        content={<MonthlyTooltip darkMode={darkMode} variant="variance" />}
                      />
                      <Bar dataKey="varianceHours" maxBarSize={28} radius={[6, 6, 0, 0]} animationDuration={350}>
                        {chartMonths.map((entry) => {
                          const fill =
                            entry.totalMinutes === 0
                              ? 'transparent'
                              : entry.varianceMinutes >= 0
                              ? '#10b981'
                              : '#f43f5e';
                          return <Cell key={entry.monthKey} fill={fill} />;
                        })}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className={`flex flex-wrap items-center justify-between gap-3 mt-4 pt-3 border-t text-xs ${
                darkMode ? 'border-white/5 text-slate-400' : 'border-slate-100 text-slate-500'
              }`}>
                <div className="flex items-center gap-4">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" />
                    <span>Au-dessus du contrat</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-rose-500 inline-block" />
                    <span>En dessous</span>
                  </span>
                </div>
                <span className="tabular-nums opacity-75">Mois sans garde ignorés</span>
              </div>
            </section>
          </div>

          {/* Tableau récapitulatif mensuel détaillé (chiffres tabulaires) */}
          <section
            aria-label="Tableau comparatif mensuel"
            className={`rounded-[24px] sm:rounded-[32px] border overflow-hidden ${surfaceClass}`}
          >
            <div className={`px-4 sm:px-6 py-4 border-b flex flex-wrap items-center justify-between gap-2 ${
              darkMode ? 'border-white/10' : 'border-slate-100'
            }`}>
              <div className="flex items-center gap-2">
                <Calendar size={16} className="text-indigo-500 shrink-0" />
                <h3 className={`text-sm sm:text-base font-black tracking-tight ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                  Détail comparatif par mois
                </h3>
              </div>
              {activeSelectedMonth && (
                <button
                  type="button"
                  onClick={() => setSelectedMonthKey(null)}
                  className="text-xs font-semibold text-indigo-500 hover:underline whitespace-nowrap"
                >
                  Réinitialiser la sélection ({activeSelectedMonth.monthShort})
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className={`border-b text-[11px] font-bold uppercase tracking-wider ${
                    darkMode ? 'border-white/10 text-slate-400 bg-slate-950/30' : 'border-slate-100 text-slate-500 bg-slate-50/70'
                  }`}>
                    <th className="py-3 px-4 sm:px-6">Mois</th>
                    <th className="py-3 px-3 text-right">Gardes</th>
                    <th className="py-3 px-3 text-right">Effectif</th>
                    <th className="py-3 px-3 text-right">Normal</th>
                    <th className="py-3 px-3 text-right">HS +25%</th>
                    <th className="py-3 px-3 text-right">HS +50%</th>
                    <th className="py-3 px-3 text-right">Nuit</th>
                    <th className="py-3 px-4 sm:px-6 text-right">Écart</th>
                  </tr>
                </thead>
                <tbody className={`divide-y text-xs sm:text-sm tabular-nums ${
                  darkMode ? 'divide-white/5' : 'divide-slate-100'
                }`}>
                  {[...chartMonths].reverse().map((m) => {
                    const isSelected = selectedMonthKey === m.monthKey;
                    return (
                      <tr
                        key={m.monthKey}
                        onClick={() => setSelectedMonthKey((prev) => (prev === m.monthKey ? null : m.monthKey))}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? darkMode
                              ? 'bg-indigo-500/15'
                              : 'bg-indigo-50/80'
                            : darkMode
                            ? 'hover:bg-white/[0.03]'
                            : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="py-3 px-4 sm:px-6 font-bold capitalize whitespace-nowrap">
                          <span className={darkMode ? 'text-slate-100' : 'text-slate-900'}>
                            {m.monthFull}
                          </span>
                          {m.isCurrentMonth && (
                            <span className="ml-2 text-[11px] font-semibold text-indigo-500 normal-case">
                              · En cours
                            </span>
                          )}
                        </td>
                        <td className={`py-3 px-3 text-right ${darkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                          {m.shiftsCount}
                        </td>
                        <td className={`py-3 px-3 text-right font-black ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                          {formatMinutes(m.totalMinutes)}
                        </td>
                        <td className={`py-3 px-3 text-right ${darkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                          {formatMinutes(m.normalMinutes)}
                        </td>
                        <td className={`py-3 px-3 text-right font-semibold ${m.overtime25Minutes > 0 ? 'text-amber-500' : 'opacity-40'}`}>
                          {formatMinutes(m.overtime25Minutes)}
                        </td>
                        <td className={`py-3 px-3 text-right font-semibold ${m.overtime50Minutes > 0 ? 'text-rose-500' : 'opacity-40'}`}>
                          {formatMinutes(m.overtime50Minutes)}
                        </td>
                        <td className={`py-3 px-3 text-right ${m.nightMinutes > 0 ? 'text-indigo-400 font-semibold' : 'opacity-40'}`}>
                          {formatMinutes(m.nightMinutes)}
                        </td>
                        <td className={`py-3 px-4 sm:px-6 text-right font-bold ${
                          m.totalMinutes === 0
                            ? 'opacity-40'
                            : m.varianceMinutes >= 0
                            ? 'text-emerald-500'
                            : 'text-rose-500'
                        }`}>
                          {m.totalMinutes === 0
                            ? '—'
                            : `${m.varianceMinutes >= 0 ? '+' : ''}${formatMinutes(m.varianceMinutes)}`}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <div className={`flex items-center gap-2 text-xs ${darkMode ? 'text-slate-500' : 'text-slate-400'}`}>
            <Clock size={13} className="shrink-0" />
            <span>
              Les tranches d'heures supplémentaires (+25% et +50%) sont calculées par {isFortnightly ? 'quinzaine' : 'semaine civile'} puis ventilées sur le mois correspondant.
            </span>
          </div>
        </>
      )}
    </div>
  );
};

export default ChartsTab;
