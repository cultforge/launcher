import assert from "node:assert/strict";
import test from "node:test";
import { adopt, ageOn, autoName, heartsOf, isBirthday } from "../src/lib/petCare.ts";

const pet = (id, name = "", home = "Oakridge") => ({ id, kind: "wolf", look: "wolf__wolf_tame", mark: "", collar: 14, baby: false, name, home });

test("a name tag is the name; without one the pet gets a name once and keeps it", () => {
  const a = adopt([pet("00000000aaaa", "Bruno"), pet("00000000bbbb"), pet("00000000cccc")], [], {}, "2027-01-02");
  const [tagged, x, y] = a.pets;
  assert.equal(tagged.name, "Bruno");
  assert.ok(x.name && y.name && x.name !== y.name);
  const b = adopt([pet("000000000001"), pet("00000000cccc"), pet("00000000bbbb", "Rex")], [], a.care, "2027-02-01");
  assert.equal(b.pets.find((p) => p.id === "00000000cccc").name, y.name);
  assert.equal(b.pets.find((p) => p.id === "00000000bbbb").name, "Rex");
  assert.equal(b.pets.find((p) => p.id === "00000000cccc").born, "2027-01-02");
  assert.equal(autoName("zzz", new Set()), "Biscuit");
});

test("another PC takes the care the account remembers", () => {
  const page = [{ ...pet("00000000aaaa"), name: "Miso", born: "2024-05-03", bond: 16, fed: "2027-01-01", played: "" }];
  const { pets, care } = adopt([], page, {}, "2027-01-02");
  assert.deepEqual(pets, page);
  assert.equal(care["00000000aaaa"].nick, "Miso");
});

test("birthdays and bonds", () => {
  assert.ok(isBirthday("2024-01-02", "2027-01-02") && !isBirthday("2027-01-02", "2027-01-02") && !isBirthday("", "2027-01-02"));
  assert.ok(isBirthday("2024-02-29", "2027-02-28") && !isBirthday("2024-02-29", "2028-02-28") && isBirthday("2024-02-29", "2028-02-29"));
  assert.deepEqual(["2027-01-01", "2027-01-02", "2027-05-04"].map((d) => ageOn("2024-01-02", d)), [2, 3, 3]);
  assert.deepEqual([0, 1, 5, 99, 100].map(heartsOf), [0, 1, 2, 4, 5]);
});
