import fs from "node:fs/promises"
import path from "node:path"

// The tools are declared with the AI SDK's `tool()` helper; keeping the raw
// config is enough to exercise their `execute` functions under Jest.
jest.mock("ai", () => ({
  tool: (config: unknown) => config,
}))

import { editFileTool, readFileTool, shellTool } from "../tools/local"

type Executable<I, O> = { execute: (input: I, options: never) => Promise<O> }

const readFile = readFileTool as unknown as Executable<
  { path: string; offset?: number; limit?: number },
  Record<string, unknown>
>
const editFile = editFileTool as unknown as Executable<
  {
    path: string
    old_string: string
    new_string: string
    replace_all?: boolean
  },
  Record<string, unknown>
>
const shell = shellTool as unknown as Executable<
  { command: string; cwd?: string; timeout_ms?: number },
  {
    ok: boolean
    exitCode: number | null
    stdout: string
    stderr: string
    timedOut: boolean
  }
>

const TEST_DIR = path.join(process.cwd(), `.tmp-local-tools-${process.pid}`)

beforeAll(async () => {
  await fs.mkdir(TEST_DIR, { recursive: true })
})

afterAll(async () => {
  await fs.rm(TEST_DIR, { recursive: true, force: true })
})

describe("read_file", () => {
  it("reads a slice with 1-based line numbers", async () => {
    const file = path.join(TEST_DIR, "slice.txt")
    await fs.writeFile(file, "one\ntwo\nthree\nfour\n")

    const result = await readFile.execute(
      { path: path.relative(process.cwd(), file), offset: 2, limit: 2 },
      {} as never
    )

    expect(result).toMatchObject({
      ok: true,
      type: "file",
      lines: "2-3",
      content: "2: two\n3: three",
    })
  })

  it("lists directories", async () => {
    const dir = path.join(TEST_DIR, "listing")
    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(path.join(dir, "b.txt"), "")
    await fs.mkdir(path.join(dir, "a-dir"))

    const result = await readFile.execute(
      { path: path.relative(process.cwd(), dir) },
      {} as never
    )

    expect(result).toMatchObject({ ok: true, type: "directory" })
    expect((result as { entries: unknown[] }).entries).toEqual([
      { name: "a-dir", type: "directory" },
      { name: "b.txt", type: "file" },
    ])
  })

  it("refuses to escape the workspace", async () => {
    await expect(
      readFile.execute({ path: "../../etc/passwd" }, {} as never)
    ).rejects.toThrow(/outside the workspace/)
  })

  it("refuses to follow a symlink that points outside", async () => {
    const link = path.join(TEST_DIR, "escape-link")
    await fs.symlink("/etc/passwd", link).catch(() => null)

    const stat = await fs.lstat(link).catch(() => null)
    if (!stat?.isSymbolicLink()) return // symlinks not permitted on this platform

    await expect(
      readFile.execute(
        { path: path.relative(process.cwd(), link) },
        {} as never
      )
    ).rejects.toThrow(/outside the workspace/)
  })
})

describe("edit_file", () => {
  it("creates a file, then replaces an exact string", async () => {
    const relative = path.relative(
      process.cwd(),
      path.join(TEST_DIR, "edit.txt")
    )

    const created = await editFile.execute(
      { path: relative, old_string: "", new_string: "hello world\n" },
      {} as never
    )
    expect(created).toMatchObject({ ok: true, created: true })

    const replaced = await editFile.execute(
      { path: relative, old_string: "world", new_string: "there" },
      {} as never
    )
    expect(replaced).toMatchObject({ ok: true, created: false, replacements: 1 })
    expect(await fs.readFile(path.join(process.cwd(), relative), "utf8")).toBe(
      "hello there\n"
    )
  })

  it("refuses an ambiguous match unless replace_all is set", async () => {
    const relative = path.relative(
      process.cwd(),
      path.join(TEST_DIR, "ambiguous.txt")
    )
    await fs.writeFile(path.join(process.cwd(), relative), "x\nx\n")

    const ambiguous = await editFile.execute(
      { path: relative, old_string: "x", new_string: "y" },
      {} as never
    )
    expect(ambiguous).toMatchObject({ ok: false })
    expect(String(ambiguous.error)).toMatch(/appears 2 times/)

    const all = await editFile.execute(
      { path: relative, old_string: "x", new_string: "y", replace_all: true },
      {} as never
    )
    expect(all).toMatchObject({ ok: true, replacements: 2 })
    expect(await fs.readFile(path.join(process.cwd(), relative), "utf8")).toBe(
      "y\ny\n"
    )
  })
})

describe("shell", () => {
  it("runs a command and captures its output", async () => {
    const result = await shell.execute({ command: "echo hello" }, {} as never)
    expect(result).toMatchObject({ ok: true, exitCode: 0, stdout: "hello" })
  })

  it("reports non-zero exits", async () => {
    const result = await shell.execute(
      { command: "echo boom >&2; exit 3" },
      {} as never
    )
    expect(result).toMatchObject({ ok: false, exitCode: 3, stderr: "boom" })
  })

  it("kills a command that exceeds its timeout", async () => {
    const result = await shell.execute(
      { command: "sleep 5", timeout_ms: 1_000 },
      {} as never
    )
    expect(result.timedOut).toBe(true)
    expect(result.ok).toBe(false)
  }, 10_000)
})
