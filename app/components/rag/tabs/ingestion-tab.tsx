"use client"

import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import { Badge } from "@/components/ui/badge"
import { TabsContent } from "@/components/ui/tabs"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { GearSix, CaretDown, MagicWand, BookOpenText, FileText, Notepad } from "@phosphor-icons/react"
import {
  INGESTION_PRESETS,
  matchPreset,
  type IngestionPresetId,
} from "@/lib/rag-settings-store/presets"
import { PresetCards, type PresetCardOption } from "../preset-cards"
import { cn } from "@/lib/utils"
import { EmbeddingModelSelector } from "../embedding-model-selector"
import { useRagDashboard } from "../rag-dashboard-context"

const INGESTION_PRESET_CARDS: PresetCardOption[] = [
  {
    id: "auto",
    icon: MagicWand,
    iconClassName: "bg-blue-500/10 text-blue-500",
    title: "Auto",
    description: "Semantic chunking, medium size. The defaults.",
  },
  {
    id: "documentation",
    icon: BookOpenText,
    iconClassName: "bg-emerald-500/10 text-emerald-500",
    title: "Documentation",
    description: "Heading-aware splitting for Markdown and docs.",
  },
  {
    id: "long-documents",
    icon: FileText,
    iconClassName: "bg-violet-500/10 text-violet-500",
    title: "Long documents",
    description: "Bigger chunks and overlap for papers and reports.",
  },
  {
    id: "notes",
    icon: Notepad,
    iconClassName: "bg-amber-500/10 text-amber-500",
    title: "Short notes",
    description: "Small chunks for snippets and short pages.",
  },
]

export function IngestionTab() {
  const {
    settings,
    updateIngestionSettings,
    extendedIngestion,
    setExtendedIngestion,
    advancedIngestionOpen,
    setAdvancedIngestionOpen,
  } = useRagDashboard()

  return (
    <TabsContent value="ingestion" className="space-y-6 mt-6">
      <div>
        <h2 className="text-lg font-semibold mb-1">Ingestion Settings</h2>
        <p className="text-sm text-muted-foreground">
          Configuration for document processing and indexing
        </p>
      </div>

      {/* Applies to the NEXT upload: the uploader reads these settings at
          ingestion time, so already-indexed collections are untouched. */}
      <PresetCards
        options={INGESTION_PRESET_CARDS}
        activeId={matchPreset(INGESTION_PRESETS, settings.ingestion)}
        onSelect={(id) =>
          updateIngestionSettings(INGESTION_PRESETS[id as IngestionPresetId])
        }
      />

      <div className="grid gap-6">
        {/* Embedding Model */}
        <div className="space-y-3 p-5 rounded-xl border bg-card/50">
          <EmbeddingModelSelector
            value={settings.ingestion.embeddingModel}
            onChange={(value) => updateIngestionSettings({ embeddingModel: value })}
          />
        </div>

        {/* Embedding Provider */}
        <div className="space-y-3 p-5 rounded-xl border bg-card/50">
          <Label className="text-sm font-medium">Embedding Provider</Label>
          <Select
            value={extendedIngestion.embeddingProvider}
            onValueChange={(value: "ollama" | "huggingface" | "auto") =>
              setExtendedIngestion({ ...extendedIngestion, embeddingProvider: value })
            }
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="auto">Auto (detect from model name)</SelectItem>
              <SelectItem value="huggingface">HuggingFace</SelectItem>
              <SelectItem value="ollama">Ollama</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            Provider for embedding model inference
          </p>
        </div>

        {/* Reranker Model */}
        <div className="space-y-3 p-5 rounded-xl border bg-card/50">
          <Label className="text-sm font-medium">Reranker Model</Label>
          <Select
            value={extendedIngestion.rerankerModel}
            onValueChange={(value) => setExtendedIngestion({ ...extendedIngestion, rerankerModel: value })}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="BAAI/bge-reranker-large">BAAI BGE Reranker Large (560M)</SelectItem>
              <SelectItem value="BAAI/bge-reranker-base">BAAI BGE Reranker Base (278M)</SelectItem>
              <SelectItem value="BAAI/bge-reranker-v2-m3">BAAI BGE Reranker v2 M3 (568M)</SelectItem>
              <SelectItem value="cross-encoder/ms-marco-MiniLM-L-6-v2">MS MARCO MiniLM L6 (Small, 80M)</SelectItem>
              <SelectItem value="cross-encoder/ms-marco-MiniLM-L-12-v2">MS MARCO MiniLM L12 (Medium, 134M)</SelectItem>
              <SelectItem value="jinaai/jina-reranker-v1-base-en">Jina Reranker v1 Base (137M)</SelectItem>
              <SelectItem value="jinaai/jina-reranker-v1-turbo-en">Jina Reranker v1 Turbo (38M)</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            Cross-encoder model for reranking retrieved chunks
          </p>
        </div>

        {/* Chunking Strategy */}
        <div className="space-y-3 p-5 rounded-xl border bg-card/50">
          <Label className="text-sm font-medium">Chunking Strategy</Label>
          <Select
            value={settings.ingestion.chunkingStrategy}
            onValueChange={(value) =>
              updateIngestionSettings({
                chunkingStrategy: value as typeof settings.ingestion.chunkingStrategy,
              })
            }
          >
            <SelectTrigger className="h-10 text-sm">
              <SelectValue placeholder="Select strategy" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="smart">Smart (backend picks per document)</SelectItem>
              <SelectItem value="semantic">Semantic (topic boundaries)</SelectItem>
              <SelectItem value="recursive">Recursive (fixed-size splits)</SelectItem>
              <SelectItem value="markdown">Markdown (heading-aware)</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            Applies to every ingestion route: file, folder, URL and async uploads.
          </p>
        </div>

        {/* Chunk Size */}
        <div className="space-y-3 p-5 rounded-xl border bg-card/50">
          <div className="flex justify-between items-center">
            <Label className="text-sm font-medium">Target Chunk Size (tokens)</Label>
            <Badge
              variant={settings.ingestion.chunkSize > 512 ? "destructive" : "secondary"}
              className="tabular-nums"
            >
              {settings.ingestion.chunkSize}
            </Badge>
          </div>
          <Slider
            value={[settings.ingestion.chunkSize]}
            onValueChange={([value]) => updateIngestionSettings({ chunkSize: value })}
            min={100}
            max={2000}
            step={50}
          />
          <p className="text-xs text-muted-foreground">
            In tokens. Stay under the embedding model&apos;s window (512 for
            e5-large): anything past it is cut off before embedding and becomes
            invisible to retrieval.
          </p>
          {settings.ingestion.chunkSize > 512 && (
            <p className="text-xs font-medium text-amber-600 dark:text-amber-500">
              ⚠ Above the 512-token embedding window — the end of every chunk
              will not be searchable.
            </p>
          )}
        </div>

        {/* Min/Max Chunk Size */}
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-3 p-5 rounded-xl border bg-card/50">
            <div className="flex justify-between items-center">
              <Label className="text-sm font-medium">Min Chunk Size</Label>
              <Badge variant="secondary" className="tabular-nums text-[10px]">
                {extendedIngestion.minChunkSize}
              </Badge>
            </div>
            <Slider
              value={[extendedIngestion.minChunkSize]}
              onValueChange={([value]) => setExtendedIngestion({ ...extendedIngestion, minChunkSize: value })}
              min={50}
              max={500}
              step={50}
            />
          </div>

          <div className="space-y-3 p-5 rounded-xl border bg-card/50">
            <div className="flex justify-between items-center">
              <Label className="text-sm font-medium">Max Chunk Size</Label>
              <Badge variant="secondary" className="tabular-nums text-[10px]">
                {extendedIngestion.maxChunkSize}
              </Badge>
            </div>
            <Slider
              value={[extendedIngestion.maxChunkSize]}
              onValueChange={([value]) => setExtendedIngestion({ ...extendedIngestion, maxChunkSize: value })}
              min={1000}
              max={4000}
              step={500}
            />
          </div>
        </div>

        {/* Chunk Overlap */}
        <div className="space-y-3 p-5 rounded-xl border bg-card/50">
          <div className="flex justify-between items-center">
            <Label className="text-sm font-medium">Chunk Overlap</Label>
            <Badge variant="secondary" className="tabular-nums">
              {settings.ingestion.chunkOverlap}
            </Badge>
          </div>
          <Slider
            value={[settings.ingestion.chunkOverlap]}
            onValueChange={([value]) => updateIngestionSettings({ chunkOverlap: value })}
            min={0}
            max={500}
            step={10}
          />
          <p className="text-xs text-muted-foreground">Overlap between consecutive chunks</p>
        </div>

        {/* Advanced Ingestion Options */}
        <Collapsible open={advancedIngestionOpen} onOpenChange={setAdvancedIngestionOpen}>
          <CollapsibleTrigger asChild>
            <Button variant="outline" className="w-full justify-between">
              <span className="flex items-center gap-2">
                <GearSix className="size-4" />
                Advanced Ingestion Options
              </span>
              <CaretDown
                className={cn(
                  "size-4 transition-transform",
                  advancedIngestionOpen && "transform rotate-180"
                )}
              />
            </Button>
          </CollapsibleTrigger>

          <CollapsibleContent className="space-y-4 mt-4">
            <div className="space-y-4 p-5 rounded-xl border bg-card/50">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label className="text-sm">Ollama Embedding</Label>
                  <p className="text-xs text-muted-foreground">Use Ollama for embeddings</p>
                </div>
                <Switch
                  checked={settings.ingestion.useOllamaEmbedding}
                  onCheckedChange={(checked) => updateIngestionSettings({ useOllamaEmbedding: checked })}
                />
              </div>

              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label className="text-sm">Hybrid Embedding</Label>
                  <p className="text-xs text-muted-foreground">Combine linguistic and structural</p>
                </div>
                <Switch
                  checked={settings.ingestion.useHybridEmbedding}
                  onCheckedChange={(checked) => updateIngestionSettings({ useHybridEmbedding: checked })}
                />
              </div>

              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label className="text-sm">Adaptive Fusion</Label>
                  <p className="text-xs text-muted-foreground text-orange-500">
                    ⚠️ Uses 3x memory (loads 3 models)
                  </p>
                </div>
                <Switch
                  checked={settings.ingestion.useAdaptiveFusion}
                  onCheckedChange={(checked) => updateIngestionSettings({ useAdaptiveFusion: checked })}
                />
              </div>

              {settings.ingestion.useHybridEmbedding && (
                <div className="space-y-3 pt-4 border-t">
                  <div className="flex justify-between items-center">
                    <Label className="text-xs">Structural Weight</Label>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {settings.ingestion.structuralWeight.toFixed(2)}
                    </span>
                  </div>
                  <Slider
                    value={[settings.ingestion.structuralWeight]}
                    onValueChange={([value]) => updateIngestionSettings({ structuralWeight: value })}
                    min={0}
                    max={1}
                    step={0.1}
                  />
                </div>
              )}
            </div>
          </CollapsibleContent>
        </Collapsible>
      </div>
    </TabsContent>
  )
}
