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
