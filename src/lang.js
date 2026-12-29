// Languages, voices and the fixed words the box says.
// The amount is always spoken from these templates, never from model output.

export const LANGS = {
  'hi-IN': { name: 'Hindi', native: 'हिन्दी', out: '{a} रुपये गए!', in: '{a} रुपये आए!', kept: '{a} रुपये बच गए!', hello: 'नमस्ते! अब पैसा जाएगा, तो मैं बोलूँगी।' },
  'en-IN': { name: 'English', native: 'English', out: '{a} rupees gone!', in: '{a} rupees came in!', kept: '{a} rupees saved!', hello: 'Hello! From now on, when money leaves, I speak.' },
  'bn-IN': { name: 'Bengali', native: 'বাংলা', out: '{a} টাকা গেল!', in: '{a} টাকা এল!', kept: '{a} টাকা বেঁচে গেল!', hello: 'নমস্কার! এবার টাকা গেলেই আমি বলব।' },
  'ta-IN': { name: 'Tamil', native: 'தமிழ்', out: '{a} ரூபாய் போச்சு!', in: '{a} ரூபாய் வந்தாச்சு!', kept: '{a} ரூபாய் மிச்சம்!', hello: 'வணக்கம்! இனி பணம் போனா, நான் சொல்லுவேன்.' },
  'te-IN': { name: 'Telugu', native: 'తెలుగు', out: '{a} రూపాయలు పోయాయి!', in: '{a} రూపాయలు వచ్చాయి!', kept: '{a} రూపాయలు మిగిలాయి!', hello: 'నమస్కారం! ఇక డబ్బు పోతే, నేను చెప్తాను.' },
  'kn-IN': { name: 'Kannada', native: 'ಕನ್ನಡ', out: '{a} ರೂಪಾಯಿ ಹೋಯ್ತು!', in: '{a} ರೂಪಾಯಿ ಬಂತು!', kept: '{a} ರೂಪಾಯಿ ಉಳೀತು!', hello: 'ನಮಸ್ಕಾರ! ಇನ್ಮೇಲೆ ದುಡ್ಡು ಹೋದ್ರೆ, ನಾನು ಹೇಳ್ತೀನಿ.' },
  'ml-IN': { name: 'Malayalam', native: 'മലയാളം', out: '{a} രൂപ പോയി!', in: '{a} രൂപ വന്നു!', kept: '{a} രൂപ ലാഭിച്ചു!', hello: 'നമസ്കാരം! ഇനി പണം പോയാൽ, ഞാൻ പറയും.' },
  'mr-IN': { name: 'Marathi', native: 'मराठी', out: '{a} रुपये गेले!', in: '{a} रुपये आले!', kept: '{a} रुपये वाचले!', hello: 'नमस्कार! आता पैसे गेले, की मी बोलणार.' },
  'gu-IN': { name: 'Gujarati', native: 'ગુજરાતી', out: '{a} રૂપિયા ગયા!', in: '{a} રૂપિયા આવ્યા!', kept: '{a} રૂપિયા બચી ગયા!', hello: 'નમસ્તે! હવે પૈસા જશે, તો હું બોલીશ.' },
  'pa-IN': { name: 'Punjabi', native: 'ਪੰਜਾਬੀ', out: '{a} ਰੁਪਏ ਗਏ!', in: '{a} ਰੁਪਏ ਆਏ!', kept: '{a} ਰੁਪਏ ਬਚ ਗਏ!', hello: 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ! ਹੁਣ ਪੈਸੇ ਜਾਣਗੇ, ਤਾਂ ਮੈਂ ਬੋਲਾਂਗੀ।' },
  'od-IN': { name: 'Odia', native: 'ଓଡ଼ିଆ', out: '{a} ଟଙ୍କା ଗଲା!', in: '{a} ଟଙ୍କା ଆସିଲା!', kept: '{a} ଟଙ୍କା ବଞ୍ଚିଗଲା!', hello: 'ନମସ୍କାର! ଏବେ ଟଙ୍କା ଗଲେ, ମୁଁ କହିବି।' },
};

export const PERSONAS = {
  mummy: {
    name: 'Mummy',
    style: 'an Indian mother who loves her child and cannot believe what they just spent money on. Warm, dramatic, a little guilt. Never insulting.',
  },
  commentator: {
    name: 'Cricket commentator',
    style: 'an over-excited cricket commentator calling the purchase like a ball in a tense final over. Use cricket words.',
  },
  news: {
    name: 'Breaking news',
    style: 'a breathless TV news anchor treating a tiny purchase as national breaking news.',
  },
  suspense: {
    name: 'Crime show',
    style: 'the slow, grave narrator of a late-night crime show, treating the purchase as the moment everything went wrong.',
  },
};

const VOICES = {
  'hi-IN': ['suman_hi_companion', 'ratan_hi_sports', 'simran_hi_news_breaking', 'mukul_hi_suspense'],
  'en-IN': ['aparna_en_companion', 'ashwin_en_sports_energetic', 'shubh_en_narration', 'rustom_en_suspense'],
  'bn-IN': ['roopa_bn_conversational', 'arnab_bn_conversation', 'arnab_bn_conversation', 'bimal_bn_suspense'],
  'ta-IN': ['nila_ta_customer', 'aravind_ta_ads', 'senthil_ta_documentary', 'aravind_ta_suspense'],
  'te-IN': ['kavitha_te_conversation', 'chiranjeevi_te_stories', 'raviteja_te_narration', 'harika_te_stories_dramatic'],
  'kn-IN': ['chaitra_kn_conversation', 'yashas_kn_sales', 'chetan_kn_conversation', 'hamsa_kn_narration'],
  'ml-IN': ['anagha_ml_companion', 'midhun_ml_companion', 'sreejith_ml_customer', 'midhun_ml_companion'],
  'mr-IN': ['ishita_mr_conversational', 'nilesh_mr_conversation', 'soham_mr_narration', 'mukul_mr_stories'],
  'gu-IN': ['pooja_gu_conversational', 'bhavik_gu_conversation', 'bhavik_gu_conversation', 'bhavik_gu_conversation'],
  'pa-IN': ['harpreet_pa_narration', 'anand_pa_conversation', 'jaspal_pa_banking', 'jaspal_pa_banking'],
  'od-IN': ['snigdha_or_customer', 'niranjan_or_companion', 'prasanta_or_documentary', 'soumya_or_stories'],
};

export const isLang = (l) => Object.hasOwn(LANGS, l);
export const isPersona = (p) => Object.hasOwn(PERSONAS, p);

export function voiceFor(lang, persona) {
  const i = Math.max(0, Object.keys(PERSONAS).indexOf(persona));
  return (VOICES[lang] || VOICES['hi-IN'])[i];
}

/** The fixed part of an announcement: "₹349 gone! Swiggy." */
export function fixedLine(lang, direction, amount, merchant) {
  const t = LANGS[lang] || LANGS['hi-IN'];
  const text = (t[direction] || t.out).replace('{a}', spokenAmount(amount));
  return merchant ? `${text} ${merchant}.` : text;
}

function spokenAmount(n) {
  const r = Math.round(n * 100) / 100;
  return Number.isInteger(r) ? r.toLocaleString('en-IN') : r.toLocaleString('en-IN', { minimumFractionDigits: 2 });
}
