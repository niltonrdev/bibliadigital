import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const css = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "index.css"),
  "utf8",
);

function declarationsFor(selector: string): string[] {
  const blocks: string[] = [];
  const re = /([^{}]+)\{([^}]+)\}/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(css))) {
    const selectors = match[1].split(",").map((part) => part.trim());
    if (selectors.includes(selector)) blocks.push(match[2]);
  }
  if (blocks.length === 0) {
    throw new Error(`Seletor não encontrado: ${selector}`);
  }
  return blocks;
}

function ruleBody(selector: string): string {
  return declarationsFor(selector).join("\n");
}

describe("layout não trava a rolagem da página", () => {
  it("não usa overflow hidden nem height de viewport em html, body, #root, .app e .chapter-screen", () => {
    for (const selector of ["html", "body", "#root", ".app", ".chapter-screen"]) {
      const body = ruleBody(selector);
      expect(body).not.toMatch(/overflow(?:-y)?:\s*hidden/);
      expect(body).not.toMatch(/(?:^|[\s;{])height:\s*100(?:dvh|vh|%)/);
    }
  });

  it("mantém padding inferior do capítulo para a barra de áudio e a nav", () => {
    expect(ruleBody(".app")).toMatch(/padding:\s*16px 16px 96px/);
    expect(ruleBody(".chapter-screen")).toMatch(
      /padding-bottom:\s*calc\(var\(--speech-h\) \+ 12px\)/,
    );
    expect(ruleBody(".chapter-screen.speech-bar-collapsed")).toMatch(
      /padding-bottom:\s*calc\(var\(--speech-collapsed-h\) \+ 12px\)/,
    );
    expect(ruleBody(".chapter-screen.speech-bar-expanded")).toMatch(
      /padding-bottom:\s*calc\(var\(--speech-expanded-h\) \+ 12px\)/,
    );
  });
});
