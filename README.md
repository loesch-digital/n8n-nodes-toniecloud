# Toniecloud Community Node for n8n

An independent community integration for managing Creative Tonies. Tonies does not maintain or endorse this project.

## Credentials

Enter the email and password for your Tonies account. On n8n Enterprise, the credential fields may reference an External Secrets vault. The API Base URL defaults to `https://api.prod.tcs.toys/v2`. A custom HTTPS API destination receives the bearer token. Choose a trusted destination. Sign-in always goes to the Tonies login service.

## Operations

| Resource | Operations |
| --- | --- |
| Household | Get Many |
| Creative Tonie | Get, Get Many |
| Chapter | Get, Get Many, Upload, Delete |

Select a household, Creative Tonie or chapter from a searchable list or enter an ID. ID mode accepts n8n expressions. Chapter reads return metadata. Upload takes audio from an input binary field (default `data`) and returns the updated Creative Tonie. Toniecloud may still be transcoding after the upload succeeds. Delete replaces the chapter list using Toniecloud's update API. Avoid concurrent modifications to the same Creative Tonie during a delete.

## Local development

Run `npm ci`, `npm test`, `npm run lint`, and `npm run build`. For a container test, mount `dist` read-only and point `N8N_CUSTOM_EXTENSIONS` to that directory. With the n8n container image, set `NODE_PATH=/usr/local/lib/node_modules/n8n/node_modules` so the node can resolve `n8n-workflow`. Restart the test container after rebuilding.

`npm run release` uses release-it to create a version commit and a local `v` tag. Once npm publishing is configured and the repository is public, pushing a version tag triggers the GitHub Actions publishing workflow. See the [n8n verification guide](https://docs.n8n.io/connect/create-nodes/deploy-your-node/submit-community-nodes/).
