# Toniecloud Community Node

Build an independent TypeScript community node that connects directly to Toniecloud. Start with private testing in Podman. The public release will use a distinct icon chosen from three later proposals. Publication and Cloud verification are separate release steps.

A shared n8n credential defines email, password and an HTTPS API base URL defaulting to `https://api.prod.tcs.toys/v2`. n8n resolves any External Secrets expressions in the credential. The node uses the Tonies SSO endpoint and handles bearer tokens internally. Send the password to Tonies SSO and the bearer token to the configured API destination. Test the live login and token renewal before release.

The action node uses native Resource and Operation selectors. Provide Household List, Creative Tonie List and Get, and Chapter List, Get, Upload and Delete. Scope calls to the selected household and creative Tonie. Resource locators accept searchable lists and explicit IDs, including expressions. Chapter reads return metadata. Upload consumes n8n binary data, obtains a signed form, sends the bytes and attaches the returned file ID as a new chapter. Delete targets an individual chapter. The node does not retain a separate audio copy.

A programmatic implementation keeps credential testing, resource lookup and workflow execution on the same HTTP client and gives each upload step explicit error handling. We considered a mixed declarative and programmatic node to reduce code for reads, but selected a single programmatic execution style for a shared authentication path and consistent results.
