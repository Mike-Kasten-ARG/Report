"use client";

import { useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  applyReportingPeriodParams,
  calendarMonthOptions,
  fiscalPeriodOptions,
  fiscalYearOptions,
  resolveReportingPeriod,
  type ReportingPeriod,
} from "../lib/financial-reporting";

const SELECT_CLASS =
  "min-h-11 rounded-lg border border-m-border bg-m-dark px-3 py-2 text-sm text-m-text normal-case tracking-normal focus:border-m-accent focus:outline-none focus:ring-2 focus:ring-m-accent/25";

function PeriodSelect({
  title,
  value,
  options,
  onChange,
  testId,
}: {
  title: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  testId: string;
}) {
  return (
    <label className="flex min-w-[10rem] flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
      {title}
      <select
        value={value}
        onChange={function (e) {
          onChange(e.target.value);
        }}
        className={SELECT_CLASS}
        title={title}
        data-testid={testId}
      >
        {!options.length ? <option value="">No GL periods</option> : null}
        {value &&
        options.every(function (opt) {
          return opt.value !== value;
        }) ? (
          <option value={value}>{value}</option>
        ) : null}
        {options.map(function (opt) {
          return (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          );
        })}
      </select>
    </label>
  );
}

export default function FinancialPeriodSelector({
  catalog,
  period,
}: {
  catalog: ReportingPeriod[];
  period: ReportingPeriod | null;
}) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const write = useCallback(
    function (next: ReportingPeriod) {
      const params = new URLSearchParams(searchParams.toString());
      applyReportingPeriodParams(params, next);
      const qs = params.toString();
      router.replace(qs ? pathname + "?" + qs : pathname);
    },
    [pathname, router, searchParams]
  );

  function onCalendar(calendarKey: string) {
    const next = resolveReportingPeriod(catalog, {
      periodKey: "",
      calendarKey: calendarKey,
      fiscalYear: null,
      fiscalPeriod: null,
    });
    if (next) write(next);
  }

  function onFiscalYear(yearRaw: string) {
    const year = parseInt(yearRaw, 10);
    const keepPeriod = period && period.fiscalYear === year ? period.fiscalPeriod : 0;
    const next = resolveReportingPeriod(catalog, {
      periodKey: "",
      calendarKey: "",
      fiscalYear: year,
      fiscalPeriod: keepPeriod || null,
    });
    if (next) write(next);
  }

  function onFiscalPeriod(periodRaw: string) {
    const fiscalPeriod = parseInt(periodRaw, 10);
    const year = period ? period.fiscalYear : catalog[0] && catalog[0].fiscalYear;
    const next = resolveReportingPeriod(catalog, {
      periodKey: "",
      calendarKey: "",
      fiscalYear: year || null,
      fiscalPeriod: fiscalPeriod || null,
    });
    if (next) write(next);
  }

  const monthOpts = calendarMonthOptions(catalog);
  const yearOpts = fiscalYearOptions(catalog);
  const periodOpts = fiscalPeriodOptions(catalog, period ? period.fiscalYear : 0);

  return (
    <div className="flex flex-wrap items-end gap-3" data-testid="financial-period-selector">
      <PeriodSelect
        title="Calendar month"
        value={period ? period.calendarKey : ""}
        options={monthOpts}
        onChange={onCalendar}
        testId="financial-period-calendar"
      />
      <PeriodSelect
        title="Fiscal year"
        value={period ? String(period.fiscalYear) : ""}
        options={yearOpts}
        onChange={onFiscalYear}
        testId="financial-period-fiscal-year"
      />
      <PeriodSelect
        title="Fiscal period"
        value={period ? String(period.fiscalPeriod) : ""}
        options={periodOpts}
        onChange={onFiscalPeriod}
        testId="financial-period-fiscal-period"
      />
    </div>
  );
}
