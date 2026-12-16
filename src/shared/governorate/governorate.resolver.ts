/**
 * Resolves an Egyptian governorate out of a free-text address.
 *
 * Addresses arrive from Shopify as whatever the customer typed, so the same
 * governorate shows up as «الجيزه», «الجيزة», «6 اكتوبر», «Giza» or with a
 * stray letter dropped. Matching therefore runs in three passes, cheapest
 * first: exact alias hit on the normalized text, then alias hit on a
 * normalized token window, then a bounded edit-distance comparison so a
 * one-or-two letter slip still lands on the right governorate.
 */

const { GOVERNORATES } = require("../../../config/constants") as {
  GOVERNORATES: Record<string, string>;
};

/** القاهرة والجيزة — نطاق التوصيل الداخلي. */
export const CAIRO_GOVERNORATE_ID = 1;
export const GIZA_GOVERNORATE_ID = 2;
export const INSIDE_CAIRO_GIZA_IDS: readonly number[] = [
  CAIRO_GOVERNORATE_ID,
  GIZA_GOVERNORATE_ID,
];

/**
 * Extra spellings per governorate id, on top of the canonical label in
 * `config/constants`. Latin entries are matched lowercased; Arabic entries go
 * through the same normalizer as the address, so «الجيزة» here also covers
 * «الجيزه» and «جيزة».
 */
const GOVERNORATE_ALIASES: Record<number, string[]> = {
  1: [
    "القاهرة", "القاهره", "مصر الجديدة", "مدينة نصر", "المعادي", "حلوان",
    "شبرا", "عين شمس", "المرج", "التجمع", "التجمع الخامس", "القاهرة الجديدة",
    "عين شمس الشرقية", "عين شمس الغربية", "الرحاب", "مدينتي", "الشروق", "بدر", "العبور", "المقطم", "الزمالك",
    "وسط البلد", "الزيتون", "المطرية", "السيدة زينب", "حدائق القبة",
    /* «جسر السويس» منطقة في القاهرة وليست محافظة السويس: الاسم الأطول يغلب «السويس» (محافظة 20). */
    "جسر السويس", "كوبري جسر السويس", "جسر السويس الجديد", "ميدان جسر السويس",
    "cairo", "new cairo", "nasr city", "maadi", "heliopolis", "helwan",
    /* Latin spellings people type (Shopify addresses are often transliterated). */
    "madinaty", "madinty", "madinati", "al rehab", "el rehab", "rehab city", "rehab",
    "tagamoa", "tagamoa el khames", "fifth settlement", "5th settlement", "el shorouk", "shorouk",
    "badr city", "obour city", "el obour", "mokattam", "zamalek", "downtown cairo", "shubra", "ain shams",
    "el marg", "katameya", "mostakbal city", "new administrative capital", "sheraton heliopolis",
    "el sayeda zeinab", "sayeda zeinab", "gesr el suez", "gisr el suez", "gesr elsuez", "obour", "el obour city", "القطامية", "القطاميه", "zeitoun", "matareya", "hadayek el qobba", "el basatin", "basateen",
    "el sherouk", "el tagamoa", "tagamoa al khamis", "new capital", "العاصمة الادارية", "العاصمه الاداريه",
    /* «الزيتون الغربية» حي في القاهرة: بدون هذا الاسم الأطول تطغى كلمة «الغربية» (محافظة 7) على «الزيتون». */
    "الزيتون الغربية", "الزيتون الشرقية", "zeitoun el gharbia",
  ],
  2: [
    "الجيزة", "جيزة", "الهرم", "فيصل", "الدقي", "المهندسين", "العجوزة",
    "العمرانية", "العمرانية الغربية", "6 اكتوبر", "السادس من اكتوبر", "اكتوبر", "الشيخ زايد", "زايد",
    "امبابة", "بولاق الدكرور", "الوراق", "كرداسة", "البدرشين", "الصف",
    "اطفيح", "العياط", "الحوامدية", "منشية القناطر", "ابو النمرس",
    "giza", "6th of october", "sheikh zayed", "dokki", "mohandessin", "haram",
    "6 october", "6th october", "october city", "sixth of october", "zayed", "el sheikh zayed",
    "faisal", "imbaba", "agouza", "hadayek el ahram", "pyramids", "el haram", "bulaq el dakrour",
    "el warraq", "kerdasa", "abu rawash", "smart village", "hay el sefarat",
  ],
  3: [
    "الاسكندرية", "اسكندرية", "سكندرية", "العجمي", "برج العرب", "سموحة",
    "المنتزه", "سيدي بشر", "محرم بك", "ميامي", "العامرية",
    "alexandria", "alex", "smouha", "sidi bishr", "miami alexandria", "agami", "borg el arab", "montaza",
    "stanley", "san stefano", "gleem", "glim", "el asafra", "asafra", "sporting", "kafr abdo", "el mandara", "mandara",
  ],
  4: ["الشرقية", "شرقية", "الزقازيق", "زقازيق", "بلبيس", "العاشر من رمضان", "منيا القمح", "ابو حماد", "فاقوس", "ههيا", "sharqia", "zagazig"],
  5: ["الدقهلية", "دقهلية", "ميت غمر", "السنبلاوين", "دكرنس", "بلقاس", "اجا", "منية النصر", "dakahlia"],
  6: ["البحيرة", "بحيرة", "دمنهور", "كفر الدوار", "رشيد", "ايتاي البارود", "ابو حمص", "كوم حمادة", "beheira", "damanhour"],
  7: ["الغربية", "غربية", "طنطا", "المحلة", "المحلة الكبرى", "كفر الزيات", "زفتى", "السنطة", "gharbia", "tanta", "mahalla"],
  8: ["المنيا", "منيا", "ملوي", "بني مزار", "مغاغة", "سمالوط", "minya", "menia"],
  9: ["المنوفية", "منوفية", "شبين الكوم", "شبين", "منوف", "اشمون", "قويسنا", "السادات", "بركة السبع", "menoufia", "monufia"],
  10: ["الفيوم", "فيوم", "سنورس", "ابشواي", "طامية", "اطسا", "fayoum", "faiyum"],
  11: ["القليوبية", "قليوبية", "بنها", "شبرا الخيمة", "قليوب", "الخانكة", "طوخ", "قها", "كفر شكر", "قليوبيه", "qalyubia", "banha", "shubra el kheima", "شبين القناطر", "بهتيم", "القناطر الخيرية", "el kalioubia", "el kalyubia", "kalyubia", "kalioubia", "qalyoubia", "qalubia", "kaliubia", "al qalyubia"],
  12: ["بني سويف", "بنى سويف", "الواسطى", "ببا", "الفشن", "beni suef"],
  13: ["اسيوط", "ديروط", "منفلوط", "ابنوب", "القوصية", "صدفا", "assiut", "asyut"],
  14: ["سوهاج", "طهطا", "جرجا", "اخميم", "البلينا", "المراغة", "sohag"],
  15: ["قنا", "نجع حمادي", "دشنا", "قوص", "ابو تشت", "فرشوط", "qena"],
  16: ["اسوان", "كوم امبو", "ادفو", "دراو", "نصر النوبة", "aswan"],
  17: ["الوادي الجديد", "وادي جديد", "الخارجة", "الداخلة", "الفرافرة", "باريس", "new valley", "kharga"],
  18: ["الاسماعيلية", "اسماعيلية", "فايد", "القنطرة", "التل الكبير", "ismailia"],
  19: ["بورسعيد", "بور سعيد", "بورفؤاد", "port said", "portsaid"],
  20: ["السويس", "سويس", "عتاقة", "الاربعين", "suez"],
  21: ["شمال سيناء", "العريش", "الشيخ زويد", "رفح", "بئر العبد", "north sinai", "arish"],
  22: ["جنوب سيناء", "شرم الشيخ", "شرم", "دهب", "نويبع", "طابا", "سانت كاترين", "راس سدر", "south sinai", "sharm", "sharm el sheikh", "dahab"],
  23: ["مطروح", "مرسى مطروح", "سيوة", "السلوم", "النجيلة", "marsa matrouh", "matrouh", "matruh"],
  24: ["البحر الاحمر", "الغردقة", "سفاجا", "القصير", "مرسى علم", "رأس غارب", "الجونة", "سهل حشيش", "red sea", "hurghada", "el gouna", "safaga", "marsa alam"],
  25: ["الاقصر", "اقصر", "اسنا", "ارمنت", "luxor"],
  26: [],
  27: ["دمياط", "راس البر", "فارسكور", "كفر سعد", "دمياط الجديدة", "damietta"],
  28: ["الساحل الشمالي", "ساحل شمالي", "سيدي عبد الرحمن", "مارينا", "العلمين", "north coast", "sahel", "alamein"],
  29: ["العين السخنة", "عين سخنة", "السخنة", "ain sokhna", "sokhna"],
  30: ["المنصورة", "منصورة", "طلخا", "mansoura"],
  31: [
    "كفر الشيخ", "كفرالشيخ", "دسوق", "بلطيم", "فوه", "مطوبس", "سيدي سالم", "بيلا", "الحامول", "الرياض", "قلين", "برج البرلس", "بلطيم",
    "kafr el sheikh", "kafr elsheikh", "kafr alsheikh", "kafrelsheikh", "desouk", "baltim",
  ],
};

/** محافظات معروفة بلا معرّف في `GOVERNORATES` (فارغة الآن: كفر الشيخ أُضيفت برقم 31). */
const UNLISTED_OUTSIDE_ALIASES: string[] = [];

const ARABIC_DIACRITICS = /[ً-ْٰـ]/g;
const NON_WORD = /[^\p{L}\p{N}]+/gu;

/**
 * Folds the spelling variants Arabic free text is full of: diacritics and
 * tatweel disappear, every alef/ya/ta-marbuta form collapses to one letter,
 * Arabic-Indic digits become Latin, and everything else becomes single spaces.
 */
export const normalizeArabic = (value: unknown): string => {
  if (value === null || value === undefined) {
    return "";
  }

  return String(value)
    .replace(ARABIC_DIACRITICS, "")
    .replace(/[أإآٱا]/g, "ا")
    .replace(/[ىئي]/g, "ي")
    .replace(/[ؤ]/g, "و")
    .replace(/ة/g, "ه")
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06F0))
    .toLowerCase()
    /* addresses are often glued together («4التجمع الخامسCairo»): split digit↔letter and Arabic↔Latin boundaries */
    .replace(/(\d)(\p{L})/gu, "$1 $2")
    .replace(/(\p{L})(\d)/gu, "$1 $2")
    .replace(/([\u0600-\u06FF])([a-z])/g, "$1 $2")
    .replace(/([a-z])([\u0600-\u06FF])/g, "$1 $2")
    .replace(NON_WORD, " ")
    .trim();
};

/** «ال» التعريف تسقط حتى يتطابق «الجيزة» مع «جيزة». */
const stripDefiniteArticle = (token: string): string =>
  token.length > 4 && token.startsWith("ال") ? token.slice(2) : token;

type AliasEntry = {
  governorateId: number | null;
  /** اسم المحافظة نفسه (القاهرة، Giza...) وليس حيّاً أو مدينة داخلها — وهو الأضعف لأن قوائم الاختيار تُملأ بالافتراضي كثيراً. */
  generic: boolean;
  /** عدد الكلمات في الاسم — يحدد حجم النافذة عند المقارنة. */
  length: number;
  text: string;
};

/** Spellings that name the governorate itself; everything else in the alias lists is a district or city inside it. */
const GENERIC_NAMES = new Set([
  "cairo", "giza", "alexandria", "alex", "suez", "sharqia", "dakahlia", "gharbia", "beheira", "minya", "menia", "menoufia",
  "monufia", "fayoum", "faiyum", "qalyubia", "beni suef", "assiut", "asyut", "sohag", "qena", "aswan", "luxor", "ismailia",
  "port said", "portsaid", "damietta", "matrouh", "matruh", "marsa matrouh", "red sea", "north sinai", "south sinai",
  "new valley", "kafr el sheikh", "kafr elsheikh", "kafr alsheikh", "kafrelsheikh", "mansoura",
  "جيزه", "شرقيه", "دقهليه", "غربيه", "بحيره", "منيا", "منوفيه", "فيوم", "قليوبيه", "اسكندريه", "سكندريه", "اسماعيليه", "سويس", "قاهره",
]);

const buildAliasIndex = (): AliasEntry[] => {
  const entries = new Map<string, AliasEntry>();
  const labelTexts = new Set<string>();

  const add = (rawAlias: string, governorateId: number | null): void => {
    const normalized = normalizeArabic(rawAlias);
    if (!normalized || normalized.length < 3) {
      return;
    }

    const words = normalized.split(" ").map(stripDefiniteArticle).filter(Boolean);
    const text = words.join(" ");
    if (!text || entries.has(text)) {
      return;
    }

    entries.set(text, { generic: labelTexts.has(text) || GENERIC_NAMES.has(text), governorateId, length: words.length, text });
  };

  Object.entries(GOVERNORATES).forEach(([, label]) => {
    labelTexts.add(normalizeArabic(label).split(" ").map(stripDefiniteArticle).filter(Boolean).join(" "));
  });
  Object.entries(GOVERNORATES).forEach(([id, label]) => add(label, Number(id)));
  Object.entries(GOVERNORATE_ALIASES).forEach(([id, aliases]) => {
    aliases.forEach((alias) => add(alias, Number(id)));
  });
  UNLISTED_OUTSIDE_ALIASES.forEach((alias) => add(alias, null));

  /* Longest alias first: «شمال سيناء» must win over «سيناء», and «بني سويف»
     over a stray «بني». */
  return [...entries.values()].sort((left, right) => right.text.length - left.text.length);
};

const ALIAS_INDEX = buildAliasIndex();

/** `noUncheckedIndexedAccess` يجعل قراءة أي عنصر `number | undefined`. */
const cellAt = (row: number[], index: number): number => row[index] ?? 0;

/** Levenshtein مع سقف — يتوقف مبكراً بدل حساب المصفوفة كاملة. */
const editDistanceWithin = (left: string, right: string, maxDistance: number): number | null => {
  if (Math.abs(left.length - right.length) > maxDistance) {
    return null;
  }

  let previousRow: number[] = Array.from({ length: right.length + 1 }, (_, index) => index);

  for (let i = 1; i <= left.length; i += 1) {
    const currentRow: number[] = [i];
    let rowMinimum = i;

    for (let j = 1; j <= right.length; j += 1) {
      const substitutionCost = left.charCodeAt(i - 1) === right.charCodeAt(j - 1) ? 0 : 1;
      const value = Math.min(
        cellAt(currentRow, j - 1) + 1,
        cellAt(previousRow, j) + 1,
        cellAt(previousRow, j - 1) + substitutionCost,
      );
      currentRow.push(value);
      rowMinimum = Math.min(rowMinimum, value);
    }

    if (rowMinimum > maxDistance) {
      return null;
    }

    previousRow = currentRow;
  }

  const distance = cellAt(previousRow, right.length);
  return distance <= maxDistance ? distance : null;
};

/** كلمة قصيرة لا تحتمل خطأً، والأطول تحتمل حرفين. */
const toleranceFor = (text: string): number => {
  if (text.length <= 4) {
    return 0;
  }

  return text.length <= 7 ? 1 : 2;
};

const governorateLabel = (entry: AliasEntry): string => {
  if (entry.governorateId === null) {
    return entry.text;
  }

  return GOVERNORATES[String(entry.governorateId)] ?? entry.text;
};

export type GovernorateMatch = {
  /** `null` لمحافظة معروفة لكن بلا معرّف في `GOVERNORATES` (كفر الشيخ مثلاً). */
  governorateId: number | null;
  label: string;
  /** `exact` تطابق نصي، `fuzzy` تطابق بفارق حرف أو حرفين. */
  matchType: "exact" | "fuzzy";
  matchedAlias: string;
};

/**
 * Finds the governorate an address belongs to, or `null` when nothing matches
 * closely enough. An exact hit always beats a fuzzy one, and among fuzzy hits
 * the smallest edit distance on the longest alias wins.
 */
/**
 * Addresses reach us as «street-city-province-Egypt»: the street and city are typed by the customer, the province is a
 * dropdown that is very often left on its default («Cairo»), so it is the weakest signal. Every segment is read on its
 * own and the governorates are scored:
 *   • the city segment (last before the province) weighs most, the street next, the province least — so a default
 *     «Cairo» in the dropdown loses to a city the customer typed;
 *   • a district or city («الشيخ زايد», «امبابة», «الزيتون الغربية») beats the bare name of a governorate («القاهرة», «Giza»):
 *     the bare name is what a default dropdown or a half-typed line looks like, a district is a deliberate detail;
 *   • a longer alias wins ties («جسر السويس» over «السويس»).
 * Nothing recognizable falls back to the whole-line fuzzy match.
 */
const COUNTRY_SEGMENTS = new Set(["egypt", "مصر"]);
/** Very short aliases («ناصر», «فيصل», «زايد») are also ordinary street words, so they never outrank an explicit governorate name. */
const MIN_SPECIFIC_ALIAS_LENGTH = 5;
const isSpecificHit = (hit: SegmentHit): boolean => !hit.entry.generic && hit.entry.text.length >= MIN_SPECIFIC_ALIAS_LENGTH;

const SEGMENT_SPLIT = /[-,،/|\n]+/;
const WEIGHT_CITY = 3;
const WEIGHT_STREET = 2;
const WEIGHT_PROVINCE = 1;
const CITY_BONUS = 0.05;

type SegmentHit = { entry: AliasEntry; weight: number };

/**
 * A short city/province field with no exact alias may still be a misspelling («الاسكندىية»). Never run on a street line:
 * long free text is full of words one letter away from some other governorate («القطامية» ~ «طامية» in Fayoum).
 */
const MAX_WORDS_FOR_FUZZY_SEGMENT = 3;
const fuzzyHitInSegment = (segment: string, weight: number): SegmentHit[] => {
  const segmentWords = normalizeArabic(segment).split(" ").map(stripDefiniteArticle).filter(Boolean);
  /* «ميدان اسوان» has no exact hit because the landmark rule dropped it — fuzzy matching must not bring it back */
  if (segmentWords.length > MAX_WORDS_FOR_FUZZY_SEGMENT || segmentWords.some((word) => LANDMARK_PREFIXES.has(word))) {
    return [];
  }
  const match = matchGovernorateInText(segment);
  const entry = match ? ALIAS_INDEX.find((candidate) => candidate.text === match.matchedAlias && candidate.governorateId === match.governorateId) : undefined;
  return entry ? [{ entry, weight }] : [];
};

/**
 * A place name right after one of these words names a landmark or a street, not where the address is: «امام مدرسة سانت كاترين»
 * is a school in Alexandria, «ش طنطا» a street in Cairo, «ميدان اسوان» a square. Such matches are read but never counted.
 * (Already normalized: no definite article, ta marbuta as ha, alef forms folded.)
 */
const LANDMARK_PREFIXES = new Set([
  "ش", "شارع", "شوارع", "ميدان", "طريق", "كوبري", "محور", "نفق", "محطه", "موقف", "سوق",
  "مدرسه", "مدارس", "معهد", "جامعه", "كليه", "مسجد", "جامع", "كنيسه", "دير", "مستشفي", "مستوصف", "عياده", "صيدليه", "معمل",
  "نادي", "مول", "مطعم", "كافيه", "كافيتريا", "مخبز", "بنك", "فندق", "كمبوند", "عماره", "عمارات", "برج", "ابراج", "مكتب", "شركه",
]);

const hitsInSegment = (segment: string, weight: number): SegmentHit[] => {
  const words = normalizeArabic(segment).split(" ").map(stripDefiniteArticle).filter(Boolean);
  if (words.length === 0) {
    return [];
  }
  const consumed: boolean[] = words.map(() => false);
  const hits: SegmentHit[] = [];
  for (const entry of ALIAS_INDEX) {
    const entryWords = entry.text.split(" ");
    for (let start = 0; start + entryWords.length <= words.length; start += 1) {
      if (consumed.slice(start, start + entryWords.length).some(Boolean)) {
        continue;
      }
      if (!entryWords.every((word, offset) => words[start + offset] === word)) {
        continue;
      }
      /* consume the words so «السويس» is not read again inside «جسر السويس» */
      for (let offset = 0; offset < entryWords.length; offset += 1) {
        consumed[start + offset] = true;
      }
      const previous = start > 0 ? words[start - 1] : undefined;
      if (previous !== undefined && LANDMARK_PREFIXES.has(previous)) {
        continue;
      }
      hits.push({ entry, weight });
    }
  }
  return hits;
};

/**
 * «محافظة السويس» written out is the customer naming the governorate on purpose, so it outranks every other word in the line
 * («حي فيصل» is a district of Suez, not Giza's Faisal).
 */
const GOVERNORATE_WORD = "محافظه";
const MAX_WORDS_AFTER_GOVERNORATE_WORD = 3;
const matchExplicitGovernorate = (address: unknown): GovernorateMatch | null => {
  const words = normalizeArabic(address).split(" ").map(stripDefiniteArticle).filter(Boolean);
  for (let index = 0; index < words.length; index += 1) {
    if (words[index] !== GOVERNORATE_WORD) {
      continue;
    }
    const following = words.slice(index + 1, index + 1 + MAX_WORDS_AFTER_GOVERNORATE_WORD).join(" ");
    /* the governorate must be the very next word(s): «امام المحافظة شقة ... Dakahlia» is the governorate building, not a name */
    const first = hitsInSegment(following, WEIGHT_STREET)
      .filter((hit) => hit.entry.governorateId !== null && (following === hit.entry.text || following.startsWith(`${hit.entry.text} `)))
      .sort((left, right) => right.entry.text.length - left.entry.text.length)[0];
    if (first) {
      return pickBest([first]);
    }
  }
  return null;
};

const matchBySegments = (address: unknown): GovernorateMatch | null => {
  const explicit = matchExplicitGovernorate(address);
  if (explicit) {
    return explicit;
  }
  const segments = String(address ?? "")
    .split(SEGMENT_SPLIT)
    .map((segment) => segment.trim())
    .filter((segment) => segment && !COUNTRY_SEGMENTS.has(normalizeArabic(segment)));
  const hits: SegmentHit[] = [];
  segments.forEach((segment, index) => {
    const isProvince = segments.length >= 3 && index === segments.length - 1;
    const isCity = segments.length >= 3 && index === segments.length - 2;
    const weight = isProvince ? WEIGHT_PROVINCE : isCity ? WEIGHT_CITY : WEIGHT_STREET;
    const exact = hitsInSegment(segment, weight);
    hits.push(...(exact.length > 0 || weight === WEIGHT_STREET ? exact : fuzzyHitInSegment(segment, weight)));
  });
  const known = hits.filter((hit) => hit.entry.governorateId !== null);
  if (known.length === 0) {
    return null;
  }
  /* The city field is typed by the customer. When it names a governorate other than Cairo (the default people leave in the
     dropdown) that decides it: nothing written in the street line — a school, a mosque, a street name — can overrule it. */
  const allCityHits = known.filter((hit) => hit.weight === WEIGHT_CITY);
  const cityHits = allCityHits.filter((hit) => hit.entry.governorateId !== CAIRO_GOVERNORATE_ID);
  const cityNamesCairoToo = allCityHits.some((hit) => hit.entry.governorateId === CAIRO_GOVERNORATE_ID);
  if (cityHits.length > 0 && !cityNamesCairoToo) {
    const specificCityHits = cityHits.filter(isSpecificHit);
    return pickBest(specificCityHits.length > 0 ? specificCityHits : cityHits);
  }
  const specificHits = known.filter(isSpecificHit);
  return pickBest(specificHits.length > 0 ? specificHits : known);
};

const pickBest = (pool: SegmentHit[]): GovernorateMatch | null => {
  const scores = new Map<number, { score: number; best: AliasEntry }>();
  for (const { entry, weight } of pool) {
    const id = entry.governorateId as number;
    const current = scores.get(id);
    const hitScore = weight + (weight === WEIGHT_CITY ? CITY_BONUS : 0) + entry.text.length / 1000;
    const score = (current?.score ?? 0) + hitScore;
    scores.set(id, { best: current && current.best.text.length >= entry.text.length ? current.best : entry, score });
  }
  const [winner] = [...scores.entries()].sort((left, right) => right[1].score - left[1].score);
  if (!winner) {
    return null;
  }
  return {
    governorateId: winner[0],
    label: governorateLabel(winner[1].best),
    matchType: "exact",
    matchedAlias: winner[1].best.text,
  };
};

export const matchGovernorate = (address: unknown): GovernorateMatch | null =>
  matchBySegments(address) ?? matchGovernorateInText(address);

function matchGovernorateInText(address: unknown): GovernorateMatch | null {
  const normalized = normalizeArabic(address);
  if (!normalized) {
    return null;
  }

  const words = normalized.split(" ").map(stripDefiniteArticle).filter(Boolean);
  if (words.length === 0) {
    return null;
  }

  const haystack = ` ${words.join(" ")} `;

  for (const entry of ALIAS_INDEX) {
    if (haystack.includes(` ${entry.text} `)) {
      return {
        governorateId: entry.governorateId,
        label: governorateLabel(entry),
        matchType: "exact",
        matchedAlias: entry.text,
      };
    }
  }

  let best: { distance: number; entry: AliasEntry } | null = null;

  for (const entry of ALIAS_INDEX) {
    const tolerance = toleranceFor(entry.text);
    if (tolerance === 0) {
      continue;
    }

    for (let start = 0; start + entry.length <= words.length; start += 1) {
      const window = words.slice(start, start + entry.length).join(" ");
      const distance = editDistanceWithin(window, entry.text, tolerance);
      if (distance === null) {
        continue;
      }

      /* Longer aliases are more specific, so they win ties on distance. */
      if (
        !best
        || distance < best.distance
        || (distance === best.distance && entry.text.length > best.entry.text.length)
      ) {
        best = { distance, entry };
      }
    }
  }

  if (!best) {
    return null;
  }

  return {
    governorateId: best.entry.governorateId,
    label: governorateLabel(best.entry),
    matchType: "fuzzy",
    matchedAlias: best.entry.text,
  };
}

/**
 * The value to store in `Order.governorate`: the numeric id as a string, which
 * is what the shipments filters and bulk edit already speak.
 */
export const resolveGovernorateValue = (address: unknown): string | null => {
  const match = matchGovernorate(address);
  if (!match || match.governorateId === null) {
    return null;
  }

  return String(match.governorateId);
};

/**
 * `true` only when the address is confidently inside Cairo or Giza. An address
 * that matches nothing counts as outside, so an unrecognized address never
 * downgrades an order to vendor delivery by accident.
 */
export const isInsideCairoGiza = (address: unknown): boolean => {
  const match = matchGovernorate(address);
  if (!match || match.governorateId === null) {
    return false;
  }

  return INSIDE_CAIRO_GIZA_IDS.includes(match.governorateId);
};

/** نفس الفحص لكن انطلاقاً من قيمة `governorate` المخزّنة (معرّف أو نص). */
export const isInsideCairoGizaValue = (governorate: unknown): boolean => {
  if (governorate === null || governorate === undefined || governorate === "") {
    return false;
  }

  const asNumber = Number(governorate);
  if (Number.isFinite(asNumber) && GOVERNORATES[String(asNumber)]) {
    return INSIDE_CAIRO_GIZA_IDS.includes(asNumber);
  }

  return isInsideCairoGiza(governorate);
};

/**
 * The Arabic name to show for a stored `governorate` value. Newer rows hold the
 * numeric id (what the filters and bulk edit speak), older ones hold free text,
 * so either shape has to resolve to a name.
 */
export const governorateDisplayLabel = (value: unknown): string => {
  if (value === null || value === undefined) {
    return "";
  }

  const text = String(value).trim();
  if (!text) {
    return "";
  }

  return GOVERNORATES[String(Number(text))] ?? text;
};
