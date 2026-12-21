export interface YearMonth {
  readonly year: number;
  readonly month: number;
}

const MONTH_PATTERN = /^(\d{4})-(\d{2})$/;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const;

// 'YYYY-MM' to a year and a month from 1 to 12.
export function parseMonth(value: string): YearMonth | null {
  const match = MONTH_PATTERN.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  return month >= 1 && month <= 12 ? { year, month } : null;
}

export function formatMonth(value: YearMonth): string {
  return `${value.year}-${String(value.month).padStart(2, '0')}`;
}

// A running month count, so the difference of two months is the number of months between them.
export function monthNumber(value: YearMonth): number {
  return value.year * 12 + value.month - 1;
}

export function monthName(month: number): string {
  return MONTHS[(((month - 1) % 12) + 12) % 12] ?? '';
}

export function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

// SARS names a tax year by the year in which it ends.
export function taxYearOf(value: YearMonth, startMonth: number): number {
  if (startMonth === 1) return value.year;
  return value.month >= startMonth ? value.year + 1 : value.year;
}

// The calendar month of month "offset" (0 to 11) of a tax year.
export function monthOfTaxYear(endYear: number, startMonth: number, offset: number): YearMonth {
  const startYear = startMonth === 1 ? endYear : endYear - 1;
  const month = startMonth + offset;
  return month > 12 ? { year: startYear + 1, month: month - 12 } : { year: startYear, month };
}

export function monthLabel(value: YearMonth): string {
  return `${monthName(value.month)} ${value.year}`;
}

export function todayMonth(date: Date): YearMonth {
  return { year: date.getFullYear(), month: date.getMonth() + 1 };
}
