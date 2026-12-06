<div align="center">
  <img src='./public/logo.jpg' height='100' width='100' style='border-radius: 15px' />
  <h1>Ragcoon</h1>
  <p>A modern chat interface with RAG (Retrieval Augmented Generation) capabilities</p>
</div>

## Features

- **RAG Integration** — Upload documents (PDF, text) and chat with your knowledge base via a Python RAG backend
- **Smart Chunking** — Optimized document processing with semantic and hybrid chunking
- **Multi-provider LLM** — Ollama, LM Studio (both local) and Hugging Face Inference API models out of the box. Thinking models (Qwen3, DeepSeek-R1, GPT-OSS…) have their reasoning rendered in a dedicated, collapsible UI.
- **Web Search** — Optional real-time web search via [Tavily](https://tavily.com) (toggle per message)
- **MCP Tools** — Connect any [Model Context Protocol](https://modelcontextprotocol.io) server to extend the model with external tools
- **Voice Mode** — Real-time voice conversations with TTS/STT support
- **Modern UI** — Clean, responsive interface built with Next.js and React

## Running with Docker

Copy the example environment file and fill in your API keys, then start the app:

```sh
cp .env.example .env
# edit .env with your keys (see Environment variables below)
docker compose up --build
```

The app will be available at <http://localhost:3000>. SQLite data is persisted in a named Docker volume (`ragcoon_data`), and the schema is migrated automatically on every boot. By default the container expects Ollama, LM Studio and the RAG backend to run on the host machine; override `OLLAMA_BASE_URL`, `LMSTUDIO_BASE_URL` and `RAG_API_URL` in `.env` if they live elsewhere.

> **Note – host services must listen on `0.0.0.0`**
>
> On Linux, Docker containers reach the host via a gateway bridge, not via
> `127.0.0.1`. If Ollama (or any other API) is bound to the loopback interface
> only, the container will not be able to connect even though the service is
> running on the same machine.
>
> To make Ollama reachable from the container, start it with:
> ```sh
> OLLAMA_HOST=0.0.0.0 ollama serve
> ```
> Or set it permanently in the systemd service:
> ```sh
> sudo systemctl edit ollama
> # add :
> # Environment="OLLAMA_HOST=0.0.0.0"
> sudo systemctl restart ollama
> ```
>
> For **LM Studio**, open the app and enable *Developer → Settings → Serve on
> local network* (binds the server to `0.0.0.0:1234`). Make sure the host
> firewall lets the Docker bridge reach port `1234`.
>
> Apply the same principle to any other local API (RAG backend, etc.) that the
> container needs to reach.

## Running locally (without Docker)

```sh
bun install
bun dev
```

The app starts at <http://localhost:3000>. Make sure Ollama and/or LM Studio are running (plus the RAG backend if you want RAG models) before opening the interface. Detected models appear automatically in the picker — no manual configuration required.

## Environment variables

Variables come in two flavours, and the difference matters under Docker.

**Server-side — read at runtime.** Resolved from *inside* the container, which is
why they default to the Docker gateway. Changing one only needs a restart.

| Variable | Required | Description |
|---|---|---|
| `RAG_API_URL` | No | RAG backend URL. Defaults to `localhost:8001` (or `host.docker.internal:8001` in Docker) |
| `OLLAMA_BASE_URL` | No | Ollama API URL. Defaults to `localhost:11434` (or `host.docker.internal:11434` in Docker) |
| `LMSTUDIO_BASE_URL` | No | LM Studio API URL (OpenAI-compatible `/v1`). Defaults to `0.0.0.0:1234` (or `host.docker.internal:1234` in Docker) |
| `TAVILY_API_KEY` | No | Enables the web search toggle. Get a free key at [tavily.com](https://tavily.com) |
| `HF_API_KEY` | No | Hugging Face Inference API key for HF-hosted models |

**Browser-side — inlined at build time.** Next.js bakes every `NEXT_PUBLIC_*`
value into the JS bundle during `next build`, so changing one requires
`docker compose build`, not just a restart. These are fetched by the user's
browser, so they must be reachable *from the browser* — use `localhost`, never
`host.docker.internal`.

| Variable | Required | Description |
|---|---|---|
| `NEXT_PUBLIC_RAG_API_URL` / `NEXT_PUBLIC_API_URL` | No | RAG backend URL as seen from the browser. Defaults to `localhost:8001` |
| `NEXT_PUBLIC_VOICE_API_URL` | No | Voice API endpoint for TTS/STT support. Defaults to `localhost:8002` |
| `NEXT_PUBLIC_HF_API_KEY` | No | Hugging Face key exposed to the browser — anything set here is publicly readable in the bundle |

## MCP Tools

Ragcoon supports [Model Context Protocol](https://modelcontextprotocol.io) servers. Any MCP-compatible tool server (filesystem, browser, databases, …) can be connected via **Settings → MCP**.

Each server is defined by a command and optional arguments, e.g.:

| Name | Command | Args |
|---|---|---|
| filesystem | `npx` | `-y @modelcontextprotocol/server-filesystem /tmp` |
| brave-search | `npx` | `-y @modelcontextprotocol/server-brave-search` |

Servers can be enabled/disabled per-toggle without removing them. The tool cache refreshes automatically after any configuration change.

## Native local tools

Ragcoon also ships three built-in tools, independent of MCP, enabled with **Settings → General → Local tools (Read / Edit / Shell)**:

| Tool | What it does | Approval |
|---|---|---|
| `read_file` | Read a text file (or list a directory) in the project folder | None |
| `edit_file` | Replace an exact string in a file, or create a file | Required |
| `shell` | Run a shell command in the project folder | Required |

Paths are confined to the app's working directory; set `RAGCOON_TOOLS_ROOT` to use another folder. File edits and shell commands pause the stream and show an Allow/Deny card — the command only runs after you approve it. Because the shell tool is equivalent to handing the model a terminal in the project, keep the toggle off for models you do not trust.

