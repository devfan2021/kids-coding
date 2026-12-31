import { describe, expect, it } from "vitest";
import { annotateCodingBlocks, htmlToBlocks } from "@/lib/view/adapters";

describe("htmlToBlocks", () => {
  it("拆分段落、保留 pre 代码块换行", () => {
    const blocks = htmlToBlocks(
      "<p>第一段</p><pre>  def f():\n      return 1\n</pre><p>第二段 &amp; 结束</p>",
      "/kids-coding/media/demo",
    );
    expect(blocks).toHaveLength(3);
    expect(blocks[0].inlines).toEqual([{ kind: "text", text: "第一段" }]);
    expect(blocks[1].inlines).toEqual([
      { kind: "code", text: "  def f():\n      return 1" },
    ]);
    expect(blocks[2].inlines).toEqual([{ kind: "text", text: "第二段 & 结束" }]);
  });

  it("图片地址拼上 mediaBase，http 地址保持原样", () => {
    const blocks = htmlToBlocks(
      '<p>看图<img src="a.png">和<img src="https://x.test/b.png"></p>',
      "/base/media/demo",
    );
    expect(blocks[0].inlines).toEqual([
      { kind: "text", text: "看图" },
      { kind: "image", src: "/base/media/demo/a.png" },
      { kind: "text", text: "和" },
      { kind: "image", src: "https://x.test/b.png" },
    ]);
  });

  it("空内容返回空数组", () => {
    expect(htmlToBlocks("", "/m")).toEqual([]);
  });
});

describe("annotateCodingBlocks", () => {
  it("标注标题、小节与样例", () => {
    const blocks = htmlToBlocks(
      "<p>编写程序求和</p><p>题目要求</p><p>输出两个数的和</p><p>输入样例</p><p>1 2</p>",
      "/m",
    );
    const roles = annotateCodingBlocks(blocks).map((b) => b.role);
    expect(roles).toEqual(["title", "section", undefined, "sampleLabel", "sample"]);
  });
});
