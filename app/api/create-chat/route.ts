import { createChatInDb } from "./api"
import { requireLocalRequest } from "@/lib/local-only"
import { logger } from "@/lib/logger"

export async function POST(request: Request) {
  const denied = requireLocalRequest(request)
  if (denied) return denied

  try {
    const { userId, title, model, projectId } =
      await request.json()

    if (!userId) {
      return new Response(JSON.stringify({ error: "Missing userId" }), {
        status: 400,
      })
    }

    const chat = await createChatInDb({
      userId,
      title,
      model,
      projectId,
    })

    if (!chat) {
      return new Response(
        JSON.stringify({ error: "Failed to create chat." }),
        { status: 503 }
      )
    }

    return new Response(JSON.stringify({ chat }), { status: 200 })
  } catch (err: unknown) {
    logger.error({ err }, "error in create-chat endpoint")

    if (err instanceof Error && err.message === "DAILY_LIMIT_REACHED") {
      return new Response(
        JSON.stringify({ error: err.message, code: "DAILY_LIMIT_REACHED" }),
        { status: 403 }
      )
    }

    return new Response(
      JSON.stringify({
        error: (err as Error).message || "Internal server error",
      }),
      { status: 500 }
    )
  }
}
