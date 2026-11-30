"use client";

import { CalendarDays } from 'lucide-react';
import { useSyncExternalStore, type InputHTMLAttributes } from 'react';
import { displayBirthDate, maskBirthDate, normalizeBirthDate, todayInBrazil } from '@/lib/birth-date';

function subscribeToday(update: () => void) {
  window.addEventListener('focus', update);
  const timer = window.setInterval(update, 60_000);
  return () => { window.removeEventListener('focus', update); window.clearInterval(timer); };
}
const serverToday = () => '';

export function BirthDateInput({ value, onChange, ...control }: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: string; onChange: (value: string) => void;
}) {
  const today = useSyncExternalStore(subscribeToday, todayInBrazil, serverToday);
  return <div className="birth-date-control">
    <input {...control} type="text" inputMode="numeric" value={value} onChange={e => onChange(maskBirthDate(e.target.value))} />
    <label className="birth-calendar" title="Abrir calendário">
      <CalendarDays size={19} aria-hidden="true" />
      <input type="date" className="birth-calendar-native" aria-label="Calendário de data de nascimento" lang="pt-BR"
        min="0001-01-01" max={today || undefined} value={normalizeBirthDate(value) || ''}
        onClick={e => { if (typeof e.currentTarget.showPicker === 'function') e.currentTarget.showPicker(); }}
        onChange={e => onChange(displayBirthDate(e.target.value))} />
    </label>
  </div>;
}
