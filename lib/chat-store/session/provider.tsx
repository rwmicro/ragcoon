"use client"

import { usePathname } from "next/navigation"
import { createContext, useContext, useEffect, useRef, useState } from "react"

type ChatSessionContextType = {
  chatId: string | null
  setChatId: (chatId: string | null) => void
}

const ChatSessionContext = createContext<ChatSessionContextType>({
  chatId: null,
  setChatId: () => {},
})

export const useChatSession = () => useContext(ChatSessionContext)

export function ChatSessionProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const pathname = usePathname()

  // Extract chatId from pathname
  const urlChatId = pathname?.startsWith("/c/") ? pathname.split("/c/")[1] : null

  // Internal state for chatId - allows programmatic updates
  const [chatId, setChatIdInternal] = useState<string | null>(urlChatId)

  // Track if chatId was set programmatically (to prevent URL overriding it).
  // A ref, not state: it is a one-shot flag consumed by the effect below and
  // must not cause a render.
  const isProgrammaticUpdateRef = useRef(false)

  // Wrapper for setChatId that marks updates as programmatic
  const setChatId = (newChatId: string | null) => {
    isProgrammaticUpdateRef.current = true
    setChatIdInternal(newChatId)
  }

  // Sync with URL changes (for router.push, back button, etc.)
  // BUT: Don't override programmatic updates immediately
  useEffect(() => {
    // If this is a programmatic update, allow the URL to be out of sync temporarily
    // The caller is responsible for updating the URL via history.replaceState
    if (isProgrammaticUpdateRef.current) {
      isProgrammaticUpdateRef.current = false
      return
    }

    if (urlChatId !== chatId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- keep local state in sync with the URL
      setChatIdInternal(urlChatId)
    }
  }, [urlChatId, pathname, chatId])

  return (
    <ChatSessionContext.Provider value={{ chatId, setChatId }}>
      {children}
    </ChatSessionContext.Provider>
  )
}
