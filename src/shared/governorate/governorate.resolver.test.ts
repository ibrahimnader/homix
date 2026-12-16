import {
  isInsideCairoGiza,
  isInsideCairoGizaValue,
  matchGovernorate,
  normalizeArabic,
  resolveGovernorateValue,
} from "./governorate.resolver";

describe("normalizeArabic", () => {
  it("folds alef, ya and ta-marbuta variants onto one spelling", () => {
    expect(normalizeArabic("الجيزة")).toBe(normalizeArabic("الجيزه"));
    expect(normalizeArabic("إسماعيلية")).toBe(normalizeArabic("اسماعيليه"));
    expect(normalizeArabic("المنيا")).toBe(normalizeArabic("المنيا"));
  });

  it("converts Arabic-Indic digits and strips punctuation", () => {
    expect(normalizeArabic("٦ أكتوبر، الجيزة")).toBe("6 اكتوبر الجيزه");
  });
});

describe("matchGovernorate", () => {
  it("matches the canonical label anywhere in the address", () => {
    const match = matchGovernorate("شارع التحرير - الدقي - الجيزة - مصر");
    expect(match?.governorateId).toBe(2);
    expect(match?.matchType).toBe("exact");
  });

  it("matches a well-known district instead of the governorate name", () => {
    expect(matchGovernorate("١٥ ش مصطفى النحاس، مدينة نصر")?.governorateId).toBe(1);
    expect(matchGovernorate("الحي المتميز، ٦ اكتوبر")?.governorateId).toBe(2);
    expect(matchGovernorate("شارع البحر، طنطا")?.governorateId).toBe(7);
  });

  it("tolerates a dropped or swapped letter", () => {
    const match = matchGovernorate("عمارة ٣، الاسكندريه الجديده");
    expect(match?.governorateId).toBe(3);

    const typo = matchGovernorate("منزل ٢، الاسماعيليه");
    expect(typo?.governorateId).toBe(18);
  });

  it("prefers the longer alias when two overlap", () => {
    expect(matchGovernorate("طريق العريش، شمال سيناء")?.governorateId).toBe(21);
    expect(matchGovernorate("خليج نعمة، جنوب سيناء")?.governorateId).toBe(22);
  });

  it("matches Latin spellings", () => {
    expect(matchGovernorate("12 Road 9, Maadi, Cairo, Egypt")?.governorateId).toBe(1);
    expect(matchGovernorate("Sheikh Zayed, Giza")?.governorateId).toBe(2);
  });

  it("resolves Kafr El Sheikh (id 31) from its name and from its towns", () => {
    const match = matchGovernorate("شارع الجيش - كفر الشيخ");
    expect(match?.governorateId).toBe(31);
    expect(match?.label).toBe("كفر الشيخ");
    expect(matchGovernorate("كفرالشيخ -بلطيم -بلوش -الساحل البحرى")?.governorateId).toBe(31);
    expect(matchGovernorate("Desouk, Kafr El Sheikh, Egypt")?.governorateId).toBe(31);
  });

  it("returns null for an address with nothing recognizable", () => {
    expect(matchGovernorate("")).toBeNull();
    expect(matchGovernorate("--- ---")).toBeNull();
    expect(matchGovernorate("شارع ١٢ عمارة ٣ الدور الثالث")).toBeNull();
  });
});

describe("resolveGovernorateValue", () => {
  it("returns the governorate id as a string", () => {
    expect(resolveGovernorateValue("مدينة نصر، القاهرة")).toBe("1");
    expect(resolveGovernorateValue("سموحة، الاسكندرية")).toBe("3");
  });

  it("resolves Kafr El Sheikh and returns null when nothing matched", () => {
    expect(resolveGovernorateValue("دسوق، كفر الشيخ")).toBe("31");
    expect(resolveGovernorateValue("عنوان غير معروف")).toBeNull();
  });
});

describe("isInsideCairoGiza", () => {
  it("is true only for Cairo and Giza addresses", () => {
    expect(isInsideCairoGiza("التجمع الخامس، القاهرة الجديدة")).toBe(true);
    expect(isInsideCairoGiza("الشيخ زايد، الجيزة")).toBe(true);
    expect(isInsideCairoGiza("المنصورة، الدقهلية")).toBe(false);
  });

  it("treats an unrecognized address as outside", () => {
    expect(isInsideCairoGiza("")).toBe(false);
    expect(isInsideCairoGiza("عنوان بلا معالم")).toBe(false);
  });
});

describe("isInsideCairoGizaValue", () => {
  it("accepts both the stored id and the stored label", () => {
    expect(isInsideCairoGizaValue("1")).toBe(true);
    expect(isInsideCairoGizaValue(2)).toBe(true);
    expect(isInsideCairoGizaValue("القاهرة")).toBe(true);
    expect(isInsideCairoGizaValue("5")).toBe(false);
    expect(isInsideCairoGizaValue(null)).toBe(false);
  });
});

describe("«جسر السويس» is a Cairo district, not the Suez governorate", () => {
  it.each([
    "جسر السويس، القاهرة",
    "شارع جسر السويس - برج 5",
    "٥ ش الحجاز جسر السويس",
    "جسر السويس الجديد",
    "كوبري جسر السويس",
  ])("resolves %s to Cairo", (address) => {
    expect(matchGovernorate(address)?.governorateId).toBe(1);
    expect(isInsideCairoGiza(address)).toBe(true);
  });

  it("still resolves the Suez governorate when the address is really in Suez", () => {
    expect(matchGovernorate("السويس - حي الأربعين")?.governorateId).toBe(20);
    expect(matchGovernorate("محافظة السويس شارع الجيش")?.governorateId).toBe(20);
  });
});

describe("Latin spellings of Cairo/Giza/Alexandria areas", () => {
  it.each([
    ["b 6 group 65 3omara 78 12 C Madinaty Egypt ---مصر", 1],
    ["Villa 5, Rehab City, Egypt", 1],
    ["Tagamoa el Khames, New Cairo", 1],
    ["12 Zayed, Sheikh Zayed City", 2],
    ["6th October, El Hosary", 2],
    ["Smouha, Alexandria", 3],
  ])("resolves %s", (address, id) => {
    expect(matchGovernorate(address)?.governorateId).toBe(id);
  });

  it("does not guess when the address has no recognizable place", () => {
    expect(matchGovernorate("b 6 group 65 3omara 78 12 C Egypt")).toBeNull();
  });
});

describe("glued address tokens and the new capital", () => {
  it.each([
    "شقة 3 الدور الأول عمارة 6 الأندلس عائلي 5 منطقة 4التجمع الخامسCairo-Egypt",
    "79 zahra city 24 C Zahra new capital Egypt ---مصر",
    "العاصمة الإدارية الجديدة - الحي الثالث",
  ])("resolves %s to Cairo", (address) => {
    expect(matchGovernorate(address)?.governorateId).toBe(1);
  });
});

describe("street / city / province segments and «الزيتون الغربية»", () => {
  it.each([
    "4ش خورشيد متفرع من ترعه الجبل الزيتون الغربيه 10-الزيتون-Cairo-Egypt",
    "4ش خورشيد متفرع من ترعه الجبل الزيتون الغربيه 10 Cairo-Egypt-الزيتون",
    "الزيتون الغربية، القاهرة",
    "الزيتون الغربية",
  ])("resolves %s to Cairo, not Gharbia", (address) => {
    expect(matchGovernorate(address)?.governorateId).toBe(1);
  });

  it("does not trust the province dropdown left on its default («Cairo») over what the customer typed", () => {
    expect(matchGovernorate("اسكندريه ..-اسكندريه-Cairo-Egypt")?.governorateId).toBe(3);
    expect(matchGovernorate("وحدات مساكن المطار امبابه عماره 55أ 22-امبابه-Cairo-Egypt")?.governorateId).toBe(2);
    expect(matchGovernorate("شبرا الخيمه ام بيومي شقه رقم 11 شارع ورشه الخشب-360621-Cairo-Egypt")?.governorateId).toBe(11);
    expect(matchGovernorate("ثان المحلة الكبرى منطقة أبو دارع شقه-الغربية-Cairo-Egypt")?.governorateId).toBe(7);
    expect(matchGovernorate("فيفا السخنه بجوار بنزينه الامارات قبل بورتو شقهB345-العين السخنه-Suez-Egypt")?.governorateId).toBe(29);
  });

  it("prefers the city the customer typed to a wrong province (Giza) picked from the dropdown", () => {
    expect(matchGovernorate("جسر السويس ش الاربعين حديقه بدر بجوار مسجد المهدي شقه ٢٠-القاهره-Giza-Egypt")?.governorateId).toBe(1);
  });

  it("a district beats a bare governorate name, and the city segment beats the street", () => {
    expect(matchGovernorate("شارع طنطا الرئيسي - المعادي - Giza - Egypt")?.governorateId).toBe(1);
    expect(matchGovernorate("الشيخ زايد، القاهرة")?.governorateId).toBe(2);
  });

  it("still reads Gharbia for a real Gharbia address", () => {
    expect(matchGovernorate("طنطا - الغربية - مصر")?.governorateId).toBe(7);
    expect(matchGovernorate("شارع البحر، الغربية")?.governorateId).toBe(7);
  });
});

describe("real addresses that were misread (regression set)", () => {
  it.each([
    ["4ش خورشيد متفرع من ترعه الجبل الزيتون الغربيه 10-الزيتون-Cairo-Egypt", 1],
    ["شارع جمال عبد الناصر المعتمديه من شارع ناهيا عيادة دكتور احمد بهجت-Gizq-Cairo-Egypt", 1],
    ["شبين القناطر شارع مسجد صقر - عزبة اليمن - القليوبية ١-شبين القناطر-Qalyubia-Egypt", 11],
    ["شارع نادي الصيد الدقي شقه ١ الدور الارضي-Dokki-Cairo-Egypt", 2],
    ["المخزن المنصوريه-الهرم-القاهره-مصر", 2],
    ["القطامية الفرسان 42-القاهرة-Cairo-Egypt", 1],
    ["٨٢ ش بورسعيد كامب شيزار دوى ٤ شقة ١١ ١١-الاسكندىية-Alexandria-Egypt", 3],
    ["٣ ب عمارات الفاروقيه 503-Gesr El Suez-Cairo-Egypt", 1],
    ["مجاوره 81, العاشر من رمضان مجاوره 81 -القاهرة-Cairo-Egypt", 4],
    ["الغردقة شارع الشيراتون-Hurghada-Cairo-Egypt", 24],
  ])("%s", (address, expected) => {
    expect(matchGovernorate(address)?.governorateId).toBe(expected);
  });
});

describe("landmarks in the street line never decide, and a typed non-Cairo city does", () => {
  it.each([
    ["5 ش الاسقفيه المنشيه الصغري امام مدرسه سانت كاترين 1-الاسكندريه-Alexandria-Egypt", 3],
    ["5 ش الاسقفيه المنشيه الصغري امام مدرسه سانت كاترين 1-الاسكندريه-Egypt", 3],
    ["21 شارع طنطا - ميدان اسوان - القاهرة", 1],
    ["شارع بورسعيد الدور الثالث-القاهرة-Cairo-Egypt", 1],
    ["شارع الجيش بجوار مسجد اسوان-الجيزة-Giza-Egypt", 2],
    ["بجوار كنيسه المنيا الجديده-المعادي-Cairo-Egypt", 1],
    ["مدينه فيصل عماره ٧٢ الدور السادس شقه ١-الاسكندريه-Alexandria-Egypt", 3],
    ["المنصوره مساكن العبور برج الالفي الدور الخامس-المنصوره-Dakahlia-Egypt", 30],
    ["التجمع الخامس منطقة 51 حي الجامعة الامريكية 9-Hurghada-Cairo-Egypt", 24],
  ])("%s", (address, expected) => {
    expect(matchGovernorate(address)?.governorateId).toBe(expected);
  });

  it("a real address that names the place itself after «ش» keeps working through the city field", () => {
    expect(matchGovernorate("ش الهرم الدور الثاني-الهرم-Cairo-Egypt")?.governorateId).toBe(2);
  });
});

describe("fields that mix signals", () => {
  it.each([
    ["الجيزة العمرانية الغربية ٤٠ شارع صلاح الدين-العمرانية الغربية الجيزة-Giza-Egypt", 2],
    ["التجمع الخامس التسعين الشمالي كومباوند مكسيم فيللا ٣٢٨-Cairo & Giza-Cairo-Egypt", 1],
    ["شنوان مركز شبين الكوم المزلقان البحري شارع ماهر منزل 4-القاهرة-Cairo-Egypt", 9],
    ["بجوار مستشفى قليوب شارع شعبان طلبه شقه-El Kalioubia-Giza-Egypt", 11],
  ])("%s", (address, expected) => {
    expect(matchGovernorate(address)?.governorateId).toBe(expected);
  });
});

describe("«محافظة X» written out decides", () => {
  it.each([
    ["حي فيصل شارع ناصر أبراج الشرطة برج الكوثر الدور الرابع شقة 107-محافظة السويس--Egypt", 20],
    ["محافظة الإسماعيلية الحي التاني تقاطع شارع دمنهور وبحري أعلى صيدلية", 18],
    ["شارع المعز بجوار مسجد طنطا محافظة القاهرة", 1],
  ])("%s", (address, expected) => {
    expect(matchGovernorate(address)?.governorateId).toBe(expected);
  });
});

it("«امام المحافظة» (the governorate building) is not a governorate name", () => {
  expect(matchGovernorate("المنصورة شارع الجمهورية امام المحافظة شقة-المنثورة-Dakahlia-Egypt")?.governorateId).toBe(30);
});
