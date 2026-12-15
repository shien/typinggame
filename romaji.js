/**
 * Flexible Japanese Kana -> Romaji tokenizer & matcher.
 * Supports multiple valid romaji inputs (e.g. SHI/SI, CHI/TI, TSU/TU, FU/HU, JI/ZI)
 * and dynamically updates the remaining expected string as the user types.
 */

const KANA_MAP = {
  あ: ['A'], い: ['I'], う: ['U', 'WU'], え: ['E'], お: ['O'],
  か: ['KA'], き: ['KI'], く: ['KU'], け: ['KE'], こ: ['KO'],
  さ: ['SA'], し: ['SHI', 'SI', 'CI'], す: ['SU'], せ: ['SE'], そ: ['SO'],
  た: ['TA'], ち: ['CHI', 'TI'], つ: ['TSU', 'TU'], て: ['TE'], と: ['TO'],
  な: ['NA'], に: ['NI'], ぬ: ['NU'], ね: ['NE'], の: ['NO'],
  は: ['HA'], ひ: ['HI'], ふ: ['FU', 'HU'], へ: ['HE'], ほ: ['HO'],
  ま: ['MA'], み: ['MI'], む: ['MU'], め: ['ME'], も: ['MO'],
  や: ['YA'], ゆ: ['YU'], よ: ['YO'],
  ら: ['RA'], り: ['RI'], る: ['RU'], れ: ['RE'], ろ: ['RO'],
  わ: ['WA'], を: ['WO'],
  が: ['GA'], ぎ: ['GI'], ぐ: ['GU'], げ: ['GE'], ご: ['GO'],
  ざ: ['ZA'], じ: ['JI', 'ZI'], ず: ['ZU'], ぜ: ['ZE'], ぞ: ['ZO'],
  だ: ['DA'], ぢ: ['DI', 'JI'], づ: ['DU', 'ZU'], で: ['DE'], ど: ['DO'],
  ば: ['BA'], び: ['BI'], ぶ: ['BU'], べ: ['BE'], ぼ: ['BO'],
  ぱ: ['PA'], ぴ: ['PI'], ぷ: ['PU'], ぺ: ['PE'], ぽ: ['PO'],
  きゃ: ['KYA'], きゅ: ['KYU'], きょ: ['KYO'],
  しゃ: ['SHA', 'SYA'], しゅ: ['SHU', 'SYU'], しぇ: ['SHE', 'SYE'], しょ: ['SHO', 'SYO'],
  ちゃ: ['CHA', 'TYA', 'CYA'], ちゅ: ['CHU', 'TYU', 'CYU'], ちぇ: ['CHE', 'TYE', 'CYE'], ちょ: ['CHO', 'TYO', 'CYO'],
  にゃ: ['NYA'], にゅ: ['NYU'], にょ: ['NYO'],
  ひゃ: ['HYA'], ひゅ: ['HYU'], ひょ: ['HYO'],
  みゃ: ['MYA'], みゅ: ['MYU'], みょ: ['MYO'],
  りゃ: ['RYA'], りゅ: ['RYU'], りょ: ['RYO'],
  ぎゃ: ['GYA'], ぎゅ: ['GYU'], ぎょ: ['GYO'],
  じゃ: ['JA', 'JYA', 'ZYA'], じゅ: ['JU', 'JYU', 'ZYU'], じぇ: ['JE', 'JYE', 'ZYE'], じょ: ['JO', 'JYO', 'ZYO'],
  びゃ: ['BYA'], びゅ: ['BYU'], びょ: ['BYO'],
  ぴゃ: ['PYA'], ぴゅ: ['PYU'], ぴょ: ['PYO'],
  ふぁ: ['FA'], ふぃ: ['FI'], ふぇ: ['FE'], ふぉ: ['FO'],
  てぃ: ['TI', 'THI'], でぃ: ['DI', 'DHI'],
  うぃ: ['WI'], うぇ: ['WE'], うぉ: ['WO'],
  ゔぁ: ['VA'], ゔぃ: ['VI'], ゔ: ['VU'], ゔぇ: ['VE'], ゔぉ: ['VO'],
  ぁ: ['LA', 'XA'], ぃ: ['LI', 'XI'], ぅ: ['LU', 'XU'], ぇ: ['LE', 'XE'], ぉ: ['LO', 'XO'],
  ゃ: ['LYA', 'XYA'], ゅ: ['LYU', 'XYU'], ょ: ['LYO', 'XYO'],
  'ー': ['-'],
};

const VOWEL_OR_NY = new Set(['あ', 'い', 'う', 'え', 'お', 'や', 'ゆ', 'よ', 'な', 'に', 'ぬ', 'ね', 'の', 'にゃ', 'にゅ', 'にょ']);

function toHiragana(str) {
  return str.replace(/[\u30a1-\u30f6]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0x60)
  );
}

/**
 * Convert a kana string into an array of mora candidate lists, e.g.
 * "たのしい" -> [['TA'], ['NO'], ['SHI', 'SI', 'CI'], ['I']]
 */
export function tokenizeKana(rawKana) {
  const kana = toHiragana(rawKana);
  const tokens = [];
  let i = 0;

  while (i < kana.length) {
    const ch = kana[i];

    // Handle sokuon (small tsu)
    if (ch === 'っ' || ch === 'ッ') {
      const nextTwo = kana.slice(i + 1, i + 3);
      const nextOne = kana[i + 1];
      const nextMora = KANA_MAP[nextTwo] || (nextOne ? KANA_MAP[nextOne] : null);
      if (nextMora) {
        const doubled = [];
        for (const variant of nextMora) {
          const first = variant[0];
          if (first && /[A-Z]/.test(first) && !'AIUEON'.includes(first)) {
            if (!doubled.includes(first)) doubled.push(first);
          }
        }
        doubled.push('LTU', 'XTU', 'LTSU', 'XTSU');
        tokens.push(doubled);
      } else {
        tokens.push(['LTU', 'XTU']);
      }
      i += 1;
      continue;
    }

    // Handle syllabic N ('ん')
    if (ch === 'ん') {
      const nextTwo = kana.slice(i + 1, i + 3);
      const nextOne = kana[i + 1];
      const needsDouble =
        !nextOne ||
        VOWEL_OR_NY.has(nextTwo) ||
        VOWEL_OR_NY.has(nextOne) ||
        nextOne === 'ん';
      tokens.push(needsDouble ? ['NN', 'XN'] : ['N', 'NN', 'XN']);
      i += 1;
      continue;
    }

    // Try 2-char digraph first
    if (i + 1 < kana.length) {
      const pair = kana.slice(i, i + 2);
      if (KANA_MAP[pair]) {
        tokens.push([...KANA_MAP[pair]]);
        i += 2;
        continue;
      }
    }

    // Single kana
    if (KANA_MAP[ch]) {
      tokens.push([...KANA_MAP[ch]]);
      i += 1;
      continue;
    }

    // Fallback for ASCII / punctuation in kana field
    tokens.push([ch.toUpperCase()]);
    i += 1;
  }

  return tokens;
}

/**
 * Stateful matcher for a single question (either kana-based or fixed romaji).
 */
export class WordMatcher {
  constructor(question) {
    this.display = question.display;
    this.reading = question.reading || '';
    this.category = question.category || '';
    this.emoji = question.emoji || '';
    if (question.kana) {
      this.tokens = tokenizeKana(question.kana);
    } else {
      const fixed = String(question.romaji || '').toUpperCase();
      this.tokens = fixed.split('').map((c) => [c]);
    }
    this.tokenIndex = 0;
    this.charIndex = 0;
    this.activeCandidates = this.tokens.length > 0 ? [...this.tokens[0]] : [];
    this.typedChars = '';
    this.allowOptionalSecondN = false;
  }

  isComplete() {
    return this.tokenIndex >= this.tokens.length;
  }

  /**
   * Returns { typed, current, remaining } strings for rendering.
   */
  getDisplayParts() {
    if (this.isComplete()) {
      return { typed: this.typedChars, current: '', remaining: '' };
    }
    const primary = this.activeCandidates[0] || '';
    const current = primary[this.charIndex] || '';
    const restOfToken = primary.slice(this.charIndex + 1);
    const restTokens = this.tokens
      .slice(this.tokenIndex + 1)
      .map((opts) => opts[0])
      .join('');
    return {
      typed: this.typedChars,
      current,
      remaining: restOfToken + restTokens,
    };
  }

  /**
   * Attempt to consume one uppercase key character.
   * Returns { hit: boolean, wordComplete: boolean }.
   */
  inputChar(keyChar) {
    if (this.isComplete()) {
      return { hit: false, wordComplete: true };
    }
    const ch = keyChar.toUpperCase();

    // Allow optional second 'N' for syllabic 'ん' (e.g., KANNJI as well as KANJI)
    if (this.allowOptionalSecondN) {
      this.allowOptionalSecondN = false;
      if (ch === 'N') {
        const nextStartsWithN = this.activeCandidates.some((c) => c[0] === 'N');
        if (!nextStartsWithN) {
          this.typedChars += 'N';
          return { hit: true, wordComplete: this.isComplete() };
        }
      }
    }

    const matching = this.activeCandidates.filter(
      (cand) => cand[this.charIndex] === ch
    );

    if (matching.length === 0) {
      return { hit: false, wordComplete: false };
    }

    this.typedChars += ch;
    this.activeCandidates = matching;
    this.charIndex += 1;

    // Check if any candidate is fully matched at this length
    const completed = this.activeCandidates.some(
      (cand) => cand.length === this.charIndex
    );

    if (completed) {
      const hadLongerN =
        ch === 'N' &&
        this.charIndex === 1 &&
        this.activeCandidates.some((cand) => cand === 'NN');
      this.tokenIndex += 1;
      this.charIndex = 0;
      this.activeCandidates =
        this.tokenIndex < this.tokens.length
          ? [...this.tokens[this.tokenIndex]]
          : [];
      this.allowOptionalSecondN = hadLongerN;
    }

    return {
      hit: true,
      wordComplete: this.isComplete(),
    };
  }
}
