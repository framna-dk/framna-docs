import http from "http"

const PORT = process.env.PORT || 3002

// ── Spec content ────────────────────────────────────────────────────────────

const SPECS = {
  "acme/payments-openapi/api.yaml": `openapi: 3.0.3
info:
  title: Payments API
  version: 2.1.0
paths:
  /payments:
    post:
      summary: Create a payment
      requestBody:
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/PaymentRequest'
      responses:
        '201':
          description: Payment created
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Payment'
  /payments/{id}:
    get:
      summary: Get a payment
      parameters:
        - name: id
          in: path
          required: true
          schema:
            type: string
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Payment'
components:
  schemas:
    PaymentRequest:
      type: object
      required: [amount, currency]
      properties:
        amount:
          type: integer
        currency:
          type: string
    Payment:
      type: object
      properties:
        id:
          type: string
        amount:
          type: integer
        currency:
          type: string
        status:
          type: string
          enum: [pending, completed, failed]
`,

  // feature/billing head (ccc333ccc333) adds a POST /payments/{id}/refund endpoint
  "acme/payments-openapi/api.yaml@ccc333ccc333": `openapi: 3.0.3
info:
  title: Payments API
  version: 2.2.0
paths:
  /payments:
    post:
      summary: Create a payment
      requestBody:
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/PaymentRequest'
      responses:
        '201':
          description: Payment created
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Payment'
  /payments/{id}:
    get:
      summary: Get a payment
      parameters:
        - name: id
          in: path
          required: true
          schema:
            type: string
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Payment'
  /payments/{id}/refund:
    post:
      summary: Refund a payment
      parameters:
        - name: id
          in: path
          required: true
          schema:
            type: string
      responses:
        '200':
          description: Refunded
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Payment'
components:
  schemas:
    PaymentRequest:
      type: object
      required: [amount, currency]
      properties:
        amount:
          type: integer
        currency:
          type: string
    Payment:
      type: object
      properties:
        id:
          type: string
        amount:
          type: integer
        currency:
          type: string
        status:
          type: string
          enum: [pending, completed, failed, refunded]
`,

  "acme/payments-openapi/webhooks.yaml": `openapi: 3.0.3
info:
  title: Payments Webhooks
  version: 1.0.0
paths:
  /webhooks/payment.completed:
    post:
      summary: Payment completed event
      requestBody:
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/PaymentCompletedEvent'
      responses:
        '200':
          description: Acknowledged
components:
  schemas:
    PaymentCompletedEvent:
      type: object
      properties:
        event:
          type: string
        payment_id:
          type: string
        amount:
          type: integer
`,

  "acme/users-openapi/openapi.yaml": `openapi: 3.0.3
info:
  title: Users API
  version: 2.0.0
paths:
  /users:
    get:
      summary: List users
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: array
                items:
                  $ref: '#/components/schemas/User'
  /users/{id}:
    get:
      summary: Get user
      parameters:
        - name: id
          in: path
          required: true
          schema:
            type: string
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/User'
components:
  schemas:
    User:
      type: object
      properties:
        id:
          type: string
        name:
          type: string
        email:
          type: string
`,

  "acme/internal-openapi/openapi.yaml": `openapi: 3.0.3
info:
  title: Internal API
  version: 1.5.0
paths:
  /health:
    get:
      summary: Health check
      responses:
        '200':
          description: Healthy
  /config:
    get:
      summary: Get configuration
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
`,

  "acme/internal-openapi/admin.yaml": `openapi: 3.0.3
info:
  title: Internal Admin API
  version: 1.0.0
paths:
  /admin/users:
    get:
      summary: List all users
      responses:
        '200':
          description: OK
  /admin/users/{id}/disable:
    post:
      summary: Disable a user
      parameters:
        - name: id
          in: path
          required: true
          schema:
            type: string
      responses:
        '200':
          description: Disabled
`,

  "mock-user/petstore-openapi/petstore.yaml": `openapi: 3.0.3
info:
  title: Petstore API
  version: 1.0.0
paths:
  /pets:
    get:
      summary: List pets
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: array
                items:
                  $ref: '#/components/schemas/Pet'
  /pets/{id}:
    get:
      summary: Get a pet
      parameters:
        - name: id
          in: path
          required: true
          schema:
            type: string
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Pet'
components:
  schemas:
    Pet:
      type: object
      properties:
        id:
          type: string
        name:
          type: string
        species:
          type: string
`,
}

// ── Repository fixture data ──────────────────────────────────────────────────

const PAYMENTS_CONFIG_YAML = `name: Payments API
specifications:
  - path: api.yaml
    name: REST API
  - path: webhooks.yaml
    name: Webhooks
`

const USERS_CONFIG_YAML = `name: Users API
`

const INTERNAL_CONFIG_YAML = `name: Internal API
`

const REPOS = {
  "acme/payments-openapi": {
    name: "payments-openapi",
    isPrivate: false,
    owner: { login: "acme" },
    defaultBranchRef: { name: "main", target: { oid: "aaa111aaa111" } },
    configYml: null,
    configYaml: { text: PAYMENTS_CONFIG_YAML },
    branches: {
      edges: [
        { node: { name: "main", target: { oid: "aaa111aaa111", tree: { entries: [{ name: "api.yaml" }, { name: "webhooks.yaml" }] } } } },
        { node: { name: "develop", target: { oid: "bbb222bbb222", tree: { entries: [{ name: "api.yaml" }, { name: "webhooks.yaml" }] } } } },
        { node: { name: "feature/billing", target: { oid: "ccc333ccc333", tree: { entries: [{ name: "api.yaml" }, { name: "webhooks.yaml" }] } } } },
      ]
    },
    tags: {
      edges: [
        { node: { name: "v2.0.0", target: { oid: "ddd444ddd444", tree: { entries: [{ name: "api.yaml" }, { name: "webhooks.yaml" }] } } } },
      ]
    },
    pullRequests: {
      edges: [
        {
          node: {
            number: 42,
            headRefName: "feature/billing",
            headRefOid: "ccc333ccc333",
            headRepository: { nameWithOwner: "acme/payments-openapi" },
            baseRefName: "main",
            baseRefOid: "aaa111aaa111",
            files: { nodes: [{ path: "api.yaml" }] }
          }
        }
      ]
    }
  },

  "acme/users-openapi": {
    name: "users-openapi",
    isPrivate: false,
    owner: { login: "acme" },
    defaultBranchRef: { name: "main", target: { oid: "eee555eee555" } },
    configYml: null,
    configYaml: { text: USERS_CONFIG_YAML },
    branches: {
      edges: [
        { node: { name: "main", target: { oid: "eee555eee555", tree: { entries: [{ name: "openapi.yaml" }] } } } },
        { node: { name: "develop", target: { oid: "fff666fff666", tree: { entries: [{ name: "openapi.yaml" }] } } } },
      ]
    },
    tags: {
      edges: [
        { node: { name: "v1.0.0", target: { oid: "ggg777ggg777", tree: { entries: [{ name: "openapi.yaml" }] } } } },
        { node: { name: "v1.1.0", target: { oid: "hhh888hhh888", tree: { entries: [{ name: "openapi.yaml" }] } } } },
        { node: { name: "v2.0.0", target: { oid: "iii999iii999", tree: { entries: [{ name: "openapi.yaml" }] } } } },
      ]
    },
    pullRequests: { edges: [] }
  },

  "acme/internal-openapi": {
    name: "internal-openapi",
    isPrivate: true,
    owner: { login: "acme" },
    defaultBranchRef: { name: "main", target: { oid: "jjjaaalll111" } },
    configYml: null,
    configYaml: { text: INTERNAL_CONFIG_YAML },
    branches: {
      edges: [
        { node: { name: "main", target: { oid: "jjjaaalll111", tree: { entries: [{ name: "openapi.yaml" }, { name: "admin.yaml" }] } } } },
        { node: { name: "develop", target: { oid: "kkkbbbmmm222", tree: { entries: [{ name: "openapi.yaml" }, { name: "admin.yaml" }] } } } },
      ]
    },
    tags: { edges: [] },
    pullRequests: { edges: [] }
  },

  "mock-user/petstore-openapi": {
    name: "petstore-openapi",
    isPrivate: false,
    owner: { login: "mock-user" },
    defaultBranchRef: { name: "main", target: { oid: "lllcccnnn333" } },
    configYml: null,
    configYaml: null,
    branches: {
      edges: [
        { node: { name: "main", target: { oid: "lllcccnnn333", tree: { entries: [{ name: "petstore.yaml" }] } } } },
      ]
    },
    tags: { edges: [] },
    pullRequests: { edges: [] }
  },
}

// ── Helpers ─────────────────────────────────────────────────────────────────

const CONFIG_FILENAMES = { configYml: ".framna-docs.yml", configYaml: ".framna-docs.yaml" }

// Shared file lookup used by both the contents metadata endpoint and the
// download endpoint, so metadata is only returned for files that can be downloaded.
function findFile(owner, repo, filePath, ref) {
  const baseKey = `${owner}/${repo}/${filePath}`
  if (ref && SPECS[`${baseKey}@${ref}`]) return SPECS[`${baseKey}@${ref}`]
  if (SPECS[baseKey]) return SPECS[baseKey]
  const repoFixture = REPOS[`${owner}/${repo}`]
  if (repoFixture) {
    for (const [field, filename] of Object.entries(CONFIG_FILENAMES)) {
      if (filePath === filename && repoFixture[field]?.text) return repoFixture[field].text
    }
  }
  return null
}

function json(res, status, data) {
  const body = JSON.stringify(data)
  res.writeHead(status, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) })
  res.end(body)
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    req.on("data", c => chunks.push(c))
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf-8")))
    req.on("error", reject)
  })
}

// ── GraphQL handler ──────────────────────────────────────────────────────────

function handleGraphQL(body, res) {
  const q = body.query || ""
  const vars = body.variables || {}

  // viewer + organizations
  if (q.includes("viewer") && q.includes("organizations")) {
    return json(res, 200, {
      data: {
        viewer: {
          login: "mock-user",
          organizations: { nodes: [{ login: "acme" }] }
        }
      }
    })
  }

  // ProjectList search
  if (q.includes("ProjectList")) {
    const repos = Object.values(REPOS)
    return json(res, 200, {
      data: {
        search: {
          results: repos.map(r => ({
            name: r.name,
            isPrivate: r.isPrivate,
            owner: r.owner,
            defaultBranchRef: { target: { oid: r.defaultBranchRef.target.oid } },
            configYml: r.configYml,
            configYaml: r.configYaml
          })),
          pageInfo: { hasNextPage: false, endCursor: null }
        }
      }
    })
  }

  // ConfigFileRepos — called when code-search returns results; in mock mode code-search is empty
  if (q.includes("ConfigFileRepos")) {
    return json(res, 200, { data: {} })
  }

  // RegisteredRepository probe
  if (q.includes("RegisteredRepository")) {
    return json(res, 200, { data: { repository: null } })
  }

  // ProjectDetails
  if (q.includes("ProjectDetails") || (q.includes("defaultBranchRef") && q.includes("refs("))) {
    const owner = vars.owner
    const name = vars.name
    const key = `${owner}/${name}`
    const repo = REPOS[key]
    if (!repo) {
      return json(res, 200, { data: { repository: null } })
    }
    return json(res, 200, {
      data: {
        repository: {
          name: repo.name,
          defaultBranchRef: repo.defaultBranchRef,
          configYml: repo.configYml,
          configYaml: repo.configYaml,
          branches: repo.branches,
          tags: repo.tags,
          pullRequests: repo.pullRequests
        }
      }
    })
  }

  // SpecExistence — return blob OIDs keyed by commit+path so the diff logic
  // sees a change between the main base (aaa111) and the feature/billing head (ccc333).
  if (q.includes("SpecExistence")) {
    const aliasMatches = q.match(/r\d+s\d+: object\(expression: "([^"]+)"\)/g) || []
    const repoData = {}
    for (const match of aliasMatches) {
      const aliasName = match.match(/^(r\d+s\d+)/)[1]
      const expr = match.match(/"([^"]+)"/)[1] // "commitOid:path"
      const [commitOid, filePath] = expr.split(/:(.+)/)
      // Simulate a change to api.yaml in the feature/billing branch (ccc333).
      // All other ref+path combinations share a stable blob OID.
      const isBillingApiChange = commitOid === "ccc333ccc333" && filePath === "api.yaml"
      repoData[aliasName] = { oid: isBillingApiChange ? "billingapiv2blob" : "stableblob" }
    }
    // Fall back for aliases without inline expressions (shouldn't happen but be safe)
    const bareAliases = q.match(/r\d+s\d+(?!:)/g) || []
    for (const alias of bareAliases) {
      if (!repoData[alias]) repoData[alias] = { oid: "stableblob" }
    }
    return json(res, 200, { data: { repository: repoData } })
  }

  return json(res, 200, { data: {} })
}

// ── HTTP server ──────────────────────────────────────────────────────────────

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url, `http://localhost:${PORT}`)
  const { pathname } = reqUrl
  console.log(`${req.method} ${pathname}`)

  // Health check
  if (req.method === "GET" && pathname === "/health") {
    return json(res, 200, { status: "ok" })
  }

  // GraphQL
  if (req.method === "POST" && pathname === "/graphql") {
    let body = {}
    try {
      body = JSON.parse(await readBody(req))
    } catch { /* ignore parse errors — treat as empty body */ }
    return handleGraphQL(body, res)
  }

  // Spec content served directly
  // GET /specs/{owner}/{repo}/{...path}?ref={oid}
  if (req.method === "GET" && pathname.startsWith("/specs/")) {
    const rest = pathname.slice("/specs/".length) // owner/repo/path/to/file.yaml
    const parts = rest.split("/")
    const owner = parts[0]
    const repo = parts[1]
    const specPath = parts.slice(2).join("/")
    const ref = reqUrl.searchParams.get("ref")
    const content = findFile(owner, repo, specPath, ref)
    if (content === null) {
      return json(res, 404, { message: "Not found" })
    }
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" })
    return res.end(content)
  }

  // GET /repos/{owner}/{repo}/contents/{path}?ref={oid}
  const contentsMatch = pathname.match(/^\/repos\/([^/]+)\/([^/]+)\/contents\/(.+)$/)
  if (req.method === "GET" && contentsMatch) {
    const owner = contentsMatch[1]
    const repo = contentsMatch[2]
    const filePath = contentsMatch[3]
    const ref = reqUrl.searchParams.get("ref")
    if (findFile(owner, repo, filePath, ref) === null) {
      return json(res, 404, { message: "Not Found" })
    }
    const refParam = ref ? `?ref=${encodeURIComponent(ref)}` : ""
    const downloadURL = `http://localhost:${PORT}/specs/${owner}/${repo}/${filePath}${refParam}`
    return json(res, 200, { download_url: downloadURL, type: "file", name: filePath.split("/").pop() })
  }

  // GET /repos/{owner}/{repo}/pulls/{number}/files
  const prFilesMatch = pathname.match(/^\/repos\/([^/]+)\/([^/]+)\/pulls\/(\d+)\/files$/)
  if (req.method === "GET" && prFilesMatch) {
    const owner = prFilesMatch[1]
    const repo = prFilesMatch[2]
    const prNum = parseInt(prFilesMatch[3], 10)
    if (owner === "acme" && repo === "payments-openapi" && prNum === 42) {
      return json(res, 200, [{ filename: "api.yaml", status: "modified", previous_filename: null }])
    }
    return json(res, 200, [])
  }

  // GET /repos/{owner}/{repo}/issues/{number}/comments
  const issueCommentsMatch = pathname.match(/^\/repos\/([^/]+)\/([^/]+)\/issues\/(\d+)\/comments$/)
  if (req.method === "GET" && issueCommentsMatch) {
    return json(res, 200, [])
  }

  // POST /repos/{owner}/{repo}/issues/{number}/comments
  if (req.method === "POST" && issueCommentsMatch) {
    return json(res, 201, { id: 1, body: "" })
  }

  // PATCH /repos/{owner}/{repo}/issues/comments/{comment_id}
  const issueCommentMatch = pathname.match(/^\/repos\/([^/]+)\/([^/]+)\/issues\/comments\/(\d+)$/)
  if (req.method === "PATCH" && issueCommentMatch) {
    return json(res, 200, { id: parseInt(issueCommentMatch[3], 10), body: "" })
  }

  // GET /repos/{owner}/{repo}/compare/{basehead}
  const compareMatch = pathname.match(/^\/repos\/([^/]+)\/([^/]+)\/compare\/(.+)$/)
  if (req.method === "GET" && compareMatch) {
    return json(res, 200, { merge_base_commit: { sha: "aaa111aaa111" } })
  }

  // GET /search/code
  if (req.method === "GET" && pathname === "/search/code") {
    return json(res, 200, { total_count: 0, incomplete_results: false, items: [] })
  }

  // Installation access tokens (createAppAuth compatibility)
  if (req.method === "POST" && pathname.match(/^\/app\/installations\/\d+\/access_tokens$/)) {
    return json(res, 201, { token: "mock-installation-token", expires_at: "2099-01-01T00:00:00Z" })
  }

  // Fallback
  json(res, 200, {})
})

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Mock GitHub API server listening on http://127.0.0.1:${PORT}`)
})
