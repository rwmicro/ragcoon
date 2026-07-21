/**
 * Static voice catalogue: supported languages, their sample phrases and the
 * fallback voice ids. Kept out of the settings component, which is UI and
 * state — this is pure data and was making that file twice as long as its
 * actual logic.
 */

export interface VoiceLanguage {
  code: string
  name: string
  ttsVoice?: string
}

export const DEFAULT_LANGUAGES: VoiceLanguage[] = [
  { code: "ar", name: "🇸🇦 العربية (Arabic)", ttsVoice: "default" },
  { code: "zh", name: "🇨🇳 中文 (Chinese)", ttsVoice: "zf_xiaobei" },
  { code: "da", name: "🇩🇰 Dansk (Danish)", ttsVoice: "default" },
  { code: "nl", name: "🇳🇱 Nederlands (Dutch)", ttsVoice: "default" },
  { code: "en", name: "🇬🇧 English", ttsVoice: "bf_emma" },
  { code: "fi", name: "🇫🇮 Suomi (Finnish)", ttsVoice: "default" },
  { code: "fr", name: "🇫🇷 Français (French)", ttsVoice: "ff_siwis" },
  { code: "de", name: "🇩🇪 Deutsch (German)", ttsVoice: "default" },
  { code: "el", name: "🇬🇷 Ελληνικά (Greek)", ttsVoice: "default" },
  { code: "he", name: "🇮🇱 עברית (Hebrew)", ttsVoice: "default" },
  { code: "hi", name: "🇮🇳 हिन्दी (Hindi)", ttsVoice: "hf_alpha" },
  { code: "ms", name: "🇲🇾 Bahasa Melayu (Indonesian/Malay)", ttsVoice: "default" },
  { code: "it", name: "🇮🇹 Italiano (Italian)", ttsVoice: "if_sara" },
  { code: "ja", name: "🇯🇵 日本語 (Japanese)", ttsVoice: "jf_alpha" },
  { code: "ko", name: "🇰🇷 한국어 (Korean)", ttsVoice: "default" },
  { code: "no", name: "🇳🇴 Norsk (Norwegian)", ttsVoice: "default" },
  { code: "pl", name: "🇵🇱 Polski (Polish)", ttsVoice: "default" },
  { code: "pt", name: "🇵🇹 Português (Portuguese)", ttsVoice: "pf_dora" },
  { code: "ru", name: "🇷🇺 Русский (Russian)", ttsVoice: "default" },
  { code: "es", name: "🇪🇸 Español (Spanish)", ttsVoice: "ef_dora" },
  { code: "sv", name: "🇸🇪 Svenska (Swedish)", ttsVoice: "default" },
  { code: "sw", name: "🇹🇿 Kiswahili (Swahili)", ttsVoice: "default" },
  { code: "tr", name: "🇹🇷 Türkçe (Turkish)", ttsVoice: "default" },
]

// Test phrases for each language (all 23 Chatterbox-supported languages + others)
export const TEST_PHRASES: Record<string, string> = {
  ar: "مرحبا، هذا اختبار لنظام تحويل النص إلى كلام.",
  zh: "你好，这是文本转语音系统的测试。",
  da: "Hej, dette er en test af tekst-til-tale systemet.",
  nl: "Hallo, dit is een test van het tekst-naar-spraak systeem.",
  en: "Hello, this is a test of the text to speech system.",
  fi: "Hei, tämä on teksti puheeksi -järjestelmän testi.",
  fr: "Bonjour, ceci est un test du système de synthèse vocale.",
  de: "Hallo, dies ist ein Test des Text-zu-Sprache-Systems.",
  el: "Γεια σας, αυτή είναι μια δοκιμή του συστήματος μετατροπής κειμένου σε ομιλία.",
  he: "שלום, זהו מבחן של מערכת המרת טקסט לדיבור.",
  hi: "नमस्ते, यह टेक्स्ट टू स्पीच सिस्टम का परीक्षण है।",
  ms: "Halo, ini adalah ujian sistem teks ke ucapan.",
  it: "Ciao, questo è un test del sistema di sintesi vocale.",
  ja: "こんにちは、これはテキスト読み上げシステムのテストです。",
  ko: "안녕하세요, 이것은 텍스트 음성 변환 시스템의 테스트입니다.",
  no: "Hei, dette er en test av tekst-til-tale systemet.",
  pl: "Cześć, to jest test systemu zamiany tekstu na mowę.",
  pt: "Olá, este é um teste do sistema de conversão de texto em fala.",
  ru: "Здравствуйте, это тест системы преобразования текста в речь.",
  es: "Hola, esta es una prueba del sistema de texto a voz.",
  sv: "Hej, detta är ett test av text-till-tal systemet.",
  sw: "Hujambo, hii ni jaribio la mfumo wa kubadilisha maandishi kuwa sauti.",
  tr: "Merhaba, bu metin okuma sisteminin bir testidir.",
}

// Fallback voice mappings (will be overridden by API data)
export const AVAILABLE_VOICES = {
  en: ["af_bella", "bf_emma"],
  ar: ["default"],
  da: ["default"],
  de: ["default"],
  el: ["default"],
  es: ["ef_dora"],
  fi: ["default"],
  fr: ["ff_siwis"],
  he: ["default"],
  hi: ["hf_alpha"],
  it: ["if_sara"],
  ja: ["jf_alpha"],
  ko: ["default"],
  ms: ["default"],
  nl: ["default"],
  no: ["default"],
  pl: ["default"],
  pt: ["pf_dora"],
  ru: ["default"],
  sv: ["default"],
  sw: ["default"],
  tr: ["default"],
  zh: ["zf_xiaobei"],
}
