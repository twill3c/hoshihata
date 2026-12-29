// 配信先の設定(SPEC §9.5・§9.6、T-60〜T-61)。
//
// 公開アドレスは wrangler.jsonc(どこで配るか)と SITE.origin(sitemap・og:image・JSON-LD に
// 何と書くか)の二か所に人手で書かれている。片方だけ変えても、サイトは普通に表示される。

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { unstable_readConfig } from "wrangler";
import { SITE, STATIC_ROUTES } from "@/data/site";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const config = unstable_readConfig({ config: join(ROOT, "wrangler.jsonc") });

describe("T-60 配信先の設定", () => {
  it("独自ドメインと SITE.origin のホスト名が一致する", () => {
    const hosts = (config.routes ?? []).map((r) => (typeof r === "string" ? r : r.pattern));
    expect(hosts).toEqual([new URL(SITE.origin).host]);
  });

  it("静的書き出しの置き場だけを配り、プログラムを動かさない(N-04)", () => {
    expect(config.assets?.directory?.replace(/\\/g, "/")).toMatch(/(^|\/)out\/?$/);
    expect(config.main).toBeUndefined();
  });

  it("無い経路には、書き出した 404 ページを返す", () => {
    expect(config.assets?.not_found_handling).toBe("404-page");
  });
});

/** _headers を「経路 → 付けるヘッダの行」に読む。 */
function parseHeaders(text: string): Map<string, string[]> {
  const rules = new Map<string, string[]>();
  let current: string[] | undefined;
  for (const line of text.split(/\r?\n/)) {
    if (line.trim() === "" || line.startsWith("#")) continue;
    if (/^\s/.test(line)) current?.push(line.trim());
    else rules.set(line.trim(), (current = []));
  }
  return rules;
}

describe("T-61 OG 画像の Content-Type", () => {
  // 書き出される OG 画像には拡張子が無いので、指定しないと画像として配られない(loop_008)
  it("OG 画像を持つ全経路に image/png を指定し、余分な経路が無い", () => {
    const rules = parseHeaders(readFileSync(join(ROOT, "public", "_headers"), "utf-8"));
    expect([...rules.keys()].sort()).toEqual(
      STATIC_ROUTES.map((route) => `${route}opengraph-image`).sort(),
    );
    for (const [path, lines] of rules) {
      expect(`${path}: ${lines.includes("Content-Type: image/png")}`).toBe(`${path}: true`);
    }
  });

  it("ゲートの実証 — 指定の無い経路を見分ける", () => {
    const rules = parseHeaders("# 注記\n/a\n  Content-Type: image/png\n/b\n  X-Other: 1\n");
    expect(rules.get("/a")).toEqual(["Content-Type: image/png"]);
    expect(rules.get("/b")).not.toContain("Content-Type: image/png");
  });
});

describe("T-62 旧公開先(Vercel)の転送", () => {
  it("全経路を、経路を保ったまま SITE.origin へ恒久転送する", () => {
    const vercel = JSON.parse(readFileSync(join(ROOT, "vercel.json"), "utf-8"));
    expect(vercel.redirects).toEqual([
      { source: "/(.*)", destination: `${SITE.origin}/$1`, permanent: true },
    ]);
  });
});

describe("T-63 末尾スラッシュ付きの OG 画像", () => {
  // Vercel は転送の前に末尾スラッシュを付ける。Cloudflare には無い経路なので、戻さないと 404 になる
  it("OG 画像を持つ全経路を、スラッシュ無しへ戻す", () => {
    const rules = readFileSync(join(ROOT, "public", "_redirects"), "utf-8")
      .split(/\r?\n/)
      .filter((line) => line !== "" && !line.startsWith("#"));
    expect(rules.sort()).toEqual(
      STATIC_ROUTES.map((r) => `${r}opengraph-image/ ${r}opengraph-image 301`).sort(),
    );
  });
});
