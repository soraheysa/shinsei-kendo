import { describe, expect, it } from "vitest";
import { reduceLive, type LiveEvent } from "./live";
import { cleanDetail, detailQuestions, kamaeFromStyle, switchable, wazaTags } from "./tags";

const ev = (e: Partial<LiveEvent> & { kind: LiveEvent["kind"] }, i: number) => ({ id: `e${i}`, wall: i, ...e }) as LiveEvent;

describe("shiai tags", () => {
  it("classifies waza by Sò's timing table", () => {
    expect(wazaTags("Debana men")).toEqual({ category: "shikake", timing: "sen_sen_no_sen" });
    expect(wazaTags("Aiuchi decision")?.timing).toBe("sen_sen_no_sen");
    expect(wazaTags("Kote suriage men")).toEqual({ category: "oji", timing: "go_no_sen" });
    expect(wazaTags("Men kaeshi dō")?.category).toBe("oji");
    expect(wazaTags("Kote nuki men")?.timing).toBe("go_no_sen");
    expect(wazaTags("Harai men")).toEqual({ category: "shikake", timing: "sen_no_sen" });
    expect(wazaTags("Hiki men")?.timing).toBe("sen_no_sen");
    expect(wazaTags("")).toBeNull();
    expect(wazaTags("Hiki men", { "Hiki men": { category: "oji", timing: "go_no_sen" } })?.timing).toBe("go_no_sen");
  });

  it("maps profile style to a starting kamae and keeps switches in the family", () => {
    expect(kamaeFromStyle("nito")).toBe("sei_nito");
    expect(kamaeFromStyle("jodan")).toBe("jodan");
    expect(kamaeFromStyle(null)).toBe("chudan");
    expect(switchable("chudan")).toEqual(["chudan", "jodan", "katate_jodan"]);
    expect(switchable("gyaku_nito")).toEqual(["sei_nito", "gyaku_nito"]);
  });

  it("asks only the detail questions that fit", () => {
    expect(detailQuestions("D", "chudan", "chudan")).toEqual({ dou: true, grip: false, hand: false });
    expect(detailQuestions("K", "jodan", "sei_nito")).toEqual({ dou: false, grip: true, hand: true });
    expect(cleanDetail({ dou: "gyaku", grip: "katate", hand: "migi" }, detailQuestions("D", "chudan", "chudan"))).toEqual({ dou: "gyaku" });
  });

  it("attaches kamae at the moment of each ippon, with mid-bout switches and corrections", () => {
    const events = [
      { kind: "kamae", at: 0, side: "red", kamae: "chudan" },
      { kind: "kamae", at: 0, side: "white", kamae: "sei_nito" },
      { kind: "start" },
      { kind: "ippon", at: 10_000, side: "red", target: "K", hand: "hidari" },
      { kind: "kamae", at: 20_000, side: "red", kamae: "jodan" },
      { kind: "ippon", at: 30_000, side: "red", target: "D", dou: "gyaku" },
      { kind: "attempt", at: 25_000, side: "white", target: "M" },
      // BoT correction: white was in gyaku-nitō from the start.
      { kind: "kamae", at: 0, side: "white", kamae: "gyaku_nito" },
      { kind: "physique", red: { heightCm: 170 }, white: { heightCm: 180 } },
      { kind: "tags_confirmed", by: "p1" },
    ].map((e, i) => ev(e as never, i));
    const st = reduceLive(events, 100_000);
    expect(st.ippons.map((i) => [i.kamae, i.oppKamae, i.detail])).toEqual([
      ["chudan", "gyaku_nito", { hand: "hidari" }],
      ["jodan", "gyaku_nito", { dou: "gyaku" }],
    ]);
    expect(st.attempts[0]).toMatchObject({ side: "white", kamae: "gyaku_nito", oppKamae: "jodan" });
    expect(st.kamae).toEqual({ red: "jodan", white: "gyaku_nito" });
    expect(st.kamaeLog).toEqual([
      { side: "red", at: 0, kamae: "chudan" },
      { side: "white", at: 0, kamae: "gyaku_nito" },
      { side: "red", at: 20_000, kamae: "jodan" },
    ]);
    expect(st.physique?.white.heightCm).toBe(180);
    expect(st.tagsConfirmedBy).toBe("p1");
    expect(st.score.red).toBe(2);
  });

  it("annotate replaces detail only when it carries detail", () => {
    const events = [
      { kind: "start" }, { kind: "ippon", at: 1, side: "red", target: "D", dou: "sei" },
      { id: "x", kind: "annotate", ref: "e1", technique: "Hiki dō" },
      { kind: "annotate", ref: "e1", dou: "gyaku" },
    ].map((e, i) => ev(e as never, i));
    const st = reduceLive(events, 10);
    expect(st.ippons[0]).toMatchObject({ technique: "Hiki dō", detail: { dou: "gyaku" } });
  });
});

describe("clearing detail", () => {
  it("clearDetail with no fields removes the detail", () => {
    const events = [
      { kind: "start" }, { kind: "ippon", at: 1, side: "red", target: "K", hand: "migi" },
      { kind: "annotate", ref: "e1", clearDetail: true },
    ].map((e, i) => ({ id: `e${i}`, wall: i, ...e }) as LiveEvent);
    expect(reduceLive(events, 10).ippons[0].detail).toBeUndefined();
  });
});

describe("new waza names", () => {
  it("tags hiki after a block as go no sen and renzoku as sen no sen", () => {
    expect(wazaTags("Hiki kote after a block")).toEqual({ category: "oji", timing: "go_no_sen" });
    expect(wazaTags("Dō uchiotoshi men")?.timing).toBe("go_no_sen");
    expect(wazaTags("Renzoku waza")?.timing).toBe("sen_no_sen");
  });
});
