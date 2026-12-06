import { getAllModels } from "@/lib/models"
import { requireLocalRequest } from "@/lib/local-only"
import { generateText, wrapLanguageModel, extractReasoningMiddleware } from "ai"
import { logger } from "@/lib/logger"

export async function POST(req: Request) {
  const denied = requireLocalRequest(req)
  if (denied) return denied

  try {
    const { message, model } = await req.json()

    if (!message || typeof message !== "string") {
      return Response.json({ title: "New Chat" })
    }

    const allModels = await getAllModels()
    const modelConfig = allModels.find((m) => m.id === model)

    if (!modelConfig?.apiSdk) {
      // Fallback: derive title from first meaningful words
      const title = message.slice(0, 60).trim().replace(/\n/g, " ")
      return Response.json({ title: title || "New Chat" })
    }

    const sdkModel = wrapLanguageModel({
      model: modelConfig.apiSdk(undefined),
      middleware: extractReasoningMiddleware({ tagName: "think" }),
    })

    const { text } = await generateText({
      model: sdkModel,
      prompt: `Generate a concise title (3-5 words max) for a conversation that starts with this message. Reply with ONLY the title, no quotes, no punctuation, no explanation:\n\n${message.slice(0, 500)}`,
      maxOutputTokens: 15,
      temperature: 0.3,
    })

    const title = text.trim().replace(/^["']|["']$/g, "").slice(0, 60)
    return Response.json({ title: title || "New Chat" })
  } catch (error) {
    logger.error({ err: error }, "[generate-title] error")
    return Response.json({ title: "New Chat" })
  }
}
