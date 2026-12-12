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

  // Satellite photos (Esri World Imagery): ArcGIS Location Platform API key.
  // It is meant to be public: it can only show maps and only for this website. It expires on December 10, 2027.
  // Empty hides the satellite option.
  satelliteKey: 'AAPTapST25sDMa6nR4QhpPxaRtQ..ZPDcIqdA1muMMkKek0zfxzA9OU7H8iJ9mWZTU1TaKx69QShPQdKM5FQ4lWUOWmk616VtNRJ0kpb7LSFnh-WzKoyJDZFRmZdagNe1IXzZ4TeNRvcHvBo_In6-oPXIkXCM0uo5abfUK79EwpuNZe6rE9U_6PFpyqy46Lma06700lczo6G17cQ64jkt0KvMYORbPNXrl-DGCZoo8f3v-4GcOh3B48RnvuzMkjzFeSC61hydmheRUn7Dr2YXAT1_qx42ixMy',

  // Show the made-up test hazards on first start. Must be false in a store build.
  testData: false,

  version: '1.0.0'
};
