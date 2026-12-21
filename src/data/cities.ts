/**
 * A short list of main cities per country (ISO 3166-1 alpha-2), each with
 * its IANA time zone.
 *
 * NOT the platform's city list: pickers read every province and city of
 * every country from the backend (services/geo.service). This list only
 * stands in when there is no backend (mock mode) or it can't be reached,
 * and feeds the time zone picker.
 *
 * Names: Persian (`fa`) and English (`en`); other languages show English.
 */

export interface City {
  fa: string
  en: string
  zone: string
}

const IR = 'Asia/Tehran'
const ir = (fa: string, en: string): City => ({ fa, en, zone: IR })
const at = (zone: string) => (fa: string, en: string): City => ({ fa, en, zone })

const US_E = at('America/New_York')
const US_C = at('America/Chicago')
const US_M = at('America/Denver')
const US_P = at('America/Los_Angeles')

export const CITIES: Record<string, City[]> = {
  IR: [
    ir('تهران', 'Tehran'), ir('مشهد', 'Mashhad'), ir('اصفهان', 'Isfahan'), ir('کرج', 'Karaj'), ir('شیراز', 'Shiraz'),
    ir('تبریز', 'Tabriz'), ir('قم', 'Qom'), ir('اهواز', 'Ahvaz'), ir('کرمانشاه', 'Kermanshah'), ir('ارومیه', 'Urmia'),
    ir('رشت', 'Rasht'), ir('زاهدان', 'Zahedan'), ir('همدان', 'Hamedan'), ir('کرمان', 'Kerman'), ir('یزد', 'Yazd'),
    ir('اردبیل', 'Ardabil'), ir('بندرعباس', 'Bandar Abbas'), ir('اراک', 'Arak'), ir('زنجان', 'Zanjan'), ir('سنندج', 'Sanandaj'),
    ir('قزوین', 'Qazvin'), ir('خرم‌آباد', 'Khorramabad'), ir('گرگان', 'Gorgan'), ir('ساری', 'Sari'), ir('بوشهر', 'Bushehr'),
    ir('بیرجند', 'Birjand'), ir('ایلام', 'Ilam'), ir('شهرکرد', 'Shahrekord'), ir('یاسوج', 'Yasuj'), ir('سمنان', 'Semnan'),
    ir('بجنورد', 'Bojnurd'),
    ir('اسلامشهر', 'Eslamshahr'), ir('شهریار', 'Shahriar'), ir('قدس', 'Qods'), ir('ورامین', 'Varamin'), ir('پاکدشت', 'Pakdasht'),
    ir('رباط‌کریم', 'Robat Karim'), ir('پردیس', 'Pardis'), ir('لواسان', 'Lavasan'), ir('دماوند', 'Damavand'), ir('فردیس', 'Fardis'),
    ir('نظرآباد', 'Nazarabad'), ir('هشتگرد', 'Hashtgerd'),
    ir('کاشان', 'Kashan'), ir('نجف‌آباد', 'Najafabad'), ir('خمینی‌شهر', 'Khomeini Shahr'), ir('شاهین‌شهر', 'Shahin Shahr'),
    ir('مبارکه', 'Mobarakeh'), ir('گلپایگان', 'Golpayegan'), ir('نطنز', 'Natanz'),
    ir('نیشابور', 'Neyshabur'), ir('سبزوار', 'Sabzevar'), ir('تربت حیدریه', 'Torbat-e Heydarieh'), ir('قوچان', 'Quchan'), ir('طبس', 'Tabas'),
    ir('بابل', 'Babol'), ir('آمل', 'Amol'), ir('قائم‌شهر', 'Qaem Shahr'), ir('چالوس', 'Chalus'), ir('نوشهر', 'Nowshahr'), ir('رامسر', 'Ramsar'),
    ir('بندر انزلی', 'Bandar Anzali'), ir('لاهیجان', 'Lahijan'),
    ir('گنبد کاووس', 'Gonbad-e Kavus'), ir('بندر ترکمن', 'Bandar Torkaman'),
    ir('دزفول', 'Dezful'), ir('آبادان', 'Abadan'), ir('خرمشهر', 'Khorramshahr'), ir('بندر ماهشهر', 'Bandar Mahshahr'), ir('بهبهان', 'Behbahan'),
    ir('مسجدسلیمان', 'Masjed Soleyman'),
    ir('مراغه', 'Maragheh'), ir('میاندوآب', 'Miandoab'), ir('خوی', 'Khoy'), ir('سلماس', 'Salmas'), ir('مهاباد', 'Mahabad'), ir('بوکان', 'Bukan'),
    ir('سقز', 'Saqqez'), ir('مریوان', 'Marivan'), ir('پارس‌آباد', 'Parsabad'), ir('مشگین‌شهر', 'Meshgin Shahr'),
    ir('مرودشت', 'Marvdasht'), ir('کازرون', 'Kazerun'), ir('فسا', 'Fasa'), ir('جهرم', 'Jahrom'), ir('لار', 'Lar'),
    ir('رفسنجان', 'Rafsanjan'), ir('سیرجان', 'Sirjan'), ir('بم', 'Bam'), ir('جیرفت', 'Jiroft'),
    ir('اردکان', 'Ardakan'), ir('میبد', 'Meybod'), ir('ساوه', 'Saveh'), ir('محلات', 'Mahallat'), ir('ابهر', 'Abhar'), ir('تاکستان', 'Takestan'),
    ir('بروجرد', 'Borujerd'), ir('ملایر', 'Malayer'), ir('شاهرود', 'Shahroud'),
    ir('کیش', 'Kish'), ir('قشم', 'Qeshm'), ir('چابهار', 'Chabahar'), ir('زابل', 'Zabol'), ir('ایرانشهر', 'Iranshahr'),
  ],
  AE: ['دبی:Dubai', 'ابوظبی:Abu Dhabi', 'شارجه:Sharjah', 'عجمان:Ajman', 'رأس‌الخیمه:Ras Al Khaimah', 'فجیره:Fujairah', 'العین:Al Ain'].map(pair('Asia/Dubai')),
  TR: ['استانبول:Istanbul', 'آنکارا:Ankara', 'ازمیر:Izmir', 'آنتالیا:Antalya', 'بورسا:Bursa', 'وان:Van', 'ترابزون:Trabzon', 'قونیه:Konya', 'آلانیا:Alanya'].map(pair('Europe/Istanbul')),
  IQ: ['بغداد:Baghdad', 'بصره:Basra', 'نجف:Najaf', 'کربلا:Karbala', 'اربیل:Erbil', 'سلیمانیه:Sulaymaniyah', 'موصل:Mosul', 'کرکوک:Kirkuk', 'دهوک:Duhok'].map(pair('Asia/Baghdad')),
  AZ: ['باکو:Baku', 'گنجه:Ganja', 'سومقاییت:Sumqayit', 'نخجوان:Nakhchivan', 'لنکران:Lankaran'].map(pair('Asia/Baku')),
  AM: ['ایروان:Yerevan', 'گیومری:Gyumri'].map(pair('Asia/Yerevan')),
  GE: ['تفلیس:Tbilisi', 'باتومی:Batumi'].map(pair('Asia/Tbilisi')),
  AF: ['کابل:Kabul', 'هرات:Herat', 'مزار شریف:Mazar-i-Sharif', 'قندهار:Kandahar'].map(pair('Asia/Kabul')),
  TJ: ['دوشنبه:Dushanbe', 'خجند:Khujand'].map(pair('Asia/Dushanbe')),
  SA: ['ریاض:Riyadh', 'جده:Jeddah', 'مکه:Mecca', 'مدینه:Medina', 'دمام:Dammam'].map(pair('Asia/Riyadh')),
  QA: ['دوحه:Doha'].map(pair('Asia/Qatar')),
  KW: ['کویت:Kuwait City'].map(pair('Asia/Kuwait')),
  OM: ['مسقط:Muscat', 'صلاله:Salalah'].map(pair('Asia/Muscat')),
  BH: ['منامه:Manama'].map(pair('Asia/Bahrain')),
  PK: ['کراچی:Karachi', 'لاهور:Lahore', 'اسلام‌آباد:Islamabad'].map(pair('Asia/Karachi')),
  IN: ['دهلی:Delhi', 'بمبئی:Mumbai', 'بنگلور:Bengaluru'].map(pair('Asia/Kolkata')),
  CN: ['پکن:Beijing', 'شانگهای:Shanghai', 'گوانگجو:Guangzhou'].map(pair('Asia/Shanghai')),
  MY: ['کوالالامپور:Kuala Lumpur'].map(pair('Asia/Kuala_Lumpur')),
  RU: ['مسکو:Moscow', 'سن‌پترزبورگ:Saint Petersburg'].map(pair('Europe/Moscow')),
  GB: ['لندن:London', 'منچستر:Manchester', 'بیرمنگام:Birmingham', 'لیورپول:Liverpool', 'ادینبرو:Edinburgh', 'گلاسگو:Glasgow'].map(pair('Europe/London')),
  DE: ['برلین:Berlin', 'هامبورگ:Hamburg', 'مونیخ:Munich', 'کلن:Cologne', 'فرانکفورت:Frankfurt', 'دوسلدورف:Düsseldorf', 'اشتوتگارت:Stuttgart'].map(pair('Europe/Berlin')),
  FR: ['پاریس:Paris', 'لیون:Lyon', 'مارسی:Marseille', 'نیس:Nice', 'تولوز:Toulouse'].map(pair('Europe/Paris')),
  NL: ['آمستردام:Amsterdam', 'روتردام:Rotterdam', 'لاهه:The Hague'].map(pair('Europe/Amsterdam')),
  IT: ['رم:Rome', 'میلان:Milan'].map(pair('Europe/Rome')),
  ES: ['مادرید:Madrid', 'بارسلون:Barcelona'].map(pair('Europe/Madrid')),
  AT: ['وین:Vienna'].map(pair('Europe/Vienna')),
  CH: ['زوریخ:Zurich', 'ژنو:Geneva'].map(pair('Europe/Zurich')),
  SE: ['استکهلم:Stockholm', 'یوتبری:Gothenburg'].map(pair('Europe/Stockholm')),
  US: [
    US_E('نیویورک', 'New York'), US_E('واشنگتن', 'Washington'), US_E('بوستون', 'Boston'), US_E('میامی', 'Miami'), US_E('آتلانتا', 'Atlanta'),
    US_C('شیکاگو', 'Chicago'), US_C('هیوستون', 'Houston'), US_C('دالاس', 'Dallas'),
    US_M('دنور', 'Denver'), at('America/Phoenix')('فینیکس', 'Phoenix'),
    US_P('لس‌آنجلس', 'Los Angeles'), US_P('ارواین', 'Irvine'), US_P('سن‌دیگو', 'San Diego'), US_P('سان‌فرانسیسکو', 'San Francisco'),
    US_P('سن‌خوزه', 'San Jose'), US_P('سیاتل', 'Seattle'), US_P('لاس‌وگاس', 'Las Vegas'),
  ],
  CA: [
    at('America/Toronto')('تورنتو', 'Toronto'), at('America/Toronto')('ریچموند هیل', 'Richmond Hill'), at('America/Toronto')('اتاوا', 'Ottawa'),
    at('America/Toronto')('مونترال', 'Montreal'), at('America/Vancouver')('ونکوور', 'Vancouver'), at('America/Vancouver')('نورث ونکوور', 'North Vancouver'),
    at('America/Edmonton')('کلگری', 'Calgary'), at('America/Edmonton')('ادمونتون', 'Edmonton'),
  ],
  AU: [
    at('Australia/Sydney')('سیدنی', 'Sydney'), at('Australia/Sydney')('کانبرا', 'Canberra'), at('Australia/Melbourne')('ملبورن', 'Melbourne'),
    at('Australia/Brisbane')('بریزبن', 'Brisbane'), at('Australia/Perth')('پرت', 'Perth'), at('Australia/Adelaide')('آدلاید', 'Adelaide'),
  ],
}

function pair(zone: string) {
  return (s: string): City => {
    const [fa, en] = s.split(':')
    return { fa: fa!, en: en!, zone }
  }
}

/** The city's name for a language: Persian for fa, English otherwise. */
export function cityName(city: City, locale: string): string {
  return locale.startsWith('fa') ? city.fa : city.en
}

/** The city a stored name stands for (in any of its languages), in that country. */
export function findCity(countryCode: string | null | undefined, name: string | null | undefined): City | null {
  const wanted = name?.trim().toLowerCase()
  if (!countryCode || !wanted) return null
  return CITIES[countryCode.toUpperCase()]?.find((c) => c.fa === name!.trim() || c.en.toLowerCase() === wanted) ?? null
}

/** Two stored city names for the same place ("Tehran" and "تهران" are one city). */
export function sameCity(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = a?.trim() ?? ''
  const y = b?.trim() ?? ''
  if (!x || !y) return false
  if (x.toLowerCase() === y.toLowerCase()) return true
  const of = (v: string) => Object.values(CITIES).flat().find((c) => c.fa === v || c.en.toLowerCase() === v.toLowerCase())
  const cx = of(x)
  return !!cx && cx === of(y)
}
