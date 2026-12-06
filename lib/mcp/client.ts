import { createMCPClient, type MCPClient } from "@ai-sdk/mcp"
import { StdioMCPTransport } from "@ai-sdk/mcp/mcp-stdio"
import type { ToolSet } from "ai"
import { readMCPConfig, type MCPServerConfig } from "./config"
import { logger } from "@/lib/logger"

let cachedTools: ToolSet | null = null
let cacheExpiresAt = 0
const CACHE_TTL_MS = 60_000

export function invalidateMCPToolsCache() {
  cachedTools = null
  cacheExpiresAt = 0
}

/**
 * Only the stdio transport needs hand-construction; the HTTP and SSE ones are
 * described declaratively and built by `@ai-sdk/mcp` itself.
 */
function createTransportConfig(serverConfig: MCPServerConfig) {
  const transportType = serverConfig.transport ?? "stdio"

  if (transportType === "stdio") {
    if (!serverConfig.command) throw new Error("stdio transport requires a command")
    return new StdioMCPTransport({
      command: serverConfig.command,
      args: serverConfig.args ?? [],
      env: serverConfig.env,
    })
  }

  if (!serverConfig.url) throw new Error(`${transportType} transport requires a url`)

  return {
    type: transportType,
    url: serverConfig.url,
    ...(serverConfig.headers ? { headers: serverConfig.headers } : {}),
  } as const
}

export async function getMCPTools(): Promise<ToolSet> {
  if (cachedTools && Date.now() < cacheExpiresAt) {
    return cachedTools
  }

  const config = readMCPConfig()
  const enabledServers = Object.entries(config.servers).filter(
    ([, s]) => s.enabled !== false
  )

  if (enabledServers.length === 0) {
    cachedTools = {}
    cacheExpiresAt = Date.now() + CACHE_TTL_MS
    return cachedTools
  }

  const allTools: ToolSet = {}
  const clients: MCPClient[] = []

  await Promise.all(
    enabledServers.map(async ([name, serverConfig]) => {
      try {
        const client = await createMCPClient({
          transport: createTransportConfig(serverConfig),
        })
        clients.push(client)
        const tools = await client.tools()
        Object.assign(allTools, tools)
      } catch (error) {
        logger.warn({ err: error, server: name }, "[MCP] failed to connect to server")
      }
    })
  )

  // Close all clients after collecting their tools
  await Promise.all(
    clients.map(client =>
      client.close().catch((err: unknown) =>
        logger.warn({ err }, "[MCP] error closing client")
      )
    )
  )

  cachedTools = allTools
  cacheExpiresAt = Date.now() + CACHE_TTL_MS
  return allTools
}
