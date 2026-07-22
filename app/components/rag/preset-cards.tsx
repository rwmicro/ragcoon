"use client"

import { cn } from "@/lib/utils"
import type { Icon } from "@phosphor-icons/react"
import { PencilSimpleLine } from "@phosphor-icons/react"

export type PresetCardOption = {
  id: string
  icon: Icon
  /** Tailwind classes for the icon badge, e.g. "bg-amber-500/10 text-amber-500" */
  iconClassName: string
  title: string
  /** One line stating the trade-off, so the choice is informed. */
  description: string
}

type PresetCardsProps = {
  options: PresetCardOption[]
  /** Id of the preset the current settings actually match; null means custom. */
  activeId: string | null
  onSelect: (id: string) => void
}

/**
 * Row of selectable preset cards.
 *
 * The highlighted card always reflects the real settings: `activeId` comes
 * from comparing the store against each preset, not from remembering the last
 * click. Touch any advanced control below and no card matches — the row then
 * shows a "Custom settings" hint instead of a lying highlight.
 */
export function PresetCards({ options, activeId, onSelect }: PresetCardsProps) {
  return (
    <div className="space-y-2">
      <div
        role="radiogroup"
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
        style={{
          gridTemplateColumns: `repeat(auto-fit, minmax(10rem, 1fr))`,
        }}
      >
        {options.map(({ id, icon: IconComponent, iconClassName, title, description }) => {
          const selected = id === activeId
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onSelect(id)}
              className={cn(
                "flex flex-col items-start gap-2 rounded-xl border p-4 text-left transition-all",
                "hover:bg-accent/50 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-2",
                selected
                  ? "border-primary bg-primary/5 ring-1 ring-primary/40"
                  : "bg-card/50"
              )}
            >
              <div
                className={cn(
                  "flex size-8 items-center justify-center rounded-lg",
                  iconClassName
                )}
              >
                <IconComponent className="size-5" weight="duotone" />
              </div>
              <div>
                <p className="text-sm font-medium">{title}</p>
                <p className="text-muted-foreground mt-0.5 text-xs">
                  {description}
                </p>
              </div>
            </button>
          )
        })}
      </div>

      {activeId === null && (
        <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
          <PencilSimpleLine className="size-3.5" />
          Custom settings — pick a preset to start from a known profile.
        </p>
      )}
    </div>
  )
}
