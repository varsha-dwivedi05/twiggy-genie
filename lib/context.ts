export type MealContext = {
  city: string;
  slot: 'breakfast' | 'lunch' | 'evening' | 'dinner' | 'late-night';
  slotLabel: string;
  hourIst: number;
  tempC: number | null;
  weatherLabel: string;
  isRainy: boolean;
  isHot: boolean;
  isCool: boolean;
  suggestionHint: string;
  keywords: string[];
  badge: string;
};

const CITY_COORDS: Record<string, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 },
};

// Simple in-memory cache (10 min TTL) so Open-Meteo is rarely hit.
const weatherCache = new Map<
  string,
  { expiresAt: number; tempC: number | null; code: number | null }
>();

function describeWmoCode(code: number | null): { label: string; isRainy: boolean } {
  if (code === null) return { label: 'Pleasant', isRainy: false };
  if (code === 0) return { label: 'Clear', isRainy: false };
  if (code <= 3) return { label: 'Cloudy', isRainy: false };
  if (code <= 49) return { label: 'Misty', isRainy: false };
  if (code <= 69 || (code >= 80 && code <= 82) || code >= 95) {
    return { label: 'Rainy', isRainy: true };
  }
  return { label: 'Breezy', isRainy: false };
}

function getIstHour(date = new Date()): number {
  const ist = new Date(date.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.getUTCHours();
}

function getMealSlot(hourIst: number): {
  slot: MealContext['slot'];
  slotLabel: string;
  slotKeywords: string[];
  slotHint: string;
} {
  if (hourIst >= 5 && hourIst < 11) {
    return {
      slot: 'breakfast',
      slotLabel: 'Morning',
      slotKeywords: ['dosa', 'idli', 'vada', 'upma', 'poha', 'paratha', 'south indian'],
      slotHint: 'fresh breakfast classics like dosa, idli, or vada',
    };
  }
  if (hourIst >= 11 && hourIst < 16) {
    return {
      slot: 'lunch',
      slotLabel: 'Lunchtime',
      slotKeywords: ['biryani', 'thali', 'rice', 'dal', 'paneer', 'pulao', 'bowl'],
      slotHint: 'hearty lunch bowls, biryani, or comforting dal & rice',
    };
  }
  if (hourIst >= 16 && hourIst < 19) {
    return {
      slot: 'evening',
      slotLabel: 'Evening',
      slotKeywords: ['chaat', 'pav', 'samosa', 'puri', 'bhel', 'dabeli', 'street food', 'noodle'],
      slotHint: 'evening street-food snacks and crispy bites',
    };
  }
  if (hourIst >= 19 && hourIst < 23) {
    return {
      slot: 'dinner',
      slotLabel: 'Dinner',
      slotKeywords: ['paneer', 'tikka', 'biryani', 'kadai', 'makhani', 'north indian', 'noodle', 'dal'],
      slotHint: 'warm dinner favourites and rich curries',
    };
  }
  return {
    slot: 'late-night',
    slotLabel: 'Late night',
    slotKeywords: ['noodle', 'fried rice', 'biryani', 'roll', 'pav', 'brownie', 'dessert', 'chinese'],
    slotHint: 'easy late-night comfort food and sweet treats',
  };
}

async function fetchWeather(city: string): Promise<{ tempC: number | null; code: number | null }> {
  const cached = weatherCache.get(city);
  if (cached && cached.expiresAt > Date.now()) {
    return { tempC: cached.tempC, code: cached.code };
  }

  const coords = CITY_COORDS[city] ?? CITY_COORDS.Bengaluru;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1800);
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat}&longitude=${coords.lng}&current=temperature_2m,weather_code&timezone=Asia%2FKolkata`;
    const res = await fetch(url, { signal: controller.signal, cache: 'no-store' });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const tempC =
      typeof data?.current?.temperature_2m === 'number'
        ? Math.round(data.current.temperature_2m)
        : null;
    const code =
      typeof data?.current?.weather_code === 'number' ? data.current.weather_code : null;
    weatherCache.set(city, { expiresAt: Date.now() + 10 * 60 * 1000, tempC, code });
    return { tempC, code };
  } catch {
    weatherCache.set(city, { expiresAt: Date.now() + 2 * 60 * 1000, tempC: null, code: null });
    return { tempC: null, code: null };
  }
}

export async function getMealContext(city: string): Promise<MealContext> {
  const safeCity = city && CITY_COORDS[city] ? city : 'Bengaluru';
  const hourIst = getIstHour();
  const { slot, slotLabel, slotKeywords, slotHint } = getMealSlot(hourIst);
  const { tempC, code } = await fetchWeather(safeCity);
  const { label: weatherLabel, isRainy } = describeWmoCode(code);

  const isHot = tempC !== null && tempC >= 32;
  const isCool = tempC !== null && tempC <= 22;

  const keywords = [...slotKeywords];
  let weatherHint = '';
  if (isRainy) {
    keywords.unshift('masala', 'dosa', 'chaat', 'tikka', 'manchurian', 'soup', 'noodle');
    weatherHint = 'Since it is rainy, prioritise hot, crispy, comforting food.';
  } else if (isHot) {
    keywords.unshift('salad', 'rasmalai', 'kulfi', 'custard', 'healthy', 'sprout', 'sweet');
    weatherHint = 'Since it is warm outside, prioritise light, refreshing, or chilled picks.';
  } else if (isCool) {
    keywords.unshift('dal', 'kadai', 'makhani', 'biryani', 'masala', 'paratha');
    weatherHint = 'Since the weather is cool, prioritise warm, hearty dishes.';
  }

  const tempPart = tempC !== null ? ` · ${tempC}°C` : '';
  const badge = `${weatherLabel} ${slotLabel.toLowerCase()} in ${safeCity}${tempPart}`;
  const suggestionHint = `It is ${slotLabel.toLowerCase()} (${hourIst}:00 IST) in ${safeCity}${
    tempC !== null ? ` (${tempC}°C, ${weatherLabel})` : ''
  }. Great fit: ${slotHint}. ${weatherHint}`.trim();

  return {
    city: safeCity,
    slot,
    slotLabel,
    hourIst,
    tempC,
    weatherLabel,
    isRainy,
    isHot,
    isCool,
    suggestionHint,
    keywords: [...new Set(keywords)],
    badge,
  };
}
