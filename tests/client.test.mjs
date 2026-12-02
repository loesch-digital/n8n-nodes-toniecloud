import assert from "node:assert/strict";
import test from "node:test";
import { ToniecloudClient } from "../nodes/Toniecloud/client.ts";

const credentials = {
  email: "test@example.com",
  password: "example-password",
  apiBaseUrl: "https://tonie.example/v2/",
};

async function fixture(options) {
  if (options.url.startsWith("https://login.tonies.com/")) {
    return {
      access_token: "test-token",
      expires_in: 60,
      refresh_token: "test-refresh",
    };
  }
  return [{ id: "household-1", name: "Family" }];
}

test("logs in once and sends only the bearer token to the configured API", async () => {
  const requests = [];
  const client = new ToniecloudClient(credentials, async (options) => {
    requests.push(options);
    return fixture(options);
  });
  assert.deepEqual(await client.listHouseholds(), [
    { id: "household-1", name: "Family" },
  ]);
  await client.listHouseholds();
  assert.equal(requests.length, 3);
  assert.equal(
    requests[0].url,
    "https://login.tonies.com/auth/realms/tonies/protocol/openid-connect/token",
  );
  assert.equal(
    new URLSearchParams(String(requests[0].body)).get("password"),
    "example-password",
  );
  assert.equal(requests[1].url, "https://tonie.example/v2/households");
  assert.equal(requests[1].headers?.Authorization, "Bearer test-token");
  assert.equal(requests[1].body, undefined);
});

test("redacts upstream errors from the credential check", async () => {
  const client = new ToniecloudClient(credentials, async () => {
    throw new Error("example-password");
  });
  await assert.rejects(client.listHouseholds(), {
    message: "Toniecloud sign-in failed. Check your Tonies credentials.",
  });
});

test("uploads through the signed form before attaching the chapter", async () => {
  const requests = [];
  const client = new ToniecloudClient(credentials, async (options) => {
    requests.push(options);
    if (options.url.endsWith("/file")) {
      return {
        request: {
          url: "https://uploads.example/",
          fields: { key: "file-key" },
        },
        fileId: "file-id",
      };
    }
    if (options.url.endsWith("/chapters"))
      return { id: "tonie", transcoding: true };
    return fixture(options);
  });
  assert.deepEqual(
    await client.uploadChapter(
      "household",
      "tonie",
      "New",
      Buffer.from("audio"),
      "audio.mp3",
      "audio/mpeg",
    ),
    { id: "tonie", transcoding: true },
  );
  assert.equal(requests[2].url, "https://uploads.example/");
  assert.equal(requests[2].headers?.Authorization, undefined);
  assert.match(
    String(requests[2].headers?.["Content-Type"]),
    /^multipart\/form-data; boundary=/,
  );
  assert.match(String(requests[2].body), /name="key"\r\n\r\nfile-key/);
  assert.match(
    String(requests[2].body),
    /filename="audio.mp3"\r\nContent-Type: audio\/mpeg\r\n\r\naudio/,
  );
  assert.equal(
    requests[3].url,
    "https://tonie.example/v2/households/household/creativetonies/tonie/chapters",
  );
  assert.deepEqual(requests[3].body, {
    title: "New",
    file: "file-id",
    type: "file",
  });
});

test("does not attach a chapter when the signed upload fails", async () => {
  const requests = [];
  const client = new ToniecloudClient(credentials, async (options) => {
    requests.push(options);
    if (options.url.endsWith("/file"))
      return {
        request: { url: "https://uploads.example/", fields: {} },
        fileId: "file-id",
      };
    if (options.url === "https://uploads.example/")
      throw new Error("signed-url-secret");
    return fixture(options);
  });
  await assert.rejects(
    client.uploadChapter(
      "household",
      "tonie",
      "New",
      Buffer.from("audio"),
      "audio.mp3",
      "audio/mpeg",
    ),
    /audio upload failed/i,
  );
  assert.equal(requests.length, 3);
});

test("deletes only the requested chapter and preserves the other chapter metadata", async () => {
  const kept = {
    id: "keep",
    title: "Keep",
    file: "existing-file",
    type: "file",
  };
  const requests = [];
  const client = new ToniecloudClient(credentials, async (options) => {
    requests.push(options);
    if (options.url.endsWith("/tonie"))
      return { id: "tonie", chapters: [kept, { id: "remove" }] };
    return fixture(options);
  });
  await client.deleteChapter("household", "tonie", "remove");
  assert.equal(requests[2].method, "PATCH");
  assert.deepEqual(requests[2].body, { chapters: [kept] });
});

test("uses the sole household when no household ID is provided", async () => {
  let lookups = 0;
  const client = new ToniecloudClient(credentials, async (options) => {
    if (options.url.endsWith("/households")) lookups++;
    return fixture(options);
  });
  assert.equal(await client.resolveHousehold(""), "household-1");
  assert.equal(await client.resolveHousehold(""), "household-1");
  assert.equal(lookups, 1);
});

test("accepts an explicit household ID without searching for households", async () => {
  const client = new ToniecloudClient(credentials, async () => {
    assert.fail("An explicit household must not trigger any request");
  });
  assert.equal(
    await client.resolveHousehold("other-household"),
    "other-household",
  );
});

test("asks for a household when the credentials have access to multiple households", async () => {
  const client = new ToniecloudClient(credentials, async (options) => {
    if (options.url.endsWith("/households"))
      return [{ id: "first" }, { id: "second" }];
    return fixture(options);
  });
  await assert.rejects(client.resolveHousehold(""), /select a household/i);
});

test("reports that the account has no accessible households", async () => {
  const client = new ToniecloudClient(credentials, async (options) => {
    if (options.url.endsWith("/households")) return [];
    return fixture(options);
  });
  await assert.rejects(client.resolveHousehold(""), /no households/i);
});

test("replaces the chapter list in one request, preserving order and chapter data", async () => {
  const chapters = [
    { id: "second", title: "Second", file: "existing-file", additionalData: { source: "test" } },
    { title: "First", file: "uploaded-file" },
  ];
  const requests = [];
  const updated = { id: "tonie", chapters };
  const client = new ToniecloudClient(credentials, async (options) => {
    requests.push(options);
    return options.method === "PATCH" ? updated : fixture(options);
  });

  assert.deepEqual(await client.replaceChapters("household", "tonie", chapters), updated);
  assert.equal(requests.length, 2);
  assert.equal(requests[1].method, "PATCH");
  assert.equal(requests[1].url, "https://tonie.example/v2/households/household/creativetonies/tonie");
  assert.deepEqual(requests[1].body, { chapters });
  await client.replaceChapters("household", "tonie", []);
  assert.deepEqual(requests[2].body, { chapters: [] });
});

test("rejects malformed replacement lists before making requests", async () => {
  const client = new ToniecloudClient(credentials, async () => {
    assert.fail("An invalid replacement must not trigger a request");
  });
  for (const chapters of [undefined, {}, [null], ["chapter-id"], [{ title: "Missing file" }]]) {
    await assert.rejects(
      client.replaceChapters("household", "tonie", chapters),
      /chapters must be an array|chapter 1 must include/i,
    );
  }
});


test("deletes multiple requested chapters with one list update", async () => {
  const kept = { id: "keep", title: "Keep", file: "file-1" };
  const requests = [];
  const client = new ToniecloudClient(credentials, async (options) => {
    requests.push(options);
    if (options.method === "GET" && options.url.endsWith("/tonie"))
      return { id: "tonie", chapters: [{ id: "remove-1" }, kept, { id: "remove-2" }] };
    return fixture(options);
  });
  await client.deleteChapters("household", "tonie", ["remove-1", "remove-2"]);
  assert.equal(requests.filter((request) => request.method === "PATCH").length, 1);
  assert.deepEqual(requests.at(-1).body, { chapters: [kept] });
});

test("does not update the chapter list when a requested ID is missing", async () => {
  const requests = [];
  const client = new ToniecloudClient(credentials, async (options) => {
    requests.push(options);
    if (options.method === "GET" && options.url.endsWith("/tonie"))
      return { id: "tonie", chapters: [{ id: "remove-1" }] };
    return fixture(options);
  });
  await assert.rejects(client.deleteChapters("household", "tonie", ["remove-1", "missing"]), /not found/i);
  assert.equal(requests.some((request) => request.method === "PATCH"), false);
});


test("uploads audio without adding a chapter when requested", async () => {
  const requests = [];
  const client = new ToniecloudClient(credentials, async (options) => {
    requests.push(options);
    if (options.url.endsWith("/file")) return { fileId: "file-id", request: { url: "https://uploads.example/", fields: { key: "file-key" } } };
    return fixture(options);
  });
  const result = await client.uploadChapter("household", "tonie", "New", Buffer.from("audio"), "audio.mp3", "audio/mpeg", false);
  assert.deepEqual(result, { fileId: "file-id", file: "file-id", title: "New", type: "file" });
  assert.equal(requests.some((request) => request.url.endsWith("/chapters")), false);
  assert.equal(requests.some((request) => request.url === "https://uploads.example/"), true);
});
