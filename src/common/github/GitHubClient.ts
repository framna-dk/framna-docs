import { Octokit } from "octokit"
import { createAppAuth } from "@octokit/auth-app"
import IGitHubClient, {
  GraphQLQueryRequest,
  GraphQlQueryResponse,
  GetRepositoryContentRequest,
  GetPullRequestCommentsRequest,
  GetPullRequestFilesRequest,
  AddCommentToPullRequestRequest,
  UpdatePullRequestCommentRequest,
  CompareCommitsRequest,
  CompareCommitsResponse,
  RepositoryContent,
  PullRequestComment,
  PullRequestFile,
  CodeSearchResult
} from "./IGitHubClient"

const GITHUB_API_VERSION = { "X-GitHub-Api-Version": "2026-03-10" } as const

interface IGitHubOAuthTokenDataSource {
  getOAuthToken(): Promise<{ accessToken: string }>
}

type GitHubContentItem = {download_url: string}

type InstallationAuthenticator = (installationId: number) => Promise<{token: string}>

export default class GitHubClient implements IGitHubClient {
  private readonly oauthTokenDataSource: IGitHubOAuthTokenDataSource
  private readonly installationAuthenticator: InstallationAuthenticator
  private readonly baseUrl: string | undefined

  constructor(config: {
    appId: string
    clientId: string
    clientSecret: string
    privateKey: string
    oauthTokenDataSource: IGitHubOAuthTokenDataSource
    baseUrl?: string
    installationAuthenticator?: InstallationAuthenticator
  }) {
    this.oauthTokenDataSource = config.oauthTokenDataSource
    this.baseUrl = config.baseUrl
    if (config.installationAuthenticator) {
      this.installationAuthenticator = config.installationAuthenticator
    } else {
      const appAuth = createAppAuth({
        appId: config.appId,
        clientId: config.clientId,
        clientSecret: config.clientSecret,
        privateKey: config.privateKey
      })
      this.installationAuthenticator = async (installationId: number) => {
        return await appAuth({ type: "installation", installationId })
      }
    }
  }

  private makeOctokit(token: string): Octokit {
    return new Octokit({ auth: token, ...(this.baseUrl ? { baseUrl: this.baseUrl } : {}) })
  }

  async graphql(request: GraphQLQueryRequest): Promise<GraphQlQueryResponse> {
    const token = request.appInstallationId !== undefined
      ? (await this.installationAuthenticator(request.appInstallationId)).token
      : (await this.oauthTokenDataSource.getOAuthToken()).accessToken
    const octokit = this.makeOctokit(token)
    return await octokit.graphql(request.query, request.variables)
  }

  async getRepositoryContent(request: GetRepositoryContentRequest): Promise<RepositoryContent> {
    const oauthToken = await this.oauthTokenDataSource.getOAuthToken()
    const octokit = this.makeOctokit(oauthToken.accessToken)
    const response = await octokit.rest.repos.getContent({
      owner: request.repositoryOwner,
      repo: request.repositoryName,
      path: request.path,
      ref: request.ref,
      headers: GITHUB_API_VERSION
    })
    const item = response.data as GitHubContentItem
    return { downloadURL: item.download_url }
  }

  async getPullRequestFiles(request: GetPullRequestFilesRequest): Promise<PullRequestFile[]> {
    const auth = await this.installationAuthenticator(request.appInstallationId)
    const octokit = this.makeOctokit(auth.token)
    const files = await octokit.paginate(octokit.rest.pulls.listFiles, {
      owner: request.repositoryOwner,
      repo: request.repositoryName,
      pull_number: request.pullRequestNumber,
      headers: GITHUB_API_VERSION
    })
    return files.map(file => {
      return { filename: file.filename, previousFilename: file.previous_filename, status: file.status }
    })
  }

  async getPullRequestComments(request: GetPullRequestCommentsRequest): Promise<PullRequestComment[]> {
    const auth = await this.installationAuthenticator(request.appInstallationId)
    const octokit = this.makeOctokit(auth.token)
    const comments = await octokit.paginate(octokit.rest.issues.listComments, {
      owner: request.repositoryOwner,
      repo: request.repositoryName,
      issue_number: request.pullRequestNumber,
      headers: GITHUB_API_VERSION
    })
    const result: PullRequestComment[] = []
    for await (const comment of comments) {
      // Octokit types IDs as number | bigint; comment IDs fit in a safe integer.
      const id = Number(comment.id)
      const body = comment.body
      const isFromBot = comment.user?.type == "Bot"
      let gitHubApp: { id: string } | undefined
      if (comment.performed_via_github_app) {
        gitHubApp = { id: comment.performed_via_github_app.id.toString() }
      }
      result.push({ id, body, isFromBot, gitHubApp })
    }
    return result
  }

  async addCommentToPullRequest(request: AddCommentToPullRequestRequest): Promise<void> {
    const auth = await this.installationAuthenticator(request.appInstallationId)
    const octokit = this.makeOctokit(auth.token)
    await octokit.rest.issues.createComment({
      owner: request.repositoryOwner,
      repo: request.repositoryName,
      issue_number: request.pullRequestNumber,
      body: request.body,
      headers: GITHUB_API_VERSION
    })
  }

  async updatePullRequestComment(request: UpdatePullRequestCommentRequest): Promise<void> {
    const auth = await this.installationAuthenticator(request.appInstallationId)
    const octokit = this.makeOctokit(auth.token)
    await octokit.rest.issues.updateComment({
      comment_id: request.commentId,
      owner: request.repositoryOwner,
      repo: request.repositoryName,
      body: request.body,
      headers: GITHUB_API_VERSION
    })
  }

  async compareCommitsWithBasehead(request: CompareCommitsRequest): Promise<CompareCommitsResponse> {
    const oauthToken = await this.oauthTokenDataSource.getOAuthToken()
    const octokit = this.makeOctokit(oauthToken.accessToken)
    const response = await octokit.rest.repos.compareCommitsWithBasehead({
      owner: request.repositoryOwner,
      repo: request.repositoryName,
      basehead: `${request.baseRefOid}...${request.headRefOid}`,
      headers: GITHUB_API_VERSION
    })
    return { mergeBaseSha: response.data.merge_base_commit.sha }
  }

  async searchCode(query: string): Promise<CodeSearchResult[]> {
    const oauthToken = await this.oauthTokenDataSource.getOAuthToken()
    const octokit = this.makeOctokit(oauthToken.accessToken)
    return await octokit.paginate(octokit.rest.search.code, {
      q: query,
      per_page: 100,
      headers: GITHUB_API_VERSION
    }) as CodeSearchResult[]
  }
}
