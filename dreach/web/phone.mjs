export const phoneCountries = [
  ['US', 'United States', '1'], ['CA', 'Canada', '1'],
  ['GB', 'United Kingdom', '44'], ['AU', 'Australia', '61'],
  ['NZ', 'New Zealand', '64'], ['MX', 'Mexico', '52'],
  ['CR', 'Costa Rica', '506'], ['BR', 'Brazil', '55'], ['FR', 'France', '33'],
  ['DE', 'Germany', '49'], ['IT', 'Italy', '39'],
  ['ES', 'Spain', '34'], ['PT', 'Portugal', '351'],
  ['IE', 'Ireland', '353'], ['NL', 'Netherlands', '31'],
  ['BE', 'Belgium', '32'], ['CH', 'Switzerland', '41'],
  ['AT', 'Austria', '43'], ['DK', 'Denmark', '45'],
  ['SE', 'Sweden', '46'], ['NO', 'Norway', '47'],
  ['PL', 'Poland', '48'], ['GR', 'Greece', '30'],
  ['IN', 'India', '91'], ['JP', 'Japan', '81'],
  ['KR', 'South Korea', '82'], ['CN', 'China', '86'],
  ['SG', 'Singapore', '65'], ['PH', 'Philippines', '63'],
  ['ZA', 'South Africa', '27'], ['IL', 'Israel', '972'],
  ['AE', 'United Arab Emirates', '971'],
];
const compact = value => String(value || '').trim().replace(/[ ().-]/g, '');

export function splitPhone(value) {
  const phone = compact(value);
  if (!phone) return {country: 'US', number: ''};
  const match = phoneCountries.find(([, , code]) => phone.startsWith('+' + code));
  return match ? {country: match[0], number: phone.slice(match[2].length + 1)}
    : {country: 'international', number: phone};
}

export function internationalPhone(country, value) {
  let number = compact(value);
  if (!number) return '';
  if (!number.startsWith('+')) {
    const selected = phoneCountries.find(([id]) => id === country);
    if (!selected) throw Error('Enter the full international number, starting with + and its country code.');
    if (!/^\d+$/.test(number)) throw Error('Use digits for the phone number.');
    const code = selected[2];
    if (code === '1' && number.length === 11 && number.startsWith('1')) number = number.slice(1);
    // These national dialing prefixes are omitted in international format; Italy retains its zero.
    if (['GB','AU','NZ','FR','DE','NL','BE','CH','AT','SE','JP','KR','ZA','IL'].includes(country))
      number = number.replace(/^0/, '');
    number = '+' + code + number;
  }
  if (!/^\+[1-9]\d{7,14}$/.test(number))
    throw Error('Check the phone number: include its country code and 8-15 digits in total.');
  return number;
}
