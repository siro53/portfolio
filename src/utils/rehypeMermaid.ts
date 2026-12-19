import type { Element, Root } from "hast";
import { createMermaid } from "mermaid";
import { visit } from "unist-util-visit";
import type { VFile } from "vfile";

async function renderDiagram(
  source: string,
  theme: "default" | "dark"
): Promise<Element> {
  const renderer = createMermaid();
  renderer.initialize({ theme, deterministic: true });
  const { svg, width, height } = await renderer.render("diagram", source);

  // Keep each SVG in its own document so IDs and styles cannot clash.
  return {
    type: "element",
    tagName: "img",
    properties: {
      src: `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`,
      alt: source.match(/^\s*accTitle:\s*(.+)$/m)?.[1] ?? "Mermaid",
      width,
      height,
      className: [`mermaid-${theme}`],
    },
    children: [],
  };
}

export const rehypeMermaid = () => async (tree: Root, file: VFile) => {
  const diagrams: { block: Element; source: string }[] = [];
  visit(tree, "element", block => {
    if (block.tagName !== "pre") return;
    const code = block.children[0];
    if (code?.type !== "element" || code.tagName !== "code") return;
    const classes = code.properties.className;
    if (!Array.isArray(classes) || !classes.includes("language-mermaid"))
      return;
    const text = code.children[0];
    diagrams.push({ block, source: text?.type === "text" ? text.value : "" });
  });

  for (const { block, source } of diagrams) {
    try {
      const images = await Promise.all([
        renderDiagram(source, "default"),
        renderDiagram(source, "dark"),
      ]);
      block.tagName = "div";
      block.properties = { className: ["mermaid-diagram"], tabIndex: 0 };
      block.children = images;
    } catch (error) {
      const message = `Mermaid: ${error instanceof Error ? error.message : String(error)}`;
      if (
        process.env.NODE_ENV === "production" &&
        !file.data.astro?.frontmatter?.draft
      ) {
        file.fail(message, block);
      }
      block.children = [{ type: "text", value: message }];
    }
  }
};
