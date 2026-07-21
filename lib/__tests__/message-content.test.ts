import { extractMessageText } from "../message-content"

describe("extractMessageText", () => {
  it("returns a plain string unchanged", () => {
    expect(extractMessageText("hello")).toBe("hello")
  })

  it("concatenates the text of every part", () => {
    expect(
      extractMessageText([
        { type: "text", text: "Hello " },
        { type: "text", text: "world" },
      ])
    ).toBe("Hello world")
  })

  it("accepts bare strings mixed in with parts", () => {
    expect(extractMessageText(["Hello ", { type: "text", text: "world" }])).toBe(
      "Hello world"
    )
  })

  it("skips parts that carry no text, such as images or tool calls", () => {
    expect(
      extractMessageText([
        { type: "text", text: "look: " },
        { type: "image" },
        { type: "tool-call" },
      ])
    ).toBe("look: ")
  })

  it("returns an empty string for an empty part list", () => {
    expect(extractMessageText([])).toBe("")
  })
})
