// RoadWise PH settings.
// Supabase: fill these in from Project Settings > API (or Data API).
// The anon key is meant to be public; the database rules in supabase/ protect the data.
// Leave both empty to run with reports kept on the phone only.
window.RW_CONFIG = {
  supabaseUrl: 'https://hvfbsjwtpfgrclwujqel.supabase.co',
  supabaseAnonKey: 'sb_publishable_CZY_T68PWE2BRohhxJQjjQ_1q6yDaAy',

  // true once the "route" Edge Function is deployed with the ORS_KEY secret (see README).
  // Routing and search then use OpenRouteService without each driver needing a key.
  routeServer: true,

  // Where the privacy policy is published (for example on GitHub Pages). The stores require a public link.
  // Until it is set, the app opens its own copy, privacy.html.
  privacyUrl: 'https://joshuaofficialbusiness21-arch.github.io/roadwiseph/',

  // Satellite photos (Esri World Imagery): paste an ArcGIS Location Platform API key here to show the option in Settings.
  // The key is visible to anyone, so restrict it to this website in the ArcGIS dashboard.
  satelliteKey: '',

  // Show the made-up test hazards on first start. Must be false in a store build.
  testData: false,

  version: '1.0.0'
};
