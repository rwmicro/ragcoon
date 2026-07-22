"use client"

import { Button } from "@/components/ui/button"
import { TabsContent } from "@/components/ui/tabs"
import { ArrowsClockwise } from "@phosphor-icons/react"
import {
  matchPreset,
  RETRIEVAL_PRESETS,
  type RetrievalPresetId,
} from "@/lib/rag-settings-store/presets"
import { Lightning, Scales, Sparkle } from "@phosphor-icons/react"
import { PresetCards, type PresetCardOption } from "../preset-cards"
import { useRagDashboard } from "../rag-dashboard-context"
import { CoreOptionsSection } from "./retrieval/core-options-section"
import { QueryStrategiesSection } from "./retrieval/query-strategies-section"
import { AugmentationSection } from "./retrieval/augmentation-section"
import { LanguageSection } from "./retrieval/language-section"
import { AdvancedRetrievalSection } from "./retrieval/advanced-retrieval-section"

const RETRIEVAL_PRESET_CARDS: PresetCardOption[] = [
  {
    id: "fast",
    icon: Lightning,
    iconClassName: "bg-amber-500/10 text-amber-500",
    title: "Fast",
    description: "Vector search only, small top-K. Lowest latency.",
  },
  {
    id: "balanced",
    icon: Scales,
    iconClassName: "bg-blue-500/10 text-blue-500",
    title: "Balanced",
    description: "Hybrid search + reranking. The defaults.",
  },
  {
    id: "quality",
    icon: Sparkle,
    iconClassName: "bg-violet-500/10 text-violet-500",
    title: "Max quality",
    description: "HyDE + reranking over a larger top-K. Slower.",
  },
]

export function RetrievalTab() {
  const { settings, updateRetrievalSettings, resetRetrievalSettings } =
    useRagDashboard()

  const activePreset = matchPreset(RETRIEVAL_PRESETS, settings.retrieval)

  return (
    <TabsContent value="retrieval" className="space-y-6 mt-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold mb-1">Retrieval Settings</h2>
          <p className="text-sm text-muted-foreground">Configuration for document retrieval</p>
        </div>
        <Button variant="outline" size="sm" onClick={resetRetrievalSettings}>
          <ArrowsClockwise className="size-4 mr-2" />
          Reset
        </Button>
      </div>

      <PresetCards
        options={RETRIEVAL_PRESET_CARDS}
        activeId={activePreset}
        onSelect={(id) =>
          updateRetrievalSettings(RETRIEVAL_PRESETS[id as RetrievalPresetId])
        }
      />

      <div className="grid gap-6">
        <CoreOptionsSection />
        <QueryStrategiesSection />
        <AugmentationSection />
        <LanguageSection />
        <AdvancedRetrievalSection />
      </div>
    </TabsContent>
  )
}
