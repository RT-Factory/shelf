// §5c: websites artefacts may read from, through Shelf. Public, read-only, no keys.
// Add a site here and in docs/business-rules.md §5c in one commit. Exact host names only.
export const WEB_HOSTS = [
  'api.open-meteo.com', // weather
  'geocoding-api.open-meteo.com', // place names to map points
  'api.frankfurter.app', // currency rates
  'api.coingecko.com', // crypto prices
  'en.wikipedia.org', // articles and summaries
  'api.github.com', // public repositories
  'restcountries.com', // countries
  'api.dictionaryapi.dev', // word meanings
  'pokeapi.co', // Pokémon data
  'openlibrary.org', // books
  'api.sunrise-sunset.org', // sunrise and sunset
  'date.nager.at', // public holidays
] as const;

export const WEB_LIMITS = { maxBytes: 1024 * 1024, timeoutMs: 10_000, cacheSeconds: 300 } as const;

export const isWebAllowed = (u: URL) => u.protocol === 'https:' && !u.username && !u.password && !u.port && (WEB_HOSTS as readonly string[]).includes(u.hostname);
