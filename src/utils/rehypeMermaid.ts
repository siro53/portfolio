import { DOMParser, XMLSerializer } from "@xmldom/xmldom";
import type { Element, Root } from "hast";
import { createMermaid } from "mermaid";
import { visit } from "unist-util-visit";
import type { VFile } from "vfile";

// Mermaid 13 emits subgraphs as <g class="cluster ..."> with a rectangular frame.
function drawCylinderFrames(svg: string): string {
  if (!svg.includes("cylinder")) return svg;

  const document = new DOMParser().parseFromString(svg, "image/svg+xml");
  const groups = document.getElementsByClassName("cluster cylinder");
  if (!groups.length) return svg;

  for (const group of Array.from(groups)) {
    const frame = group.getElementsByTagName("rect")[0];
    if (frame?.parentNode !== group) continue;

    const x = Number(frame.getAttribute("x"));
    const y = Number(frame.getAttribute("y"));
    const width = Number(frame.getAttribute("width"));
    const height = Number(frame.getAttribute("height"));
    // Fit the rim into Mermaid's top padding, leaving room for a title.
    const hasTitle = group.getElementsByClassName("cluster-label").length > 0;
    const radius = Math.min(hasTitle ? 4 : 9, width / 8, height / 6);
    const top = y + radius;
    const bottom = y + height - radius;
    const right = x + width;
    const arc = `A ${width / 2} ${radius} 0 0`;
    const path = document.createElementNS(frame.namespaceURI, "path");
    for (const attr of Array.from(frame.attributes)) {
      if (!["x", "y", "width", "height", "rx", "ry"].includes(attr.name)) {
        path.setAttribute(attr.name, attr.value);
      }
    }
    path.setAttribute(
      "d",
      [
        `M ${x} ${top} ${arc} 1 ${right} ${top}`,
        `V ${bottom} ${arc} 1 ${x} ${bottom} Z`,
        `M ${x} ${top} ${arc} 0 ${right} ${top}`,
      ].join(" ")
    );
    group.replaceChild(path, frame);
  }
  return new XMLSerializer().serializeToString(document);
}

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
      src: `data:image/svg+xml;base64,${Buffer.from(drawCylinderFrames(svg)).toString("base64")}`,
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
