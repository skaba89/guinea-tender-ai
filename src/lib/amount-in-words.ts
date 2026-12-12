import { currencyDecimals, type Currency } from './financial-calculation';

const units = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf'];
const tens = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante', 'soixante', 'quatre-vingt', 'quatre-vingt'];

/** `final`: nothing follows, so "vingt" and "cent" take their plural. */
function below100(value: number, final: boolean): string {
  if (value < 20) return units[value];
  const ten = Math.floor(value / 10), base = ten === 7 || ten === 9 ? 10 : 0, rest = value - ten * 10 + base;
  if (value === 80) return final ? 'quatre-vingts' : 'quatre-vingt';
  if (rest === 0) return tens[ten];
  const link = (rest === 1 || rest === 11) && ten < 8 ? ' et ' : '-';
  return `${tens[ten]}${link}${units[rest]}`;
}

function below1000(value: number, final: boolean): string {
  const hundreds = Math.floor(value / 100), rest = value % 100;
  if (!hundreds) return below100(rest, final);
  const head = hundreds === 1 ? 'cent' : `${units[hundreds]} cent`;
  return rest ? `${head} ${below100(rest, final)}` : head + (hundreds > 1 && final ? 's' : '');
}

const scales = [['billion', 'billions'], ['milliard', 'milliards'], ['million', 'millions']];

export function integerInWords(value: bigint): string {
  if (value < BigInt(0) || value >= BigInt(10) ** BigInt(15)) throw Error('Number out of range');
  const groups = value.toString().padStart(15, '0').match(/\d{3}/g)!.map(Number);
  const words = scales.flatMap((scale, index) => groups[index] ? [`${below1000(groups[index], true)} ${scale[groups[index] > 1 ? 1 : 0]}`] : []);
  if (groups[3]) words.push(groups[3] === 1 ? 'mille' : `${below1000(groups[3], false)} mille`);
  if (groups[4] || !words.length) words.push(below1000(groups[4], true));
  return words.join(' ');
}

const names: Record<Currency, [string, string, string?]> = {
  GNF: ['franc guinéen', 'francs guinéens'], XOF: ['franc CFA', 'francs CFA'],
  EUR: ['euro', 'euros', 'centime'], USD: ['dollar américain', 'dollars américains', 'cent'],
};

/** Unit price in letters, which French-language price schedules ask for next to the figures. */
export function amountInWords(minor: string, currency: Currency) {
  const scale = BigInt(10) ** BigInt(currencyDecimals[currency]), value = BigInt(minor), whole = value / scale, cents = value % scale;
  const [one, many, cent] = names[currency];
  const link = whole >= BigInt(1000000) && whole % BigInt(1000000) === BigInt(0) ? (/^[aeiouy]/.test(many) ? ' d’' : ' de ') : ' ';
  const text = `${integerInWords(whole)}${link}${whole > BigInt(1) ? many : one}`;
  return cents ? `${text} et ${integerInWords(cents)} ${cent}${cents > BigInt(1) ? 's' : ''}` : text;
}
