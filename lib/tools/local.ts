import { spawn } from "node:child_process"
import fs from "node:fs/promises"
import path from "node:path"
import { tool } from "ai"
import { z } from "zod"

/**
 * Native local tools: read a file, edit a file, run a shell command.
 *
 * Everything is confined to the app's working directory (override with
 * `RAGCOON_TOOLS_ROOT`). File edits and shell commands are *not* executed
 * automatically: the chat route marks them as `user-approval`, so the model
 * has to ask and the UI shows an Allow/Deny card.
 *
 * The shell tool is, by design, equivalent to giving the model a terminal in
 * the project. The path check below cannot constrain what the command itself
 * does; the approval step is the actual security boundary.
 */

const WORKSPACE_ROOT = path.resolve(
  /*turbopackIgnore: true*/ process.env.RAGCOON_TOOLS_ROOT ?? process.cwd()
)

const MAX_READ_BYTES = 200_000
const MAX_OUTPUT_CHARS = 50_000
const DEFAULT_READ_LINES = 2_000
const DEFAULT_SHELL_TIMEOUT_MS = 120_000
const MAX_SHELL_TIMEOUT_MS = 600_000

/** Stable within a process; used to sign tool-approval replays when set. */
export const TOOL_APPROVAL_SECRET =
  process.env.RAGCOON_TOOL_APPROVAL_SECRET ?? undefined

function workspaceRoot(): string {
  return WORKSPACE_ROOT
}

function isInside(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate)
  return (
    relative === "" ||
    (!relative.startsWith("..") && !path.isAbsolute(relative))
  )
}

/**
 * Resolve `input` inside the workspace and follow symlinks so a link cannot
 * point outside of it. Non-existent paths are allowed for writes: their
 * parent directory is the one that must resolve inside the workspace.
 */
async function resolveWorkspacePath(input: string): Promise<string> {
  if (!input || !input.trim()) {
    throw new Error("A path is required.")
  }

  const root = workspaceRoot()
  const candidate = path.isAbsolute(input)
    ? path.normalize(input)
    : path.resolve(root, input)

  if (!isInside(root, candidate)) {
    throw new Error(
      `Path is outside the workspace (${root}). Use a path inside the project.`
    )
  }

  let realRoot: string
  try {
    realRoot = await fs.realpath(/*turbopackIgnore: true*/ root)
  } catch {
    realRoot = root
  }

  try {
    const realCandidate = await fs.realpath(
      /*turbopackIgnore: true*/ candidate
    )
    if (!isInside(realRoot, realCandidate)) {
      throw new Error("Path resolves outside the workspace through a symlink.")
    }
    return realCandidate
  } catch (error) {
    // ENOENT is expected for new files: validate the parent instead.
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error

    // A broken symlink would make `writeFile` create its target, possibly
    // outside the workspace. Refuse instead of resolving the parent only.
    const linkStat = await fs
      .lstat(/*turbopackIgnore: true*/ candidate)
      .catch(() => null)
    if (linkStat?.isSymbolicLink()) {
      throw new Error(`Path is a symbolic link whose target does not exist: ${input}`)
    }

    const parent = path.dirname(candidate)
    let realParent: string
    try {
      realParent = await fs.realpath(/*turbopackIgnore: true*/ parent)
    } catch {
      throw new Error(`Parent directory does not exist: ${path.relative(root, parent)}`)
    }
    if (!isInside(realRoot, realParent)) {
      throw new Error("Path resolves outside the workspace through a symlink.")
    }
    return path.join(realParent, path.basename(candidate))
  }
}

function displayPath(absolutePath: string): string {
  const relative = path.relative(workspaceRoot(), absolutePath)
  return relative === "" ? "." : relative
}

function truncate(text: string, max = MAX_OUTPUT_CHARS): {
  text: string
  truncated: boolean
} {
  if (text.length <= max) return { text, truncated: false }
  return {
    text: `${text.slice(0, max)}\n\n[Output truncated after ${max} characters]`,
    truncated: true,
  }
}

function looksBinary(buffer: Buffer): boolean {
  const sample = buffer.subarray(0, 8_000)
  return sample.includes(0)
}

export const readFileTool = tool({
  description:
    "Read a text file from the project workspace. Returns the file content with 1-based line numbers. " +
    "Use `offset` and `limit` to page through large files. If `path` is a directory, lists its entries instead.",
  inputSchema: z.object({
    path: z
      .string()
      .describe("File or directory path, relative to the project root"),
    offset: z
      .number()
      .int()
      .min(1)
      .optional()
      .describe("First line to return (1-based, default 1)"),
    limit: z
      .number()
      .int()
      .min(1)
      .max(10_000)
      .optional()
      .describe("Maximum number of lines to return (default 2000)"),
  }),
  execute: async ({ path: requestedPath, offset = 1, limit = DEFAULT_READ_LINES }) => {
    const absolutePath = await resolveWorkspacePath(requestedPath)
    const stat = await fs
      .stat(/*turbopackIgnore: true*/ absolutePath)
      .catch(() => null)

    if (!stat) {
      return { ok: false, error: `File not found: ${requestedPath}` }
    }

    if (stat.isDirectory()) {
      const entries = await fs.readdir(
        /*turbopackIgnore: true*/ absolutePath,
        { withFileTypes: true }
      )
      return {
        ok: true,
        type: "directory" as const,
        path: displayPath(absolutePath),
        entries: entries
          .map((entry) => ({
            name: entry.name,
            type: entry.isDirectory() ? "directory" : "file",
          }))
          .sort((a, b) =>
            a.type === b.type
              ? a.name.localeCompare(b.name)
              : a.type === "directory"
                ? -1
                : 1
          ),
      }
    }

    if (stat.size > MAX_READ_BYTES) {
      return {
        ok: false,
        error: `File is too large to read (${stat.size} bytes, limit ${MAX_READ_BYTES}). Use a shell command such as "head" if you need an excerpt.`,
      }
    }

    const buffer = await fs.readFile(
      /*turbopackIgnore: true*/ absolutePath
    )
    if (looksBinary(buffer)) {
      return {
        ok: false,
        error: "This looks like a binary file and cannot be read as text.",
      }
    }

    const content = buffer.toString("utf8")
    const lines = content.split("\n")
    const start = Math.min(offset, lines.length)
    const end = Math.min(start + limit - 1, lines.length)
    const slice = lines.slice(start - 1, end)

    const { text, truncated } = truncate(
      slice.map((line, index) => `${start + index}: ${line}`).join("\n")
    )

    return {
      ok: true,
      type: "file" as const,
      path: displayPath(absolutePath),
      totalLines: lines.length,
      lines: `${start}-${end}`,
      content: text,
      truncated,
    }
  },
})

export const editFileTool = tool({
  description:
    "Edit a text file in the project workspace by replacing an exact string. " +
    "The `old_string` must match the file byte-for-byte (including indentation); read the file first. " +
    "If it appears more than once, include more surrounding context or set `replace_all`. " +
    "To create a new file, pass an empty `old_string` and the full content as `new_string`.",
  inputSchema: z.object({
    path: z
      .string()
      .describe("File path, relative to the project root"),
    old_string: z
      .string()
      .describe("Exact text to replace. Empty when creating a new file."),
    new_string: z
      .string()
      .describe("Replacement text. Empty to delete the matched text."),
    replace_all: z
      .boolean()
      .optional()
      .describe("Replace every occurrence (default false)"),
  }),
  execute: async ({ path: requestedPath, old_string, new_string, replace_all = false }) => {
    if (old_string === new_string) {
      return { ok: false, error: "old_string and new_string are identical." }
    }

    const absolutePath = await resolveWorkspacePath(requestedPath)
    const exists = await fs
      .stat(/*turbopackIgnore: true*/ absolutePath)
      .then((stat) => stat.isFile())
      .catch(() => false)

    if (!exists) {
      if (old_string !== "") {
        return {
          ok: false,
          error: `File not found: ${requestedPath}. To create it, use an empty old_string.`,
        }
      }

      await fs.mkdir(path.dirname(absolutePath), { recursive: true })
      await fs.writeFile(
        /*turbopackIgnore: true*/ absolutePath,
        new_string,
        "utf8"
      )
      return {
        ok: true,
        path: displayPath(absolutePath),
        created: true,
        replacements: 1,
      }
    }

    const original = await fs.readFile(
      /*turbopackIgnore: true*/ absolutePath,
      "utf8"
    )

    if (old_string === "") {
      return {
        ok: false,
        error:
          "old_string is empty but the file already exists. Read it and provide the text to replace.",
      }
    }

    const occurrences = original.split(old_string).length - 1
    if (occurrences === 0) {
      return {
        ok: false,
        error: `old_string was not found in ${requestedPath}. Read the file and copy the exact text.`,
      }
    }
    if (occurrences > 1 && !replace_all) {
      return {
        ok: false,
        error: `old_string appears ${occurrences} times in ${requestedPath}. Add surrounding context to make it unique, or set replace_all to true.`,
      }
    }

    const updated = replace_all
      ? original.split(old_string).join(new_string)
      : original.replace(old_string, new_string)

    await fs.writeFile(
      /*turbopackIgnore: true*/ absolutePath,
      updated,
      "utf8"
    )

    return {
      ok: true,
      path: displayPath(absolutePath),
      created: false,
      replacements: replace_all ? occurrences : 1,
      bytes: Buffer.byteLength(updated, "utf8"),
    }
  },
})

export const shellTool = tool({
  description:
    "Run a shell command in the project workspace and return its stdout, stderr and exit code. " +
    "Commands are executed with the system shell and require user approval. Prefer non-interactive commands; " +
    "a GUI/TUI program or a command waiting for input will block until the timeout.",
  inputSchema: z.object({
    command: z.string().describe("Shell command to execute"),
    cwd: z
      .string()
      .optional()
      .describe("Working directory, relative to the project root (default: project root)"),
    timeout_ms: z
      .number()
      .int()
      .min(1_000)
      .max(MAX_SHELL_TIMEOUT_MS)
      .optional()
      .describe("Timeout in milliseconds (default 120000, max 600000)"),
  }),
  execute: async ({ command, cwd, timeout_ms }) => {
    if (!command.trim()) {
      return { ok: false, error: "command is required." }
    }

    const workingDirectory = cwd
      ? await resolveWorkspacePath(cwd)
      : workspaceRoot()

    const stat = await fs
      .stat(/*turbopackIgnore: true*/ workingDirectory)
      .catch(() => null)
    if (!stat?.isDirectory()) {
      return { ok: false, error: `Not a directory: ${cwd ?? "."}` }
    }

    const timeout = Math.min(
      timeout_ms ?? DEFAULT_SHELL_TIMEOUT_MS,
      MAX_SHELL_TIMEOUT_MS
    )

    return await new Promise<{
      ok: boolean
      command: string
      cwd: string
      exitCode: number | null
      signal: NodeJS.Signals | null
      stdout: string
      stderr: string
      timedOut: boolean
      truncated: boolean
      durationMs: number
      error?: string
    }>((resolve) => {
      const startedAt = Date.now()
      const detached = process.platform !== "win32"

      const child = spawn(command, {
        cwd: workingDirectory,
        env: {
          ...process.env,
          NO_COLOR: "1",
          PAGER: "cat",
          GIT_PAGER: "cat",
          GIT_TERMINAL_PROMPT: "0",
        },
        shell: true,
        detached,
        stdio: ["ignore", "pipe", "pipe"],
      })

      let stdout = ""
      let stderr = ""
      let stdoutTruncated = false
      let stderrTruncated = false
      let timedOut = false
      let settled = false

      const append = (
        chunk: Buffer,
        target: "stdout" | "stderr"
      ) => {
        const text = chunk.toString("utf8")
        if (target === "stdout") {
          if (stdout.length >= MAX_OUTPUT_CHARS) {
            stdoutTruncated = true
            return
          }
          stdout += text
          if (stdout.length > MAX_OUTPUT_CHARS) {
            stdout = stdout.slice(0, MAX_OUTPUT_CHARS)
            stdoutTruncated = true
          }
        } else {
          if (stderr.length >= MAX_OUTPUT_CHARS) {
            stderrTruncated = true
            return
          }
          stderr += text
          if (stderr.length > MAX_OUTPUT_CHARS) {
            stderr = stderr.slice(0, MAX_OUTPUT_CHARS)
            stderrTruncated = true
          }
        }
      }

      child.stdout?.on("data", (chunk: Buffer) => append(chunk, "stdout"))
      child.stderr?.on("data", (chunk: Buffer) => append(chunk, "stderr"))

      const killTree = () => {
        if (!child.pid) return
        try {
          if (detached) process.kill(-child.pid, "SIGKILL")
          else child.kill("SIGKILL")
        } catch {
          // Process already gone.
        }
      }

      const timer = setTimeout(() => {
        timedOut = true
        killTree()
      }, timeout)

      const finish = (exitCode: number | null, signal: NodeJS.Signals | null) => {
        if (settled) return
        settled = true
        clearTimeout(timer)

        resolve({
          ok: exitCode === 0 && !timedOut,
          command,
          cwd: displayPath(workingDirectory),
          exitCode,
          signal,
          stdout: stdoutTruncated
            ? `${stdout.trimEnd()}\n[stdout truncated]`
            : stdout.trimEnd(),
          stderr: stderrTruncated
            ? `${stderr.trimEnd()}\n[stderr truncated]`
            : stderr.trimEnd(),
          timedOut,
          truncated: stdoutTruncated || stderrTruncated,
          durationMs: Date.now() - startedAt,
          ...(timedOut
            ? { error: `Command timed out after ${timeout} ms.` }
            : {}),
        })
      }

      child.on("error", (error) => {
        clearTimeout(timer)
        if (settled) return
        settled = true
        resolve({
          ok: false,
          command,
          cwd: displayPath(workingDirectory),
          exitCode: null,
          signal: null,
          stdout: stdout.trimEnd(),
          stderr: stderr.trimEnd(),
          timedOut: false,
          truncated: stdoutTruncated || stderrTruncated,
          durationMs: Date.now() - startedAt,
          error: error.message,
        })
      })

      child.on("close", (code, signal) => finish(code, signal))
    })
  },
})

export const localTools = {
  read_file: readFileTool,
  edit_file: editFileTool,
  shell: shellTool,
}
