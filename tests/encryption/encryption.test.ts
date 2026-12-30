/// <reference types="vitest/globals" />

/** Keys under a password, and the items they encrypt, against the app's own tables. */

const required = vi.hoisted(() => [] as string[]);
vi.mock("@/lib/powersync/server-tables", () => ({ requireServerTable: async (table: string) => void required.push(table) }));
vi.mock("@/lib/shared/auth", () => ({ getCurrentUserId: () => Promise.resolve("u") }));
vi.mock("@/lib/powersync/db", () => ({ db: {} }));

import { DecryptError, exportKey, fromBase64, importKey, itemBinding, newKey, openBytes, sealBytes, toBase64 } from "@/lib/encryption/crypto";
import { deleteItems, insertSealedItem, readItems, sealItem } from "@/lib/encryption/items";
import { changePassword, createKey, EmptyPasswordError, hasKeys, KDF_COSTS, unlockKeys, WrongPasswordError } from "@/lib/encryption/keys";

import { openTestDatabase, type TestDatabase } from "../tags/sqlite.helpers";

const CHEAP = { memory: 64, iterations: 1, parallelism: 1 };
const SECRET = { title: "Surprise party", body: "Büro 🎂" };

let database: TestDatabase;
beforeEach(() => {
  database = openTestDatabase();
  required.length = 0;
});

const create = (password: string) => createKey("notes", password, database, CHEAP);
const change = (from: string, to: string) => changePassword("notes", from, to, database, CHEAP);

async function save(itemId: string, keyId: string, key: CryptoKey, value: unknown, replaces: string[] = []) {
  const sealed = await sealItem("note", itemId, keyId, key, value);
  await database.writeTransaction((tx) => insertSealedItem(sealed, replaces, tx));
  return sealed.id;
}

describe("bytes", () => {
  it("come back the same, by an exported key too", async () => {
    const key = await newKey();
    const plain = crypto.getRandomValues(new Uint8Array(50_000));
    const text = toBase64(await sealBytes(key, plain, "here"));
    const again = await importKey(await exportKey(key));
    expect(Buffer.from(await openBytes(again, fromBase64(text), "here")).equals(Buffer.from(plain))).toBe(true);
  });

  it("use standard base64", () => {
    expect(toBase64(new Uint8Array([251, 255, 254, 0]))).toBe("+//+AA==");
  });

  it("don't open with another key or binding, any changed byte, or cut short", async () => {
    const key = await newKey();
    const sealed = await sealBytes(key, new Uint8Array([1, 2, 3]), "here");
    await expect(openBytes(await newKey(), sealed, "here")).rejects.toThrow(DecryptError);
    await expect(openBytes(key, sealed, "there")).rejects.toThrow(DecryptError);
    await expect(openBytes(key, sealed.subarray(0, 20), "here")).rejects.toThrow(DecryptError);
    for (let i = 0; i < sealed.length; i++) {
      const changed = sealed.slice();
      changed[i] ^= 1;
      await expect(openBytes(key, changed, "here")).rejects.toThrow(DecryptError);
    }
  });

  it("get a new nonce each time", async () => {
    const key = await newKey();
    const nonces = await Promise.all(Array.from({ length: 50 }, async () => toBase64((await sealBytes(key, new Uint8Array(1), "x")).subarray(0, 12))));
    expect(new Set(nonces).size).toBe(50);
  });

  it("have a binding that can't be read two ways", () => {
    expect(itemBinding("a", "b,c")).not.toBe(itemBinding("a,b", "c"));
    expect(itemBinding('a","b', "c")).not.toBe(itemBinding("a", 'b","c'));
  });
});

describe("keys", () => {
  it("asks for both tables before writing", async () => {
    expect(await hasKeys("notes", database)).toBe(false);
    await create("plum-kettle");
    expect(required).toEqual(["encryption_keys", "encrypted_items"]);
    expect(await hasKeys("notes", database)).toBe(true);
    expect(await hasKeys("other", database)).toBe(false);
  });

  it("opens at the real settings, which the row records", async () => {
    const { id, key } = await createKey("notes", "plum-kettle", database);
    const [row] = database.all<{ kdf: string }>("SELECT kdf FROM encryption_keys");
    expect(JSON.parse(row.kdf)).toMatchObject({ algorithm: "argon2id", ...KDF_COSTS });
    expect(KDF_COSTS.memory).toBeGreaterThanOrEqual(64 * 1024);
    const keys = await unlockKeys("notes", "plum-kettle", database);
    expect(await exportKey(keys.get(id)!)).toEqual(await exportKey(key));
  }, 30_000);

  it("refuses a wrong password, and an empty one", async () => {
    await expect(create("")).rejects.toThrow(EmptyPasswordError);
    expect(await hasKeys("notes", database)).toBe(false);
    await create("plum-kettle");
    await expect(unlockKeys("notes", "plum-kettles", database)).rejects.toThrow(WrongPasswordError);
    await expect(unlockKeys("notes", "", database)).rejects.toThrow(WrongPasswordError);
    await expect(change("plum-kettle", "")).rejects.toThrow(EmptyPasswordError);
    await expect(change("wrong", "new")).rejects.toThrow(WrongPasswordError);
    expect((await unlockKeys("notes", "plum-kettle", database)).size).toBe(1);
  });

  it("takes the same password typed as other characters", async () => {
    await create("caf\u00e9 \ufb01g");
    expect((await unlockKeys("notes", "cafe\u0301 fig", database)).size).toBe(1);
  });

  it("opens only its own row when two devices each made a key", async () => {
    const one = await create("plum-kettle");
    const two = await create("green-ladder");
    expect([...(await unlockKeys("notes", "plum-kettle", database)).keys()]).toEqual([one.id]);
    expect([...(await unlockKeys("notes", "green-ladder", database)).keys()]).toEqual([two.id]);
    await change("green-ladder", "plum-kettle");
    expect([...(await unlockKeys("notes", "plum-kettle", database)).keys()].sort()).toEqual([one.id, two.id].sort());
  });

  it("passes over a row it can't use", async () => {
    const { id } = await create("plum-kettle");
    const [good] = database.all<{ wrapped_key: string; kdf: string }>("SELECT wrapped_key, kdf FROM encryption_keys");
    const bad = (rowId: string, over: Record<string, string | number | null>) =>
      database.insert("encryption_keys", { id: rowId, purpose: "notes", version: 1, created_at: "", ...good, ...over });
    bad("moved", {});
    bad("not-json", { kdf: "?" });
    bad("no-kdf", { kdf: null });
    bad("huge", { kdf: JSON.stringify({ ...JSON.parse(good.kdf), memory: 2 ** 31 }) });
    bad("newer", { version: 2 });
    bad("not-base64", { wrapped_key: "%%%" });
    expect([...(await unlockKeys("notes", "plum-kettle", database)).keys()]).toEqual([id]);
  });

  it("keeps items readable after a change of password, and refuses the old one", async () => {
    const { id, key } = await create("plum-kettle");
    await save("n1", id, key, SECRET);
    await change("plum-kettle", "green-ladder");
    await expect(unlockKeys("notes", "plum-kettle", database)).rejects.toThrow(WrongPasswordError);
    const [item] = await readItems(await unlockKeys("notes", "green-ladder", database), "note", "n1", database);
    expect(item).toMatchObject({ value: SECRET, problem: null });
  });
});

describe("items", () => {
  it("come back as they were, and one save replaces the last", async () => {
    const { id, key } = await create("plum-kettle");
    const first = await save("n1", id, key, SECRET);
    const second = await save("n1", id, key, { ...SECRET, title: "Party" }, [first]);
    const items = await readItems(new Map([[id, key]]), "note", "n1", database);
    expect(items).toEqual([{ id: second, keyId: id, createdAt: expect.stringMatching(/^\d{4}-/), value: { ...SECRET, title: "Party" }, problem: null }]);
    expect(database.all("SELECT user_id FROM encrypted_items")).toEqual([{ user_id: "u" }]);
  });

  it("keep both when two devices save at once, oldest first", async () => {
    const { id, key } = await create("plum-kettle");
    const base = await save("n1", id, key, "base");
    const a = await save("n1", id, key, "a", [base]);
    const b = await save("n1", id, key, "b", [base]);
    await database.execute("UPDATE encrypted_items SET created_at = '2026-01-02 09:00:00.5Z' WHERE id = ?", [a]);
    await database.execute("UPDATE encrypted_items SET created_at = '2026-01-02T08:00:00.000Z' WHERE id = ?", [b]);
    expect((await readItems(new Map([[id, key]]), "note", "n1", database)).map((item) => item.value)).toEqual(["b", "a"]);
  });

  it("report each bad row and still give the good one", async () => {
    const { id, key } = await create("plum-kettle");
    await save("n1", id, key, SECRET);
    const elsewhere = await save("n2", id, key, "of another note");
    await database.execute("UPDATE encrypted_items SET item_id = 'n1' WHERE id = ?", [elsewhere]);
    const [{ data }] = database.all<{ data: string }>("SELECT data FROM encrypted_items WHERE id != ?", [elsewhere]);
    const bytes = fromBase64(data);
    bytes[20] ^= 1;
    const bad = (rowId: string, over: Record<string, string | number | null>) =>
      database.insert("encrypted_items", { id: rowId, item_type: "note", item_id: "n1", key_id: id, version: 1, data, created_at: "9", ...over });
    bad("changed", { data: toBase64(bytes) });
    bad("not-base64", { data: "%%%" });
    bad("empty", { data: null });
    bad("other-key", { key_id: "gone" });
    bad("no-key-id", { key_id: null });
    bad("newer", { version: 2 });
    const items = await readItems(new Map([[id, key]]), "note", "n1", database);
    expect(items.filter((item) => !item.problem).map((item) => item.value)).toEqual([SECRET]);
    expect(Object.fromEntries(items.filter((item) => item.problem).map((item) => [item.id, item.problem]))).toEqual({
      [elsewhere]: "damaged",
      changed: "damaged",
      "not-base64": "damaged",
      empty: "damaged",
      "other-key": "no-key",
      "no-key-id": "no-key",
      newer: "newer",
    });
  });

  it("go with their item, and no other", async () => {
    const { id, key } = await create("plum-kettle");
    await save("n1", id, key, 1);
    const other = await save("n2", id, key, 2, []);
    await deleteItems("note", "n1", database);
    expect(database.all("SELECT id FROM encrypted_items")).toEqual([{ id: other }]);
  });

  it("leave no plain text, password or key in any column", async () => {
    const { id, key } = await create("plum-kettle");
    await save("n1", id, key, SECRET);
    await change("plum-kettle", "green-ladder");
    const stored = JSON.stringify([database.all("SELECT * FROM encryption_keys"), database.all("SELECT * FROM encrypted_items")]);
    const hidden = ["Surprise", "party", "Büro", "plum-kettle", "green-ladder"];
    for (const text of [...hidden, ...hidden.map((word) => btoa(word).replace(/=+$/, "")), toBase64(await exportKey(key))]) expect(stored).not.toContain(text);
  });
});
