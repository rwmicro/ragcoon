export type LayoutType = "sidebar" | "fullscreen"
export type NavigationPosition = "sidebar" | "header"

/**
 * Canonical shape of the user's preferences.
 *
 * Kept here rather than in the provider so server-side code (`lib/user/types`,
 * which types `UserProfile.preferences`) can import it without pulling in a
 * "use client" module. The provider had drifted into a second, incompatible
 * copy of this type — it now imports this one.
 */
export type UserPreferences = {
  layout: LayoutType
  navigationPosition: NavigationPosition
  showConversationPreviews: boolean
  enableFileUploads: boolean
  enableSearchShortcut: boolean
  promptSuggestions: boolean
  showToolInvocations: boolean
  enableTTS: boolean
  enableSTT: boolean
}

export const defaultPreferences: UserPreferences = {
  layout: "sidebar",
  navigationPosition: "sidebar",
  showConversationPreviews: false,
  enableFileUploads: true,
  enableSearchShortcut: true,
  promptSuggestions: true,
  showToolInvocations: true,
  enableTTS: false,
  enableSTT: false,
}
