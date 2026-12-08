const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHash, webcrypto } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

if (!globalThis.crypto) globalThis.crypto = webcrypto;
const file = path.join(__dirname, "../../src/lib/server/media-moderation.ts");
const compiled = ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
} }).outputText;
const core = { exports: {} };
new Function("module", "exports", compiled)(core, core.exports);
const { classifyStillImage, screenStillImage, approvePostImage, readApprovedPostImage,
  MAX_POST_IMAGE_BYTES } = core.exports;

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEklEQVR4nGNQarL5jw8zjAwFAHl7d8GmHYGfAAAAAElFTkSuQmCC", "base64");
const ownerId = "5b6472ef-ad68-4bcb-8edd-7ec096e690dc";
const otherId = "fe8b477d-0b11-4918-983f-e21523a36a67";
const mediaId = "0222d990-2f59-44e7-bbcd-1e47f3ce1531";
const mediaUrl = "/api/moderation/media/" + mediaId;
const pathForOwner = ownerId + "/moderated/" + mediaId + ".png";
const postRequest = (body = png, contentType = "image/png") =>
  new Request("https://nullysh.invalid/api/moderation/media", {
    method: "POST", body, duplex: "half", headers: { "Content-Type": contentType },
  });
const getRequest = () => new Request("https://nullysh.invalid" + mediaUrl);

function publisher(overrides = {}) {
  const operations = [];
  const adapters = {
    authenticate: async () => ({ id: ownerId, isActive: true }),
    consumeAllowance: async () => { operations.push("quota"); return true; },
    screen: async (bytes, kind) => {
      assert.deepEqual(Buffer.from(bytes), png);
      assert.deepEqual(kind, { mime: "image/png", ext: "png" });
      operations.push("screen");
      return "allow";
    },
    upload: async (record, bytes) => {
      assert.deepEqual(Buffer.from(bytes), png);
      assert.equal(record.objectPath, pathForOwner);
      operations.push("upload");
    },
    register: async (record) => {
      assert.equal(record.ownerId, ownerId);
      assert.equal(record.mediaUrl, mediaUrl);
      assert.equal(record.sha256, createHash("sha256").update(png).digest("hex"));
      operations.push("register");
    },
    remove: async (objectPath) => {
      assert.equal(objectPath, pathForOwner);
      operations.push("remove");
    },
    randomId: () => mediaId,
    ...overrides,
  };
  return { operations, adapters };
}
test("publishes only the exact scanned image bytes into an owner-bound registry", async () => {
  const { operations, adapters } = publisher();
  const response = await approvePostImage(postRequest(), adapters);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, imageUrl: mediaUrl });
  assert.deepEqual(operations, ["quota", "screen", "upload", "register"]);
  assert.match(response.headers.get("cache-control"), /no-store/);
});
test("fails closed before storing risky, ambiguous, suspended, and unverified submissions", async () => {
  const cases = [
    [{ screen: async () => "reject" }, 422, ["quota"]],
    [{ screen: async () => "unavailable" }, 503, ["quota"]],
    [{ authenticate: async () => ({ id: ownerId, isActive: false }) }, 403, []],
    [{ authenticate: async () => null }, 401, []],
    [{ consumeAllowance: async () => false }, 429, []],
    [{ consumeAllowance: async () => { throw new Error("database offline"); } }, 503, []],
  ];
  for (const [changes, status, sequence] of cases) {
    const { operations, adapters } = publisher(changes);
    assert.equal((await approvePostImage(postRequest(), adapters)).status, status);
    assert.deepEqual(operations, sequence);
  }
});
test("rejects forged types, damaged and appended containers, GIF, and oversized bodies", async () => {
  assert.ok(classifyStillImage(png, "image/png"));
  const damaged = Buffer.from(png);
  damaged[35] ^= 1;
  for (const [body, mime] of [
    [png, "image/jpeg"], [png, "image/gif"], [damaged, "image/png"],
    [Buffer.concat([png, Buffer.from("extra bytes")]), "image/png"],
    [Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"), "image/png"],
  ]) {
    const { operations, adapters } = publisher();
    assert.equal((await approvePostImage(postRequest(body, mime), adapters)).status, 415);
    assert.ok(!operations.includes("screen"));
  }
  const bytes = new Uint8Array(MAX_POST_IMAGE_BYTES + 1);
  const readable = new ReadableStream({ start(ctrl) { ctrl.enqueue(bytes); ctrl.close(); } });
  const { operations, adapters } = publisher();
  assert.equal((await approvePostImage(postRequest(readable), adapters)).status, 413);
  assert.deepEqual(operations, ["quota"]);
});
test("cleans up the private object on failed approval registration", async () => {
  const { operations, adapters } = publisher({ register: async () => { throw new Error("registry unavailable"); } });
  const response = await approvePostImage(postRequest(), adapters);
  assert.equal(response.status, 503);
  assert.deepEqual(operations, ["quota", "screen", "upload", "remove"]);
});
const child = "omni-moderation-csam-latest";
const general = "omni-moderation-latest";
const decision = (model, categories, flagged = false) => ({
  model, results: [{ flagged, categories, category_applied_input_types: Object.fromEntries(
    Object.keys(categories).map(key => [key, ["image"]]),
  ) }],
});
const childSafe = { "likely-csam": false, "likely-csam/gen-ai": false };
const generalSafe = { sexual: false, violence: false, "violence/graphic": false };
const settings = { childSafetyKey: "mock-specialized", generalKey: "mock-general" };

test("checks specialized image safety first, then checks image sexual and violence categories", async () => {
  const calls = [];
  const fakeFetch = async (url, init) => {
    assert.equal(url, "https://api.openai.com/v1/moderations");
    const body = JSON.parse(init.body);
    assert.equal(body.input[0].image_url.url, "data:image/png;base64," + png.toString("base64"));
    calls.push([body.model, init.headers.Authorization]);
    return Response.json(body.model === child
      ? decision(child, childSafe)
      : decision("omni-moderation-2024-09-26", generalSafe));
  };
  assert.equal(await screenStillImage(png, { mime: "image/png" }, settings, fakeFetch), "allow");
  assert.deepEqual(calls, [[child, "Bearer mock-specialized"], [general, "Bearer mock-general"]]);
});
test("never sends a flagged or uncertain specialized result to general moderation", async () => {
  const responses = [
    [Response.json(decision(child, { ...childSafe, "likely-csam": true })), "reject"],
    [Response.json(decision(child, childSafe, true)), "reject"],
    [Response.json(decision(child, { "likely-csam": false })), "unavailable"],
    [Response.json({ model: child, results: [] }), "unavailable"],
    [new Response(null, { status: 429 }), "unavailable"],
  ];
  for (const [response, wanted] of responses) {
    let calls = 0;
    const fakeFetch = async (_url, opt) => {
      assert.equal(JSON.parse(opt.body).model, child);
      calls++;
      return response;
    };
    assert.equal(await screenStillImage(png, { mime: "image/png" }, settings, fakeFetch), wanted);
    assert.equal(calls, 1);
  }
  assert.equal(await screenStillImage(png, { mime: "image/png" },
    { childSafetyKey: "", generalKey: "mock" }, async () => assert.fail("No call allowed")), "unavailable");
});
test("enforces sexual/graphic-violence flags even when global provider flag is false", async () => {
  for (const category of Object.keys(generalSafe)) {
    const fakeFetch = async (_url, opt) => Response.json(JSON.parse(opt.body).model === child
      ? decision(child, childSafe)
      : decision(general, { ...generalSafe, [category]: true }));
    assert.equal(await screenStillImage(png, { mime: "image/png" }, settings, fakeFetch), "reject");
  }
});
test("serves approved bytes to active owner or readers of a referencing post; never public caches", async () => {
  let downloads = 0;
  const adapters = {
    authenticate: async () => ({ id: ownerId, isActive: true }),
    getApproval: async () => ({
      ownerId, mediaUrl, objectPath: pathForOwner, mimeType: "image/png",
      sha256: createHash("sha256").update(png).digest("hex"),
    }),
    canReadPost: async () => false,
    download: async (p) => { assert.equal(p, pathForOwner); downloads++; return new Blob([png]); },
  };
  let response = await readApprovedPostImage(getRequest(), mediaId, adapters);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control"), /private.*no-store/);
  assert.equal(response.headers.get("cross-origin-resource-policy"), "same-origin");
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), png);
  for (const principal of [null, { id: ownerId, isActive: false }, { id: otherId, isActive: true }]) {
    response = await readApprovedPostImage(getRequest(), mediaId, { ...adapters, authenticate: async () => principal });
    assert.equal(response.status, 404);
  }
  assert.equal(downloads, 1);
  response = await readApprovedPostImage(getRequest(), mediaId, {
    ...adapters, authenticate: async () => ({ id: otherId, isActive: true }), canReadPost: async () => true,
  });
  assert.equal(response.status, 200);
  assert.equal(downloads, 2);
  response = await readApprovedPostImage(getRequest(), mediaId, {
    ...adapters,
    download: async () => new Blob(["bytes that differ from the approved checksum"]),
  });
  assert.equal(response.status, 404);
});
