import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import {
  extractAttachmentText,
  extractDocxMarkdown,
  parseMarkdownBlocks,
  toWinAnsi,
} from "./documentText";
import {
  makeDocxWithParts,
  makePng,
} from "../../_components/review-packet/__fixtures__/legacyOfficeFixtures";

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

describe("extractAttachmentText (DOCX pictures and markup)", () => {
  it("keeps pasted pictures as image blocks in reading order", async () => {
    const picture = await makePng(40, 60);
    const bytes = await makeDocxWithParts([
      { text: "Official transcript follows." },
      { picture },
      { text: "Signed by the registrar." },
    ]);
    const extracted = await extractAttachmentText(bytes, DOCX_MIME, "transcript.docx");
    expect(extracted.ok).toBe(true);
    if (!extracted.ok) return;
    expect(extracted.blocks.map((block) => block.kind)).toEqual(["paragraph", "image", "paragraph"]);
    const image = extracted.blocks[1];
    expect(image.kind === "image" && image.image.contentType).toBe("image/png");
    expect(image.kind === "image" && image.image.bytes.byteLength).toBe(picture.byteLength);
    expect(extracted.markdown).not.toMatch(/docx-image|!\[/);
  });

  it("accepts a document that is only a picture (no text)", async () => {
    const bytes = await makeDocxWithParts([{ picture: await makePng(40, 60) }]);
    const extracted = await extractAttachmentText(bytes, DOCX_MIME, "jack-transcript-2025.docx");
    expect(extracted.ok).toBe(true);
    if (extracted.ok) expect(extracted.blocks.map((block) => block.kind)).toEqual(["image"]);
  });

  it("reads pictures without Node's Buffer (browsers have none)", async () => {
    const bytes = await makeDocxWithParts([{ picture: await makePng(40, 60) }]);
    // mammoth's legacy `read()` ends in `Buffer.from(...)`, which throws in a browser.
    const realFrom = Buffer.from.bind(Buffer) as (...args: unknown[]) => Buffer;
    const fromSpy = vi.spyOn(Buffer, "from").mockImplementation(((...args: unknown[]) => {
      if (new Error().stack?.includes("/mammoth/")) {
        throw new ReferenceError("Buffer is not defined");
      }
      return realFrom(...args);
    }) as typeof Buffer.from);
    try {
      const extracted = await extractAttachmentText(bytes, DOCX_MIME, "jack-transcript-2025.docx");
      expect(extracted.ok).toBe(true);
      if (extracted.ok) {
        expect(extracted.blocks.map((block) => block.kind)).toEqual(["image"]);
        const image = extracted.blocks[0];
        expect(image.kind === "image" && image.image.bytes.byteLength).toBeGreaterThan(0);
      }
    } finally {
      fromSpy.mockRestore();
    }
  });

  it("drops Google Docs bookmark anchors and prints mail links as plain text", async () => {
    const bytes = await makeDocxWithParts([
      { bookmark: "_heading=h.gjdgxs", text: "Christian Service Goals and Plans" },
      { mailto: "Chris.adair@oc.edu" },
    ]);
    const extracted = await extractAttachmentText(bytes, DOCX_MIME, "essay.docx");
    expect(extracted.ok).toBe(true);
    if (!extracted.ok) return;
    const text = extracted.blocks
      .flatMap((block) => (block.kind === "paragraph" || block.kind === "heading" ? block.runs : []))
      .map((run) => run.text)
      .join("\n");
    expect(text).toContain("Christian Service Goals and Plans");
    expect(text).toContain("Chris.adair@oc.edu");
    expect(text).not.toMatch(/<a id|_heading=|mailto:|\]\(/);
  });
});

const here = dirname(fileURLToPath(import.meta.url));
const tmpDir = resolve(here, "../../../../../../tmp");

describe("toWinAnsi", () => {
  it("normalizes smart punctuation for WinAnsi fonts", () => {
    expect(toWinAnsi("“Hello” — world…")).toBe('"Hello" - world...');
  });
});

describe("parseMarkdownBlocks", () => {
  it("keeps headings, lists, and inline emphasis", () => {
    const blocks = parseMarkdownBlocks(
      "# Title\n\nA **bold** and *italic* line.\n\n- first\n- second\n"
    );
    expect(blocks[0]).toMatchObject({ kind: "heading", level: 1 });
    expect(blocks[1]).toMatchObject({ kind: "paragraph" });
    expect(blocks[1].kind === "paragraph" && blocks[1].runs.some((run) => run.bold)).toBe(
      true
    );
    expect(blocks[2]).toMatchObject({ kind: "list", ordered: false });
  });
});

describe("extractDocxMarkdown", () => {
  it("extracts the Achille photo-permission form without the logo", async () => {
    const bytes = new Uint8Array(
      await readFile(resolve(tmpDir, "achille-biography.docx"))
    );
    const markdown = await extractDocxMarkdown(bytes);
    expect(markdown).toMatch(/permission to reproduce the photos/i);
    expect(markdown).toMatch(/Stephanie Johnson/);
    expect(markdown).not.toMatch(/data:image/);
    expect(markdown).not.toMatch(/!\[/);

    const extracted = await extractAttachmentText(
      bytes,
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Photo permission form (TEMPLATE).docx"
    );
    expect(extracted.ok).toBe(true);
    if (extracted.ok) {
      expect(extracted.blocks.length).toBeGreaterThan(0);
      const text = extracted.blocks
        .flatMap((block) =>
          block.kind === "list"
            ? block.items.flat()
            : block.kind === "image"
              ? []
              : block.runs
        )
        .map((run) => run.text)
        .join(" ");
      expect(text).toMatch(/MTM Recognition/);
    }
  });
});
