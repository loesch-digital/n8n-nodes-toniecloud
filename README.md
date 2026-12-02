# Toniecloud

Use the Toniecloud community node in n8n to find Creative Tonies and manage their audio chapters. This is an independent integration for Toniecloud.

## Installation

For local development, follow the instructions below. Once `n8n-nodes-toniecloud` is published to npm, self-hosted users can install it from **Settings → Community Nodes**. Availability on n8n Cloud requires n8n verification. [Community node installation](https://docs.n8n.io/integrations/community-nodes/installation/)

## Credentials

Create a **Toniecloud API** credential using the email and password for your Tonies account. Reuse that credential across Toniecloud nodes. If your n8n instance has [External Secrets](https://docs.n8n.io/external-secrets/) configured, you can reference vault secrets in the credential fields.

The **API Base URL** defaults to `https://api.prod.tcs.toys/v2`. You can override it with a trusted HTTPS endpoint that will receive the access token. Sign-in always uses the Tonies login service.

## Operations

- **Household**
  - **Get Many** — List the households the account can access.
- **Creative Tonie**
  - **Get** — Retrieve one Creative Tonie, including its chapters.
  - **Get Many** — List Creative Tonies in a household. This is the default operation.
- **Chapter**
  - **Delete** — Remove the selected chapter.
  - **Get** — Retrieve one chapter's metadata.
  - **Get Many** — List the Creative Tonie's chapters.
  - **Replace List** — Set the complete chapter list in the order provided. Omitted chapters are removed. An explicit `[]` removes all chapters.
  - **Upload** — Add an audio file from an incoming binary field (default `data`). The operation returns the updated Creative Tonie. Toniecloud may still be transcoding the audio.

List operations emit one JSON item per result. **Delete** and **Replace List** return the updated Creative Tonie. Run chapter changes for the same Creative Tonie sequentially to avoid overwriting concurrent edits.

### Select a Creative Tonie

Use **From List** to search by name or ID, or **By ID** to enter a value or n8n expression. If multiple Creative Tonies in the household share a name, the dropdown shows their IDs next to their names. Hover over a Creative Tonie in the list and click the external link icon to open its image when available. The image URL is also included as `imageUrl` in **Creative Tonie → Get** and **Get Many** whenever Toniecloud provides it.

Leave **Household** blank when your account has access to one household. Choose a household when your account has access to several. When selecting chapters, search by title or ID.

## Templates and examples

### Sync a YouTube playlist to a Creative Tonie

1. Use YouTube's **Playlist Item → Get Many** and Toniecloud's **Chapter → Get Many** to read both sides. Match chapters using a stable YouTube video ID, for example an ID stored consistently in the chapter title.
2. Download and convert any missing tracks, then pass their audio to **Chapter → Upload**.
3. Build one array of the desired chapter objects in playlist order. Keep the `id`, `title`, `file`, and any `additionalData` from existing chapters. Use the chapter objects returned by Toniecloud for newly uploaded tracks.
4. Pass the array to **Chapter → Replace List** once, after all uploads succeed. For example, use `{{ $json.chapters }}` when the previous node puts the array in a field named `chapters`. You can also enter a JSON array directly. Each entry must include `title` and Toniecloud's `file` identifier.

[n8n YouTube node documentation](https://docs.n8n.io/integrations/builtin/app-nodes/n8n-nodes-base.youtube/)

## Related resources

- [Toniecloud REST API](https://api.prod.tcs.toys/v2/doc/)
- [n8n community node verification](https://docs.n8n.io/connect/create-nodes/deploy-your-node/submit-community-nodes/)

## Local development

Run `npm ci`, `npm test`, `npm run lint`, and `npm run build`. For a Docker or Podman test, mount `dist` read-only and set `N8N_CUSTOM_EXTENSIONS` to the container mount path. With the n8n image, set `NODE_PATH=/usr/local/lib/node_modules/n8n/node_modules` so the node can resolve `n8n-workflow`. Restart the test container after rebuilding.

`npm run release` uses release-it to create a version commit and a local `v` tag. Once npm publishing is configured and the repository is public, pushing a version tag triggers the GitHub Actions publishing workflow.
