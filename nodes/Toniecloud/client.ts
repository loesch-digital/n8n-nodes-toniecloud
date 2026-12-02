import { randomUUID } from "node:crypto";
import type { IDataObject, IHttpRequestOptions } from "n8n-workflow";

export const defaultApiBaseUrl = "https://api.prod.tcs.toys/v2";
const tokenUrl =
  "https://login.tonies.com/auth/realms/tonies/protocol/openid-connect/token";

export type RequestOptions = IHttpRequestOptions;
type Request = (options: RequestOptions) => Promise<unknown>;

interface Credentials {
  email: string;
  password: string;
  apiBaseUrl?: string;
}

interface Token {
  access_token?: string;
  expires_in?: number;
  refresh_token?: string;
}

export interface NamedResource extends IDataObject {
  id: string;
  name?: string;
  title?: string;
}

interface CreativeTonie extends NamedResource {
  chapters?: NamedResource[];
}

function httpsUrl(value: string): URL {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.hash) {
    throw new Error(
      "Use an HTTPS URL without embedded credentials or a fragment.",
    );
  }
  return url;
}

function segment(value: string): string {
  if (!value || value === "." || value === "..")
    throw new Error("Enter a valid resource ID.");
  return encodeURIComponent(value);
}

export class ToniecloudClient {
  private baseUrl: string;
  private token?: Token;
  private expiresAt = 0;
  private automaticHouseholdId?: string;

  private credentials: Credentials;
  private request: Request;
  private requestError: (message: string) => Error;

  constructor(
    credentials: Credentials,
    request: Request,
    requestError = (message: string) => new Error(message),
  ) {
    this.credentials = credentials;
    this.request = request;
    this.requestError = requestError;
    const base = httpsUrl(credentials.apiBaseUrl?.trim() || defaultApiBaseUrl);
    if (base.search)
      throw new Error("The API Base URL cannot contain a query string.");
    this.baseUrl = base.href.replace(/\/+$/, "");
  }

  private async requestToken(form: URLSearchParams): Promise<Token> {
    form.set("client_id", "my-tonies");
    const token = (await this.request({
      method: "POST",
      url: tokenUrl,
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
      json: true,
      disableFollowRedirect: true,
      timeout: 15000,
    })) as Token | string;
    const result =
      typeof token === "string" ? (JSON.parse(token) as Token) : token;
    if (!result?.access_token) throw new Error("No access token received.");
    return result;
  }

  private async accessToken(): Promise<string> {
    if (this.token?.access_token && Date.now() < this.expiresAt)
      return this.token.access_token;
    let token: Token | undefined;
    const refreshToken = this.token?.refresh_token;
    if (refreshToken) {
      try {
        token = await this.requestToken(
          new URLSearchParams({
            grant_type: "refresh_token",
            refresh_token: refreshToken,
          }),
        );
        token.refresh_token ??= refreshToken;
      } catch {
        this.token = undefined;
      }
    }
    try {
      token ??= await this.requestToken(
        new URLSearchParams({
          grant_type: "password",
          scope: "openid",
          username: this.credentials.email,
          password: this.credentials.password,
        }),
      );
    } catch {
      throw this.requestError(
        "Toniecloud sign-in failed. Check your Tonies credentials.",
      );
    }
    this.token = token;
    this.expiresAt =
      Date.now() + Math.max(0, (token.expires_in ?? 0) - 5) * 1000;
    return token.access_token as string;
  }

  private async api<T>(
    method: "GET" | "POST" | "PATCH",
    path: string,
    body?: IDataObject,
  ): Promise<T> {
    const token = await this.accessToken();
    try {
      return (await this.request({
        method,
        url: this.baseUrl + path,
        body,
        json: true,
        headers: { Authorization: `Bearer ${token}` },
        disableFollowRedirect: true,
        timeout: 30000,
      })) as T;
    } catch (error: unknown) {
      const status =
        (
          error as
            { statusCode?: number; response?: { status?: number } } | undefined
        )?.statusCode ??
        (error as { response?: { status?: number } } | undefined)?.response
          ?.status;
      if (path === "/file" && status === 409) {
        throw this.requestError(
          "Open mytonies and accept the Terms of Use before uploading audio.",
        );
      }
      throw this.requestError(
        typeof status === "number"
          ? `Toniecloud API request failed (HTTP ${status}).`
          : "Toniecloud API request failed.",
      );
    }
  }

  listHouseholds(): Promise<NamedResource[]> {
    return this.api("GET", "/households");
  }

  async resolveHousehold(requestedId: string): Promise<string> {
    if (requestedId) return requestedId;
    if (this.automaticHouseholdId) return this.automaticHouseholdId;

    const households = await this.listHouseholds();
    if (!households.length) {
      throw new Error("No households are available to this Tonies account.");
    }
    if (households.length > 1) {
      throw new Error(
        "Select a household or enter its ID. This Tonies account has access to multiple households.",
      );
    }

    this.automaticHouseholdId = households[0].id;
    return this.automaticHouseholdId;
  }

  listTonies(household: string): Promise<CreativeTonie[]> {
    return this.api("GET", `/households/${segment(household)}/creativetonies`);
  }

  private toniePath(household: string, tonie: string): string {
    return `/households/${segment(household)}/creativetonies/${segment(tonie)}`;
  }

  getTonie(household: string, tonie: string): Promise<CreativeTonie> {
    return this.api("GET", this.toniePath(household, tonie));
  }

  async listChapters(
    household: string,
    tonie: string,
  ): Promise<NamedResource[]> {
    return (await this.getTonie(household, tonie)).chapters ?? [];
  }

  async getChapter(
    household: string,
    tonie: string,
    chapter: string,
  ): Promise<NamedResource> {
    const match = (await this.listChapters(household, tonie)).find(
      (entry) => entry.id === chapter,
    );
    if (!match)
      throw new Error(
        "The selected chapter was not found on this Creative Tonie.",
      );
    return match;
  }

  async uploadChapter(
    household: string,
    tonie: string,
    title: string,
    audio: Buffer,
    filename: string,
    mimeType: string,
    addToTonie = true,
  ): Promise<CreativeTonie | { fileId: string; file: string; title: string; type: string }> {
    const chapterPath = `${this.toniePath(household, tonie)}/chapters`;
    if (!title.trim() || title.length > 128)
      throw new Error("Enter a title between 1 and 128 characters.");
    if (!audio.length) throw new Error("The input audio file is empty.");
    const slot = await this.api<{
      fileId?: string;
      request?: { url: string; fields: Record<string, string> };
    }>("POST", "/file");
    if (!slot?.fileId || !slot.request?.url || !slot.request.fields)
      throw new Error("Toniecloud did not return a valid upload slot.");
    try {
      const boundary = `toniecloud-${randomUUID()}`;
      const escape = (value: string) => value.replace(/["\r\n]/g, "_");
      const parts = Object.entries(slot.request.fields).map(
        ([name, value]) =>
          `--${boundary}\r\nContent-Disposition: form-data; name="${escape(name)}"\r\n\r\n${value}\r\n`,
      );
      const contentType = /^[\w.+-]+\/[\w.+-]+$/.test(mimeType)
        ? mimeType
        : "application/octet-stream";
      parts.push(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${escape(filename)}"\r\nContent-Type: ${contentType}\r\n\r\n`,
      );
      await this.request({
        method: "POST",
        url: httpsUrl(slot.request.url).href,
        disableFollowRedirect: true,
        timeout: 300000,
        headers: {
          "Content-Type": `multipart/form-data; boundary=${boundary}`,
        },
        body: Buffer.concat([
          Buffer.from(parts.join("")),
          audio,
          Buffer.from(`\r\n--${boundary}--\r\n`),
        ]),
      });
    } catch {
      throw this.requestError(
        "Audio upload failed at the signed upload destination.",
      );
    }
    if (!addToTonie) return { fileId: slot.fileId, file: slot.fileId, title, type: "file" };
    return this.api("POST", chapterPath, {
      title,
      file: slot.fileId,
      type: "file",
    });
  }

  async replaceChapters(
    household: string,
    tonie: string,
    chapters: unknown,
  ): Promise<CreativeTonie> {
    if (!Array.isArray(chapters))
      throw new Error("Chapters must be an array of chapter objects.");

    for (const [index, chapter] of chapters.entries()) {
      if (
        !chapter ||
        typeof chapter !== "object" ||
        Array.isArray(chapter) ||
        typeof chapter.title !== "string" ||
        typeof chapter.file !== "string" ||
        !chapter.file.trim()
      )
        throw new Error(`Chapter ${index + 1} must include a title and file identifier.`);
    }

    return this.api("PATCH", this.toniePath(household, tonie), { chapters });
  }

  async deleteChapters(
    household: string,
    tonie: string,
    chapterIds: unknown,
  ): Promise<CreativeTonie> {
    if (!Array.isArray(chapterIds) || chapterIds.length === 0 ||
        chapterIds.some((id) => typeof id !== "string" || !id.trim()))
      throw new Error("Enter a non-empty array of chapter IDs.");
    const chapters = await this.listChapters(household, tonie);
    const ids = new Set<string>(chapterIds);
    if ([...ids].some((id) => !chapters.some((chapter) => chapter.id === id)))
      throw new Error("One or more selected chapters were not found on this Creative Tonie.");
    return this.api("PATCH", this.toniePath(household, tonie), {
      chapters: chapters.filter((chapter) => !ids.has(String(chapter.id))),
    });
  }

  async deleteChapter(
    household: string,
    tonie: string,
    chapter: string,
  ): Promise<CreativeTonie> {
    const chapters = await this.listChapters(household, tonie);
    const remaining = chapters.filter((entry) => entry.id !== chapter);
    if (remaining.length === chapters.length)
      throw new Error(
        "The selected chapter was not found on this Creative Tonie.",
      );
    return this.api("PATCH", this.toniePath(household, tonie), {
      chapters: remaining,
    });
  }
}
