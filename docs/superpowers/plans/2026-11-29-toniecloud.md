# Toniecloud Implementation Plan

**Goal** Build and privately test the Toniecloud n8n action node.

**Architecture** Register one node and one credential. Share the API client between credential testing, list searches and workflow execution. Use native n8n HTTP and binary helpers.

**Tech stack** TypeScript and the official n8n node CLI. Podman for the private install test. Start at `0.1.0` and use release-it for local release commits and tags.

**Spec** `docs/superpowers/specs/2026-11-29-toniecloud-design.md`

- [x] Scaffold the TypeScript npm package with the official n8n generator. Keep the project independent of ItemFlux.
- [x] Test that login requests use the fixed SSO endpoint, API requests use the credential base URL, and passwords and bearer tokens are omitted from errors and outputs. Implement credential validation and Household List. Live verification of token renewal is part of the container test.
- [x] Add resource locators and reads. Check ID input and selections in the live n8n editor. The node attaches the input item index to every result.
- [x] Add Upload and Delete. Test that the signed request has no bearer token, failed uploads do not attach a chapter, and deletion only targets the requested chapter. Do not blindly retry a mutation when its outcome is unknown.
- [x] Run build, lint, tests and a local package dry run. Load the compiled node into the Podman test container.
- [ ] Verify the credential and read action with a Tonies account. Perform live writes with a designated test Tonie. Choose the icon before release.
