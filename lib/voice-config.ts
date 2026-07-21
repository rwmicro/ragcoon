import { normalizeBaseUrl } from "@/lib/url"

export const DEFAULT_VOICE_API_URL = "http://localhost:8002"

/**
 * Resolve the voice (TTS/STT) backend URL for the browser.
 *
 * The value can come from three places, in decreasing priority: an explicit
 * override, the user's saved settings, and the build-time env default. All
 * three are normalized, since the env file and the settings input both accept
 * free-form text and are routinely missing the `http://` prefix.
 */
export function getVoiceApiUrl(override?: string): string {
  if (override) return normalizeBaseUrl(override, DEFAULT_VOICE_API_URL)

  const envUrl = normalizeBaseUrl(
    process.env.NEXT_PUBLIC_VOICE_API_URL,
    DEFAULT_VOICE_API_URL
  )

  if (typeof window === "undefined") return envUrl

  try {
    const settings = localStorage.getItem("voiceSettings")
    if (settings) {
      return normalizeBaseUrl(JSON.parse(settings)?.apiUrl, envUrl)
    }
  } catch (e) {
    console.warn("Failed to read voice settings", e)
  }

  return envUrl
}
