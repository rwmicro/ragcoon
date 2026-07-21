import useClickOutside from "@/components/motion-primitives/useClickOutside"
import { Button } from "@/components/ui/button"
import { Quote } from "lucide-react"
import { RefObject, useLayoutEffect, useRef, useState } from "react"

const BUTTON_HEIGHT = 60

type QuoteButtonProps = {
  mousePosition: { x: number; y: number }
  onQuote: () => void
  messageContainerRef: RefObject<HTMLElement | null>
  onDismiss: () => void
}

export function QuoteButton({
  mousePosition,
  onQuote,
  messageContainerRef,
  onDismiss,
}: QuoteButtonProps) {
  const buttonRef = useRef<HTMLDivElement>(null)
  useClickOutside(buttonRef as RefObject<HTMLElement>, onDismiss)

  // Measured after the DOM is in place rather than during render: reading a
  // ref while rendering is both unsound for the compiler and wrong here — on
  // the first pass the container ref can still be null, which used to pin the
  // button to {0,0} with nothing to recompute it. useLayoutEffect runs before
  // paint, so the corrected position is never visible as a jump.
  const [position, setPosition] = useState<{ top: number; left: number } | null>(
    null
  )

  useLayoutEffect(() => {
    const containerRect = messageContainerRef.current?.getBoundingClientRect()
    if (!containerRect) return

    setPosition({
      top: mousePosition.y - containerRect.top - BUTTON_HEIGHT,
      left: mousePosition.x - containerRect.left,
    })
  }, [mousePosition.x, mousePosition.y, messageContainerRef])

  return (
    <div
      ref={buttonRef}
      className="absolute z-50 flex gap-2 rounded-full"
      style={{
        top: position?.top ?? 0,
        left: position?.left ?? 0,
        transform: "translateX(-50%)",
        visibility: position ? "visible" : "hidden",
      }}
    >
      <Button
        onClick={onQuote}
        className="flex size-10 items-center gap-1 rounded-full px-3 py-1 text-base"
        aria-label="Ask follow up"
      >
        <Quote className="size-4" />
      </Button>
    </div>
  )
}
