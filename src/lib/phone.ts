export const phoneAreaCodes = '11 12 13 14 15 16 17 18 19 21 22 24 27 28 31 32 33 34 35 37 38 41 42 43 44 45 46 47 48 49 51 53 54 55 61 62 63 64 65 66 67 68 69 71 73 74 75 77 79 81 82 83 84 85 86 87 88 89 91 92 93 94 95 96 97 98 99'.split(' ');

function nationalDigits(value: string) {
  const digits = value.replace(/\D/g, '');
  return (digits.length === 12 || digits.length === 13) && digits.startsWith('55') ? digits.slice(2) : digits;
}

export function normalizePhone(value: string): string | null {
  if (!value.trim()) return '';
  if (!/^\+?[\d\s().-]+$/.test(value.trim())) return null;
  const digits = nationalDigits(value);
  if (!phoneAreaCodes.includes(digits.slice(0, 2))) return null;
  return /^(?:\d{2}[2-5]\d{7}|\d{2}9\d{8})$/.test(digits) ? digits : null;
}

export function maskPhone(value: string) {
  const digits = nationalDigits(value);
  // Do not silently cut digits off a pasted number and change the contact.
  if (digits.length > 11) return value;
  if (!digits) return '';
  if (digits.length <= 2) return '(' + digits;
  const subscriber = digits.slice(2);
  const split = subscriber.startsWith('9') || digits.length === 11 ? 5 : 4;
  return `(${digits.slice(0, 2)}) ${subscriber.slice(0, split)}${subscriber.length > split ? '-' + subscriber.slice(split) : ''}`;
}

export function whatsappUrl(value: string | null | undefined) {
  const digits = normalizePhone(value || '');
  return digits && /^\d{2}9\d{8}$/.test(digits) ? `https://wa.me/55${digits}` : null;
}
