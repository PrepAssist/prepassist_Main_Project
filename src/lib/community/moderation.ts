/**
 * Hardened promo / spam link detector and media/handle validation helpers.
 * - Normalizes NFKC, removes zero-width/invisible format chars, decodes percent-encoding,
 *   and folds common Cyrillic/Greek lookalike characters before matching.
 * - Uses strict domain boundaries to avoid false positives (e.g. fast.ly, post.me, sewa.me).
 */

const HOMOGLYPH_MAP: Record<string, string> = {
  '\u0430': 'a', // Cyrillic а
  '\u0435': 'e', // Cyrillic е
  '\u043e': 'o', // Cyrillic о
  '\u0440': 'p', // Cyrillic р
  '\u0441': 'c', // Cyrillic с
  '\u0443': 'y', // Cyrillic у
  '\u0445': 'x', // Cyrillic х
  '\u0456': 'i', // Cyrillic і
  '\u0455': 's', // Cyrillic ѕ
  '\u043d': 'h', // Cyrillic н
  '\u0442': 't', // Cyrillic т
  '\u043c': 'm', // Cyrillic м
  '\u03b1': 'a', // Greek α
  '\u03bf': 'o', // Greek ο
  '\u03b5': 'e', // Greek ε
  '\u03bc': 'm', // Greek μ
};

function normalizeForSpamCheck(input: string): string {
  let text = input.normalize('NFKC');
  // Decode valid percent-encoded sequences up to 4 passes without letting a lone '%' or invalid byte abort decoding
  for (let i = 0; i < 4; i++) {
    const decoded = text.replace(/(?:%[0-9a-fA-F]{2})+/g, (seq) => {
      try {
        return decodeURIComponent(seq);
      } catch {
        // Fall back to byte-by-byte decoding so e.g. %FF%74%2E%6D%65 still reveals t.me
        return seq.replace(/%[0-9a-fA-F]{2}/g, (pair) => {
          try {
            return decodeURIComponent(pair);
          } catch {
            return ' ';
          }
        });
      }
    });
    if (decoded === text) break;
    text = decoded;
  }
  // Strip zero-width, soft-hyphen, bidi, and control format characters
  text = text.replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\u00AD\uFEFF]/g, '');
  // Fold common homoglyphs
  text = text.replace(/[\u0430\u0435\u043e\u0440\u0441\u0443\u0445\u0456\u0455\u043d\u0442\u043c\u03b1\u03bf\u03b5\u03bc]/gi, (ch) => {
    return HOMOGLYPH_MAP[ch.toLowerCase()] || ch;
  });
  return text;
}

const LEFT_BOUND = '(?:^|[\\s([{"\'<,;:!=*])';
const RIGHT_BOUND = '(?:\\.?[/?#\\\\\\s)\\]}"\'>,;*]|$)';

const SPAM_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  {
    label: 'telegram_link',
    regex: new RegExp(
      `${LEFT_BOUND}(?:(?:https?:\\/\\/)?(?:[a-z0-9-]+\\.)*(?:t\\.me|telegram\\.me|telegram\\.dog)${RIGHT_BOUND}|tg:\\/\\/(?:resolve|join)\\b)`,
      'i'
    ),
  },
  {
    label: 'whatsapp_invite',
    regex: new RegExp(
      `${LEFT_BOUND}(?:https?:\\/\\/)?(?:[a-z0-9-]+\\.)*(?:chat\\.whatsapp\\.com|wa\\.me|api\\.whatsapp\\.com|whatsapp\\.com\\/channel)${RIGHT_BOUND}`,
      'i'
    ),
  },
  {
    label: 'discord_invite',
    regex: new RegExp(
      `${LEFT_BOUND}(?:https?:\\/\\/)?(?:[a-z0-9-]+\\.)*(?:discord\\.gg|discord\\.com\\/invite)${RIGHT_BOUND}`,
      'i'
    ),
  },
  {
    label: 'shortener_link',
    regex: new RegExp(
      `${LEFT_BOUND}(?:https?:\\/\\/)?(?:[a-z0-9-]+\\.)*(?:bit\\.ly|tinyurl\\.com|t\\.ly|rb\\.gy|shorturl\\.at|is\\.gd|v\\.gd|ow\\.ly|rebrand\\.ly|goo\\.gl|cutt\\.ly|short\\.io|tiny\\.cc)${RIGHT_BOUND}`,
      'i'
    ),
  },
  {
    label: 'paid_promo_phrase',
    regex: /\b(?:join\s+(?:my|our)\s+(?:telegram|whatsapp|discord|paid|vip)\s+(?:channel|group|batch)|dm\s+me\s+for\s+(?:paid|free|pdf|notes|course|batch|discount|telegram)|telegram\s*:\s*@[a-z0-9_]{4,}|get\s+\d+%\s+off\s+on\s+(?:upsc|course|batch|notes)|use\s+promo[\s-]+code\s+[a-z0-9_-]{3,}|ping\s+me\s+on\s+(?:tg|telegram|whatsapp|wa))\b/i,
  },
];

export function detectSpamFlags(...texts: Array<string | null | undefined>): string[] {
  const combined = texts
    .filter(Boolean)
    .map((t) => normalizeForSpamCheck(String(t)))
    .join('\n');
  if (!combined) return [];
  const flags: string[] = [];
  for (const rule of SPAM_PATTERNS) {
    if (rule.regex.test(combined)) {
      flags.push(rule.label);
    }
  }
  return flags;
}

export function sanitizeHandle(raw: string): string {
  return raw
    .trim()
    .replace(/^@+/, '')
    .replace(/[^a-zA-Z0-9_.-]/g, '')
    .slice(0, 28);
}

export function normalizeHandleLower(handle: string): string {
  return sanitizeHandle(handle).toLowerCase();
}

export function defaultHandleFromEmailOrUid(email?: string | null, name?: string | null, uid?: string): string {
  if (name && name.trim().length >= 2) {
    const cleaned = name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 20);
    if (cleaned.length >= 2) return cleaned;
  }
  if (email && email.includes('@')) {
    const prefix = email.split('@')[0].replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 20);
    if (prefix.length >= 2) return prefix;
  }
  return `aspirant_${(uid || 'user').slice(0, 6)}`;
}

/**
 * Inspect magic bytes to verify an uploaded buffer is genuinely PNG, JPEG, or WebP.
 * Never trusts client-provided Content-Type headers.
 */
export function detectImageMimeFromMagicBytes(
  buf: Buffer
): 'image/png' | 'image/jpeg' | 'image/webp' | null {
  if (!buf || buf.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  // WebP: RIFF....WEBP
  if (
    buf.slice(0, 4).toString('ascii') === 'RIFF' &&
    buf.slice(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}
