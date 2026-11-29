import type { ICredentialType, INodeProperties, Icon } from "n8n-workflow";
import { defaultApiBaseUrl } from "../nodes/Toniecloud/client";

export class ToniecloudApi implements ICredentialType {
  name = "toniecloudApi";
  icon: Icon = {
    light: "file:../nodes/Toniecloud/placeholder.svg",
    dark: "file:../nodes/Toniecloud/placeholder.svg",
  };
  displayName = "Toniecloud API";
  documentationUrl = "https://api.prod.tcs.toys/v2/doc/";
  testedBy = "testToniecloudCredentials";
  properties: INodeProperties[] = [
    {
      displayName: "Email",
      name: "email",
      type: "string",
      default: "",
      required: true,
    },
    {
      displayName: "Password",
      name: "password",
      type: "string",
      typeOptions: { password: true },
      default: "",
      required: true,
    },
    {
      displayName: "API Base URL",
      name: "apiBaseUrl",
      type: "string",
      default: defaultApiBaseUrl,
      description: "HTTPS endpoint that receives your Toniecloud access token",
    },
  ];
}
