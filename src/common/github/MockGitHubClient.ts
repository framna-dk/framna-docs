import IGitHubClient, {
  GraphQLQueryRequest,
  GraphQlQueryResponse,
  RepositoryContent,
  PullRequestFile,
  PullRequestComment,
  GetRepositoryContentRequest,
  GetPullRequestFilesRequest,
  GetPullRequestCommentsRequest,
  AddCommentToPullRequestRequest,
  UpdatePullRequestCommentRequest,
  CompareCommitsRequest,
  CompareCommitsResponse,
  CodeSearchResult,
} from "./IGitHubClient"

export default class MockGitHubClient implements IGitHubClient {
  graphql(request: GraphQLQueryRequest): Promise<GraphQlQueryResponse> {
    const q = request.query

    if (q.includes("viewer")) {
      return Promise.resolve({
        viewer: {
          login: "mock-user",
          organizations: { nodes: [] },
        },
      })
    }

    if (q.includes("ProjectList")) {
      return Promise.resolve({
        search: {
          results: [
            {
              name: "aurora-openapi",
              isPrivate: false,
              owner: { login: "mock-user" },
              defaultBranchRef: { target: { oid: "abc1234567890" } },
              configYml: null,
              configYaml: null,
            },
          ],
          pageInfo: { hasNextPage: false, endCursor: null },
        },
      })
    }

    if (q.includes("ConfigFileRepos")) {
      return Promise.resolve({})
    }

    if (q.includes("RegisteredRepository")) {
      return Promise.resolve({ repository: null })
    }

    // ProjectDetails query: contains defaultBranchRef and refs(
    if (q.includes("defaultBranchRef") && q.includes("refs(")) {
      return Promise.resolve({
        repository: {
          name: "aurora-openapi",
          defaultBranchRef: {
            name: "main",
            target: { oid: "abc1234567890" },
          },
          configYml: null,
          configYaml: null,
          branches: {
            edges: [
              {
                node: {
                  name: "main",
                  target: {
                    oid: "abc1234567890",
                    tree: { entries: [{ name: "openapi.yaml" }] },
                  },
                },
              },
            ],
          },
          tags: { edges: [] },
          pullRequests: { edges: [] },
        },
      })
    }

    return Promise.resolve({})
  }

  getRepositoryContent(_request: GetRepositoryContentRequest): Promise<RepositoryContent> {
    return Promise.resolve({ downloadURL: "http://localhost:3000/mock/petstore.yaml" })
  }

  getPullRequestFiles(_request: GetPullRequestFilesRequest): Promise<PullRequestFile[]> {
    return Promise.resolve([])
  }

  getPullRequestComments(_request: GetPullRequestCommentsRequest): Promise<PullRequestComment[]> {
    return Promise.resolve([])
  }

  addCommentToPullRequest(_request: AddCommentToPullRequestRequest): Promise<void> {
    return Promise.resolve()
  }

  updatePullRequestComment(_request: UpdatePullRequestCommentRequest): Promise<void> {
    return Promise.resolve()
  }

  compareCommitsWithBasehead(_request: CompareCommitsRequest): Promise<CompareCommitsResponse> {
    return Promise.resolve({ mergeBaseSha: "abc1234567890" })
  }

  searchCode(_query: string): Promise<CodeSearchResult[]> {
    return Promise.resolve([])
  }
}
