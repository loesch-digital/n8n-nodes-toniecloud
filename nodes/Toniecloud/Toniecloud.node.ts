import {
  NodeConnectionTypes,
  NodeApiError,
  NodeOperationError,
  jsonParse,
  type IDataObject,
  type ICredentialDataDecryptedObject,
  type ICredentialTestFunctions,
  type IExecuteFunctions,
  type ILoadOptionsFunctions,
  type INodeCredentialTestResult,
  type INodeExecutionData,
  type INodeListSearchResult,
  type INodeProperties,
  type INodeType,
  type INodeTypeDescription,
} from "n8n-workflow";
import { ToniecloudClient, type NamedResource } from "./client";

function credentials(data: ICredentialDataDecryptedObject) {
  return {
    email: String(data.email ?? ""),
    password: String(data.password ?? ""),
    apiBaseUrl: String(data.apiBaseUrl ?? ""),
  };
}

function asSearchResult(
  entries: NamedResource[],
  filter?: string,
): INodeListSearchResult {
  const search = filter?.toLowerCase() ?? "";
  return {
    results: entries.flatMap(({ id, title, name, imageUrl }) => {
      const label = name || title || id;
      if (
        !label.toLowerCase().includes(search) &&
        !id.toLowerCase().includes(search)
      )
        return [];

      const result = { name: label, value: id };
      if (typeof imageUrl === "string" && URL.canParse(imageUrl)) {
        const url = new URL(imageUrl);
        if (url.protocol === "https:" && !url.username && !url.password)
          return [{ ...result, url: url.href }];
      }
      return [result];
    }),
  };
}

function locator(
  displayName: string,
  name: string,
  searchListMethod: string,
  show: Record<string, string[]>,
  dependsOn?: string[],
): INodeProperties {
  return {
    displayName,
    name,
    type: "resourceLocator",
    default: { mode: "list", value: "" },
    required: true,
    displayOptions: { show },
    typeOptions: { loadOptionsDependsOn: dependsOn },
    modes: [
      {
        displayName: "From List",
        name: "list",
        type: "list",
        typeOptions: { searchListMethod, searchable: true },
      },
      {
        displayName: "By ID",
        name: "id",
        type: "string",
        placeholder: `Enter ${displayName.toLowerCase()} ID`,
      },
    ],
  };
}

export class Toniecloud implements INodeType {
  description: INodeTypeDescription = {
    displayName: "Toniecloud",
    name: "toniecloud",
    icon: { light: "file:toniecloud.svg", dark: "file:toniecloud.svg" },
    usableAsTool: undefined,
    group: ["transform"],
    version: 1,
    subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
    description: "Manage Creative Tonies and their chapters",
    defaults: { name: "Toniecloud" },
    inputs: [NodeConnectionTypes.Main],
    outputs: [NodeConnectionTypes.Main],
    credentials: [
      {
        name: "toniecloudApi",
        required: true,
        testedBy: "testToniecloudCredentials",
      },
    ],
    properties: [
      {
        displayName: "Resource",
        name: "resource",
        type: "options",
        noDataExpression: true,
        default: "creativeTonie",
        options: [
          { name: "Chapter", value: "chapter" },
          { name: "Creative Tonie", value: "creativeTonie" },
          { name: "Household", value: "household" },
        ],
      },
      {
        displayName: "Operation",
        name: "operation",
        type: "options",
        noDataExpression: true,
        default: "getAll",
        displayOptions: { show: { resource: ["household"] } },
        options: [
          { name: "Get Many", value: "getAll", action: "Get many households" },
        ],
      },
      {
        displayName: "Operation",
        name: "operation",
        type: "options",
        noDataExpression: true,
        default: "getAll",
        displayOptions: { show: { resource: ["creativeTonie"] } },
        options: [
          { name: "Get", value: "get", action: "Get a creative tonie" },
          {
            name: "Get Many",
            value: "getAll",
            action: "Get many creative tonies",
          },
        ],
      },
      {
        displayName: "Operation",
        name: "operation",
        type: "options",
        noDataExpression: true,
        default: "getAll",
        displayOptions: { show: { resource: ["chapter"] } },
        options: [
          { name: "Delete", value: "delete", action: "Delete a chapter" },
          { name: "Delete Many", value: "deleteMany", action: "Delete many chapters" },
          { name: "Get", value: "get", action: "Get a chapter" },
          { name: "Get Many", value: "getAll", action: "Get many chapters" },
          {
            name: "Replace List",
            value: "replaceList",
            action: "Replace the chapter list",
          },
          { name: "Upload", value: "upload", action: "Upload a chapter" },
        ],
      },
      {
        ...locator("Household", "householdId", "searchHouseholds", {
          resource: ["creativeTonie", "chapter"],
        }),
        required: false,
        description:
          "Leave blank to use the only household. Select a household or enter its ID if you have access to several.",
      },
      locator(
        "Creative Tonie",
        "tonieId",
        "searchTonies",
        { resource: ["chapter"] },
        ["householdId"],
      ),
      locator(
        "Creative Tonie",
        "tonieId",
        "searchTonies",
        { resource: ["creativeTonie"], operation: ["get"] },
        ["householdId"],
      ),
      locator(
        "Chapter",
        "chapterId",
        "searchChapters",
        { resource: ["chapter"], operation: ["get", "delete"] },
        ["householdId", "tonieId"],
      ),
      {
        displayName: "Chapter IDs",
        name: "chapterIds",
        type: "json",
        default: "[]",
        required: true,
        description: "Array of chapter IDs to remove from the selected Creative Tonie in one update. This operation runs once for all input items.",
        displayOptions: { show: { resource: ["chapter"], operation: ["deleteMany"] } },
      },
      {
        displayName: "Chapters",
        name: "chapters",
        type: "json",
        default: "",
        required: true,
        description:
          "Complete ordered array of chapter objects, each with a title and file identifier. Omitted chapters are removed. Use [] to remove all chapters.",
        displayOptions: {
          show: { resource: ["chapter"], operation: ["replaceList"] },
        },
      },
      {
        displayName: "Input Binary Field",
        name: "binaryProperty",
        type: "string",
        default: "data",
        required: true,
        description: "Name of the input binary field containing the audio file",
        displayOptions: {
          show: { resource: ["chapter"], operation: ["upload"] },
        },
      },
      {
        displayName: "Add to Creative Tonie",
        name: "addToTonie",
        type: "boolean",
        default: true,
        description: "Whether to add the uploaded audio as a chapter immediately. Turn off to return the file ID for a later chapter list update.",
        displayOptions: {
          show: { resource: ["chapter"], operation: ["upload"] },
        },
      },
      {
        displayName: "Chapter Title",
        name: "title",
        type: "string",
        default: "",
        required: true,
        displayOptions: {
          show: { resource: ["chapter"], operation: ["upload"] },
        },
      },
    ],
  };

  methods = {
    credentialTest: {
      async testToniecloudCredentials(
        this: ICredentialTestFunctions,
        credential: { data?: ICredentialDataDecryptedObject },
      ): Promise<INodeCredentialTestResult> {
        try {
          const client = new ToniecloudClient(
            credentials(credential.data ?? {}),
            async (options) =>
              // The credential-test context in n8n 2.25 exposes only the legacy request helper.
              // eslint-disable-next-line @n8n/community-nodes/no-deprecated-workflow-functions
              this.helpers.request({
                uri: options.url,
                method: options.method,
                headers: options.headers,
                body: options.body,
                json: options.method === "GET",
                followRedirect: false,
                followAllRedirects: false,
                timeout: options.timeout,
              }),
          );
          await client.listHouseholds();
          return { status: "OK", message: "Connection successful." };
        } catch (error) {
          return {
            status: "Error",
            message:
              error instanceof Error ? error.message : "Connection failed.",
          };
        }
      },
    },
    listSearch: {
      async searchHouseholds(
        this: ILoadOptionsFunctions,
        filter?: string,
      ): Promise<INodeListSearchResult> {
        return asSearchResult(
          await (await makeClient(this)).listHouseholds(),
          filter,
        );
      },
      async searchTonies(
        this: ILoadOptionsFunctions,
        filter?: string,
      ): Promise<INodeListSearchResult> {
        const client = await makeClient(this);
        const household = await client.resolveHousehold(
          String(
            this.getNodeParameter("householdId", "", { extractValue: true }) ??
              "",
          ),
        );
        const tonies = await client.listTonies(household);
        const nameCounts = new Map<string, number>();
        for (const { name } of tonies) {
          if (name) nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);
        }

        return asSearchResult(
          tonies.map((tonie) =>
            tonie.name && (nameCounts.get(tonie.name) ?? 0) > 1
              ? { ...tonie, name: `${tonie.name} (${tonie.id})` }
              : tonie,
          ),
          filter,
        );
      },
      async searchChapters(
        this: ILoadOptionsFunctions,
        filter?: string,
      ): Promise<INodeListSearchResult> {
        const client = await makeClient(this);
        const household = await client.resolveHousehold(
          String(
            this.getNodeParameter("householdId", "", { extractValue: true }) ??
              "",
          ),
        );
        const tonie = String(
          this.getNodeParameter("tonieId", "", { extractValue: true }),
        );
        return asSearchResult(
          await client.listChapters(household, tonie),
          filter,
        );
      },
    },
  };

  async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
    const client = await makeClient(this);
    const output: INodeExecutionData[] = [];
    const items = this.getInputData();
    for (let index = 0; index < items.length; index++) {
      try {
        const result = await executeItem(this, client, index);
        const records = Array.isArray(result) ? result : [result];
        for (const json of records)
          output.push({ json, pairedItem: { item: index } });
        if (this.getNodeParameter("resource", index) === "chapter" &&
            this.getNodeParameter("operation", index) === "deleteMany") break;
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : "Toniecloud operation failed.";
        if (!this.continueOnFail()) {
          throw new NodeOperationError(this.getNode(), message, {
            itemIndex: index,
          });
        }
        output.push({ json: { error: message }, pairedItem: { item: index } });
      }
    }
    return [output];
  }
}

async function makeClient(
  context: IExecuteFunctions | ILoadOptionsFunctions,
): Promise<ToniecloudClient> {
  return new ToniecloudClient(
    credentials(await context.getCredentials("toniecloudApi")),
    (options) => context.helpers.httpRequest(options),
    (message) => new NodeApiError(context.getNode(), { message }, { message }),
  );
}

async function executeItem(
  context: IExecuteFunctions,
  client: ToniecloudClient,
  index: number,
): Promise<IDataObject | IDataObject[]> {
  const resource = context.getNodeParameter("resource", index);
  const operation = context.getNodeParameter("operation", index);
  if (resource === "household") return client.listHouseholds();

  const household = await client.resolveHousehold(
    String(
      context.getNodeParameter("householdId", index, "", {
        extractValue: true,
      }) ?? "",
    ),
  );
  if (resource === "creativeTonie" && operation === "getAll")
    return client.listTonies(household);

  const tonie = String(
    context.getNodeParameter("tonieId", index, "", { extractValue: true }),
  );
  if (resource === "creativeTonie") return client.getTonie(household, tonie);
  if (operation === "getAll") return client.listChapters(household, tonie);
  if (operation === "deleteMany") {
    const value = context.getNodeParameter("chapterIds", index);
    const chapterIds = typeof value === "string"
      ? jsonParse<unknown>(value, { errorMessage: "Enter Chapter IDs as a valid JSON array." })
      : value;
    return client.deleteChapters(household, tonie, chapterIds);
  }
  if (operation === "replaceList") {
    const value = context.getNodeParameter("chapters", index);
    const chapters =
      typeof value === "string"
        ? jsonParse<unknown>(value, {
            errorMessage: "Enter Chapters as a valid JSON array.",
          })
        : value;
    return client.replaceChapters(household, tonie, chapters);
  }
  if (operation === "upload") {
    const property = String(context.getNodeParameter("binaryProperty", index));
    const title = String(context.getNodeParameter("title", index));
    const binary = context.helpers.assertBinaryData(index, property);
    const audio = await context.helpers.getBinaryDataBuffer(index, property);
    return client.uploadChapter(
      household,
      tonie,
      title,
      audio,
      binary.fileName || "audio",
      binary.mimeType,
      Boolean(context.getNodeParameter("addToTonie", index, true)),
    );
  }
  const chapter = String(
    context.getNodeParameter("chapterId", index, "", { extractValue: true }),
  );
  if (operation === "delete")
    return client.deleteChapter(household, tonie, chapter);
  return client.getChapter(household, tonie, chapter);
}
