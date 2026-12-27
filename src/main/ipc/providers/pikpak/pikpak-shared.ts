import { createHash } from 'node:crypto';

export const CLIENT_ID = 'YUMx5nI8ZU8Ap8pm';
export const CLIENT_VERSION = '2.0.0';
export const PACKAGE_NAME = 'mypikpak.com';
const ALGORITHMS = [
  'C9qPpZLN8ucRTaTiUMWYS9cQvWOE',
  '+r6CQVxjzJV6LCV',
  'F',
  'pFJRC',
  '9WXYIDGrwTCz2OiVlgZa90qpECPD6olt',
  '/750aCr4lm/Sly/c',
  'RB+DT/gZCrbV',
  '',
  'CyLsf7hdkIRxRm215hl',
  '7xHvLi2tOYP0Y92b',
  'ZGTXXxu8E/MIWaEDB+Sm/',
  '1UI3',
  'E7fP5Pfijd+7K+t6Tg/NhuLq0eEUVChpJSkrKxpO',
  'ihtqpG6FMt65+Xk+tWUH2',
  'NhXXU9rg4XXdzo7u5o'
];
export const PIKPAK_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/117.0.0.0 Safari/537.36';
// Hosty zgrupowane parami (API + captcha); przy błędzie sieci przechodzimy na kolejną parę.
export const HOSTS = [
  { api: 'api-drive.mypikpak.com', user: 'user.mypikpak.com' },
  { api: 'api-drive.mypikpak.net', user: 'user.mypikpak.net' }
];
export const REQUEST_TIMEOUT_MS = 30_000;

export class PikPakError extends Error {
  readonly status?: number;
  readonly code?: number;
  // True dla błędów transportu/captcha, które warto ponowić na innym hoście.
  // False dla błędów biznesowych API (error_code / share_status) — ponawianie nie pomaga.
  readonly retryable: boolean;
  constructor(message: string, opts: { status?: number; code?: number; retryable?: boolean } = {}) {
    super(message);
    this.name = 'PikPakError';
    this.status = opts.status;
    this.code = opts.code;
    this.retryable = opts.retryable ?? false;
  }
}

export interface PikPakFileEntry {
  id?: string;
  name?: string;
  kind?: string;
  size?: string;
  thumbnail_link?: string;
  web_thumbnail_link?: string;
}

export interface JsonResponse {
  status: number;
  ok: boolean;
  text: string;
  data: Record<string, unknown> | null;
}

function md5(s: string): string {
  return createHash('md5').update(s, 'utf8').digest('hex');
}

export function captchaSign(deviceId: string, ts: string): string {
  let s = CLIENT_ID + CLIENT_VERSION + PACKAGE_NAME + deviceId + ts;
  for (const algo of ALGORITHMS) s = md5(s + algo);
  return '1.' + s;
}

export function buildQuery(params: Record<string, string | undefined>): string {
  return Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v as string)}`)
    .join('&');
}

export function directUrl(resp: Record<string, unknown>): string | undefined {
  const info = (resp.file_info as Record<string, unknown>) || resp;
  const direct = info.web_content_link as string | undefined;
  if (direct) return direct;
  // PikPak zwraca kilka renditions; część (Original/1080P) może nie mieć linku, gdy
  // konto nie ma dość quota/wymaga VIP (`need_more_quota`). Bierzemy PIERWSZĄ, która
  // MA link — to kompletny plik w dostępnej jakości (zamiast renderu bez linku).
  const medias = info.medias as Array<{ link?: { url?: string } }> | undefined;
  return medias?.find((m) => m?.link?.url)?.link?.url;
}
