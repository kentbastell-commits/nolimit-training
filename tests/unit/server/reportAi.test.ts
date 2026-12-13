import { describe, expect, it } from "vitest";
import { blockMessages, cleanBlocks, maskNames, parseJsonLoose, partMessages, translateMessages } from "../../../server/reportAi.ts";

describe("athlete name masking", () => {
  const names = () => maskNames([{ en: "Li Meini", zh: "李美妮" }]);
  it("removes every form of the name before the text leaves the server", () => {
    const masked = names().mask("Meini (李美妮) had a mild back injury. LI MEINI trained well; 美妮态度优秀. Li Meini's focus was high. meini slept badly.");
    expect(masked).not.toMatch(/Meini|美妮|李美妮/i);
    expect(masked).not.toMatch(/\bLi\b/i);
    expect(masked).toContain("had a mild back injury");
    // Every form is recognisably the same person: one number.
    expect(masked.match(/ATHLETE_\d+/g)!.every((token) => token === "ATHLETE_1")).toBe(true);
  });
  it("puts each form back exactly as typed in its own language", () => {
    const one = names();
    const text = "Meini trained well. 李美妮本周表现良好，美妮态度优秀。 Li Meini's back improved. MEINI!";
    const masked = one.mask(text);
    expect(one.unmask(masked.split("。")[0].split(". ")[0] + ".", "en")).toBe("Meini trained well.");
    expect(one.unmask(one.mask("李美妮本周表现良好，美妮态度优秀。"), "zh")).toBe("李美妮本周表现良好，美妮态度优秀。");
    expect(one.unmask(one.mask("Li Meini's back improved. MEINI and Meini."), "en")).toBe("Li Meini's back improved. MEINI and Meini.");
  });
  it("uses the name of the language the model wrote in, never the other one", () => {
    const one = names();
    const masked = one.mask("Meini arrived with a back strain. 美妮睡眠不佳。");
    const [short, given] = masked.match(/ATHLETE_1[A-Z]/g)!;
    // The model carried the English short form into Chinese and the reverse.
    expect(one.unmask(`${short}因腰部拉伤归队。`, "zh")).toBe("李美妮因腰部拉伤归队。");
    expect(one.unmask(`${given} slept badly.`, "en")).toBe("Li Meini slept badly.");
    // A plain token, or a letter the model made up, is the full name.
    expect(one.unmask("ATHLETE_1 trained. ATHLETE_1Z too.", "en")).toBe("Li Meini trained. Li Meini too.");
    expect(one.unmask("ATHLETE_1训练良好。", "zh")).toBe("李美妮训练良好。");
  });
  it("falls back to the only name on file when the other language has none", () => {
    const one = maskNames([{ en: "Wang Lan", zh: "" }]);
    expect(one.unmask(one.mask("Wang Lan trained."), "zh")).toBe("Wang Lan trained.");
    const two = maskNames([{ en: "", zh: "王岚" }]);
    expect(two.unmask(two.mask("王岚训练良好"), "en")).toBe("王岚训练良好");
  });
  it("does not touch ordinary words that merely look like a name part", () => {
    expect(names().mask("Light loading, linear progression, reliability.")).toBe("Light loading, linear progression, reliability.");
    const long = maskNames([{ en: "Long Fei", zh: "龙飞" }]);
    expect(long.mask("Three long holds, then a long rest.")).toBe("Three long holds, then a long rest.");
    expect(long.mask("Long Fei did three long holds.")).toBe("ATHLETE_1 did three long holds.");
  });
  it("copes with missing names, leaves unknown tokens alone, and keeps ATHLETE_1 apart from ATHLETE_10", () => {
    const none = maskNames([{ en: "", zh: "" }]);
    expect(none.mask("Nothing to hide")).toBe("Nothing to hide");
    expect(none.unmask("ATHLETE_3 is not ours")).toBe("ATHLETE_3 is not ours");
    const many = maskNames(Array.from({ length: 12 }, (_, i) => ({ en: `Name${i}x Other${i}y`, zh: "" })));
    const text = "Name0x Other0y met Other9y and Name11x Other11y.";
    expect(many.mask(text)).toMatch(/^ATHLETE_1 met ATHLETE_10A and ATHLETE_12\.$/);
    expect(many.unmask(many.mask(text))).toBe(text);
  });
});

describe("reading the model's answer", () => {
  it("accepts plain JSON, fenced JSON and JSON wrapped in prose", () => {
    expect(parseJsonLoose('{"blocks":[]}')).toEqual({ blocks: [] });
    expect(parseJsonLoose('```json\n{"en":"a","zh":"b"}\n```')).toEqual({ en: "a", zh: "b" });
    expect(parseJsonLoose('Here you go: {"text":"好"} hope it helps')).toEqual({ text: "好" });
    expect(parseJsonLoose("no json at all")).toBeNull();
  });
  it("keeps only well-formed blocks of the allowed types", () => {
    expect(cleanBlocks({ blocks: [
      { type: "paragraph", en: " A ", zh: "甲" }, { type: "script", en: "x", zh: "y" }, { type: "list", en: "", zh: "" },
      null, { type: "day", en: "Wednesday, December 9", zh: "12月9日（周三）" }, { type: "section", en: "S", zh: "S" },
    ] })).toEqual([{ type: "paragraph", en: "A", zh: "甲" }, { type: "day", en: "Wednesday, December 9", zh: "12月9日（周三）" }]);
    // One exercise per block is folded back into one list per session.
    expect(cleanBlocks({ blocks: [
      { type: "list", en: "Bench pull", zh: "俯卧划船" }, { type: "list", en: "Split squat", zh: "分腿蹲" },
      { type: "paragraph", en: "Afternoon", zh: "下午" }, { type: "list", en: "Wrist flexion", zh: "腕屈曲" },
    ] })).toEqual([
      { type: "list", en: "Bench pull\nSplit squat", zh: "俯卧划船\n分腿蹲" }, { type: "paragraph", en: "Afternoon", zh: "下午" }, { type: "list", en: "Wrist flexion", zh: "腕屈曲" },
    ]);
    expect(cleanBlocks(null)).toEqual([]);
    expect(cleanBlocks({ blocks: "nope" })).toEqual([]);
  });
});

describe("prompts", () => {
  it("tells the model to use only the coach's facts and to answer with JSON", () => {
    const [system, user] = partMessages("objectives", { notes: "Goal: pain management.", data: "2026-12-09: General prep", datesEn: "December 9–13, 2026", glossary: [{ en: "Bench Pull", zh: "俯卧划船" }] });
    expect(system.content).toContain("Use ONLY facts");
    expect(system.content).toContain("ATHLETE_1");
    expect(user.content).toContain("目标一");
    expect(user.content).toContain("Goal: pain management.");
    expect(user.content).toContain("TRAINING DATA FROM THE APP");
    expect(user.content).toContain("Bench Pull = 俯卧划船");
    expect(user.content).toContain('{"blocks":[');
  });
  it("omits empty context instead of sending blank headings", () => {
    const user = partMessages("plan", { notes: "Keep building." })[1].content;
    expect(user).not.toContain("TRAINING DATA");
    expect(user).not.toContain("GLOSSARY");
    expect(user).not.toContain("LAST WEEK");
  });
  it("keeps lists and tables aligned when revising or translating", () => {
    expect(blockMessages({ type: "list", en: "A\nB", zh: "" }, { instruction: "add C" })[1].content).toContain("same number of lines");
    expect(blockMessages({ type: "table", en: "a | b", zh: "" }, { instruction: "x" })[1].content).toContain("cells separated by ' | '");
    expect(translateMessages("Date | Load", "zh", "table")[1].content).toContain("every number unchanged");
    expect(translateMessages("Hello", "en", "paragraph")[1].content).toContain("professional English");
  });
});
