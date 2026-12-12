// ISO 3166-1 codes. Guinea first, then West Africa, then the rest of the continent.
const codes = ['GN', 'SN', 'ML', 'CI', 'SL', 'LR', 'GW', 'GM', 'MR', 'BF', 'NE', 'BJ', 'TG', 'GH', 'NG', 'CV',
  'CM', 'GA', 'CG', 'CD', 'TD', 'CF', 'GQ', 'ST', 'MA', 'DZ', 'TN', 'LY', 'EG', 'SD', 'SS', 'ER', 'ET', 'DJ', 'SO',
  'KE', 'UG', 'RW', 'BI', 'TZ', 'MW', 'ZM', 'ZW', 'MZ', 'MG', 'KM', 'MU', 'SC', 'AO', 'NA', 'BW', 'ZA', 'LS', 'SZ'] as const;
const names = new Intl.DisplayNames('fr', { type: 'region' });
export const countryName = (code: string) => names.of(code) ?? code;
export const africanCountries = codes.map(code => ({ code: code as string, name: countryName(code) }));
