import { Pool } from "pg"
import NextAuth from "next-auth"
import GithubProvider from "next-auth/providers/github"
import CredentialsProvider from "next-auth/providers/credentials"
import PostgresAdapter from "@auth/pg-adapter"
import RedisKeyedMutexFactory from "@/common/mutex/RedisKeyedMutexFactory"
import RedisKeyValueStore from "@/common/key-value-store/RedisKeyValueStore"
import {
  AuthjsSession,
  env,
  GitHubClient,
  ISession,
  KeyValueUserDataRepository,
  OAuthTokenRefreshingGitHubClient,
  PostgreSQLDB,
  SessionMutexFactory,
  listFromCommaSeparatedString
} from "@/common"
import {
  GitHubLoginDataSource,
  GitHubProjectListDataSource,
  GitHubProjectDetailsDataSource,
  GitHubCodeSearchDataSource
} from "@/features/projects/data"
import {
  CachingProjectListDataSource,
  ProjectListRepository
} from "@/features/projects/domain"
import {
  GitHubOAuthTokenRefresher
} from "@/features/auth/data"
import {
  AuthjsAccountsOAuthTokenRepository,
  CompositeLogOutHandler,
  ErrorIgnoringLogOutHandler,
  FallbackOAuthTokenRepository,
  LockingOAuthTokenRefresher,
  LogInHandler,
  OAuthTokenDataSource,
  OAuthTokenRepository,
  OAuthTokenSessionValidator,
  PersistingOAuthTokenRefresher,
  UserDataCleanUpLogOutHandler
} from "@/features/auth/domain"
import {
  GitHubHookHandler
} from "@/features/hooks/data"
import {
  PostCommentPullRequestEventHandler,
  FilteringPullRequestEventHandler,
  RepositoryNameEventFilter,
  PullRequestCommenter
} from "@/features/hooks/domain"
import { RepoRestrictedGitHubClient } from "./common/github/RepoRestrictedGitHubClient"
import SessionValidity from "./features/auth/domain/session-validity/SessionValidity"
import RsaEncryptionService from "./features/encrypt/EncryptionService"
import RemoteConfigEncoder from "./features/projects/domain/RemoteConfigEncoder"
import { OasDiffCalculator } from "./features/diff/data/OasDiffCalculator"
import { CachingOasDiffCalculator } from "./features/diff/data/CachingOasDiffCalculator"
import { IOasDiffCalculator } from "./features/diff/data/IOasDiffCalculator"
import PostgresProjectDiscoveryRepository from "./features/projects/data/PostgresProjectDiscoveryRepository"
import RegisterProject from "./features/new-project/domain/RegisterProject"

const isMockMode = process.env.USE_GITHUB_MOCK === "true"

const gitHubAppCredentials = isMockMode
  ? { appId: "0", clientId: "mock", clientSecret: "mock", privateKey: "" }
  : {
      appId: env.getOrThrow("GITHUB_APP_ID"),
      clientId: env.getOrThrow("GITHUB_CLIENT_ID"),
      clientSecret: env.getOrThrow("GITHUB_CLIENT_SECRET"),
      privateKey: Buffer
        .from(env.getOrThrow("GITHUB_PRIVATE_KEY_BASE_64"), "base64")
        .toString("utf-8")
    }

const pool = isMockMode
  ? null
  : new Pool({
      host: env.getOrThrow("POSTGRESQL_HOST"),
      user: env.getOrThrow("POSTGRESQL_USER"),
      password: env.get("POSTGRESQL_PASSWORD"),
      database: env.getOrThrow("POSTGRESQL_DB"),
      max: 20,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 2000
    })

const db = pool ? new PostgreSQLDB({ pool }) : null

const oauthTokenRepository = db
  ? new FallbackOAuthTokenRepository({
      primaryRepository: new OAuthTokenRepository({ db, provider: "github" }),
      secondaryRepository: new AuthjsAccountsOAuthTokenRepository({ db, provider: "github" })
    })
  : null

const logInHandler = oauthTokenRepository
  ? new LogInHandler({ oauthTokenRepository })
  : null

const mockOAuthDataSource = isMockMode
  ? { getOAuthToken: async () => ({ accessToken: "mock-access-token" }) }
  : null

const gitHubApiBaseUrl = isMockMode
  ? (env.get("GITHUB_MOCK_API_URL") ?? "http://localhost:3002")
  : undefined

// When the app runs inside a frame on another site (such as a hosted dev
// preview), browsers drop SameSite=Lax cookies, so sign-in never sticks.
// AUTH_EMBEDDED_COOKIES=true switches the auth cookies to SameSite=None and
// Partitioned. This requires HTTPS and is meant for local development only.
const embeddedCookieOptions = {
  httpOnly: true,
  sameSite: "none" as const,
  path: "/",
  secure: true,
  partitioned: true
}
const embeddedCookies = env.get("AUTH_EMBEDDED_COOKIES") === "true"
  ? {
      sessionToken: { name: "__Secure-authjs.session-token", options: embeddedCookieOptions },
      callbackUrl: { name: "__Secure-authjs.callback-url", options: embeddedCookieOptions },
      csrfToken: { name: "__Host-authjs.csrf-token", options: embeddedCookieOptions }
    }
  : undefined

export const { signIn, auth, handlers: authHandlers } = NextAuth({
  adapter: pool ? PostgresAdapter(pool) : undefined,
  cookies: embeddedCookies,
  secret: env.getOrThrow("NEXTAUTH_SECRET"),
  theme: {
    logo: "/images/logo.png",
    colorScheme: "light",
    brandColor: "black"
  },
  pages: {
    signIn: "/auth/signin"
  },
  providers: isMockMode
    ? [
        CredentialsProvider({
          name: "Mock Login",
          credentials: {
            username: { label: "Username", type: "text", placeholder: "any value" }
          },
          authorize(credentials) {
            const name = (credentials?.username as string) || "Mock User"
            return { id: "mock-user-id", name, email: "mock@example.com", image: null }
          }
        })
      ]
    : [
        GithubProvider({
          clientId: env.getOrThrow("GITHUB_CLIENT_ID"),
          clientSecret: env.getOrThrow("GITHUB_CLIENT_SECRET"),
          authorization: {
            params: {
              scope: "repo"
            }
          }
        })
      ],
  session: {
    strategy: isMockMode ? "jwt" : "database"
  },
  callbacks: {
    async signIn({ user, account }) {
      if (isMockMode) return true
      if (!logInHandler) return false
      return await logInHandler.handleLogIn({ user, account })
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    async session({ session, user, token }: any) {
      if (isMockMode) {
        return {
          user: {
            id: token?.sub || "mock-user-id",
            email: session.user?.email || "mock@example.com",
            name: session.user?.name || "Mock User",
            image: session.user?.image || null
          },
          expires: session.expires
        }
      }
      // Construct a new session object conforming to DefaultSession
      // If "session" is returned it will include everything from AdapterSession,
      // which is critical as this contains the sessionToken
      return {
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          image: user.image
        },
        expires: session.expires,
      }
    }
  }
})

export const session: ISession = new AuthjsSession({ auth })

const oauthTokenDataSource = oauthTokenRepository
  ? new OAuthTokenDataSource({ session, repository: oauthTokenRepository })
  : null

const oauthTokenRefresher = oauthTokenRepository
  ? new LockingOAuthTokenRefresher({
      mutexFactory: new SessionMutexFactory({
        baseKey: "mutexLockingOAuthTokenRefresher",
        mutexFactory: new RedisKeyedMutexFactory(env.getOrThrow("REDIS_URL")),
        userIdReader: session
      }),
      oauthTokenRefresher: new PersistingOAuthTokenRefresher({
        userIdReader: session,
        oauthTokenRepository,
        oauthTokenRefresher: new GitHubOAuthTokenRefresher(gitHubAppCredentials)
      })
    })
  : null

const gitHubClient = new GitHubClient({
  ...gitHubAppCredentials,
  oauthTokenDataSource: isMockMode ? mockOAuthDataSource! : oauthTokenDataSource!,
  baseUrl: gitHubApiBaseUrl,
  installationAuthenticator: isMockMode
    ? () => Promise.resolve({ token: "mock-installation-token" })
    : undefined
})

// The repo restriction wraps the token-refreshing client so the restriction's own
// configuration-file probes benefit from token refresh instead of failing on expired tokens.
export const userGitHubClient = isMockMode
  ? new RepoRestrictedGitHubClient({
      repositoryNameSuffix: env.get("REPOSITORY_NAME_SUFFIX") || "-openapi",
      projectConfigurationFilename: env.get("FRAMNA_DOCS_PROJECT_CONFIGURATION_FILENAME") || ".framna-docs.yml",
      gitHubClient
    })
  : new RepoRestrictedGitHubClient({
      repositoryNameSuffix: env.getOrThrow("REPOSITORY_NAME_SUFFIX"),
      projectConfigurationFilename: env.getOrThrow("FRAMNA_DOCS_PROJECT_CONFIGURATION_FILENAME"),
      gitHubClient: new OAuthTokenRefreshingGitHubClient({
        gitHubClient,
        oauthTokenDataSource: oauthTokenDataSource!,
        oauthTokenRefresher: oauthTokenRefresher!
      })
    })

export const blockingSessionValidator = oauthTokenDataSource
  ? new OAuthTokenSessionValidator({ oauthTokenDataSource })
  : // In mock mode, never block: return a no-op validator
    { validateSession: async () => SessionValidity.VALID }

const projectUserDataRepository = new KeyValueUserDataRepository({
  store: new RedisKeyValueStore(env.getOrThrow("REDIS_URL")),
  baseKey: "projects"
})

const encryptionPublicKey = isMockMode
  ? env.get("ENCRYPTION_PUBLIC_KEY_BASE_64")
  : env.getOrThrow("ENCRYPTION_PUBLIC_KEY_BASE_64")
const encryptionPrivateKey = isMockMode
  ? env.get("ENCRYPTION_PRIVATE_KEY_BASE_64")
  : env.getOrThrow("ENCRYPTION_PRIVATE_KEY_BASE_64")

export const encryptionService = new RsaEncryptionService({
  publicKey: Buffer.from(encryptionPublicKey || "", "base64").toString("utf-8"),
  privateKey: Buffer.from(encryptionPrivateKey || "", "base64").toString("utf-8")
})

export const remoteConfigEncoder = new RemoteConfigEncoder(encryptionService)

const gitHubCodeSearchDataSource = new GitHubCodeSearchDataSource(userGitHubClient)
const discoveryRepository = db ? new PostgresProjectDiscoveryRepository(db) : {
  getRepositories: async () => [],
  add: async () => {}
}

const gitHubProjectListDataSource = new GitHubProjectListDataSource({
  loginsDataSource: new GitHubLoginDataSource({
    graphQlClient: userGitHubClient
  }),
  graphQlClient: userGitHubClient,
  codeSearchDataSource: gitHubCodeSearchDataSource,
  discoveryRepository,
  repositoryNameSuffix: isMockMode
    ? (env.get("REPOSITORY_NAME_SUFFIX") || "-openapi")
    : env.getOrThrow("REPOSITORY_NAME_SUFFIX"),
  projectConfigurationFilename: isMockMode
    ? (env.get("FRAMNA_DOCS_PROJECT_CONFIGURATION_FILENAME") || ".framna-docs.yml")
    : env.getOrThrow("FRAMNA_DOCS_PROJECT_CONFIGURATION_FILENAME"),
  hiddenRepositories: listFromCommaSeparatedString(env.get("HIDDEN_REPOSITORIES"))
})

export const registerProject = new RegisterProject({
  candidates: gitHubProjectListDataSource,
  repository: discoveryRepository,
  repositoryNameSuffix: isMockMode
    ? (env.get("REPOSITORY_NAME_SUFFIX") || "-openapi")
    : env.getOrThrow("REPOSITORY_NAME_SUFFIX")
})

const projectListUserDataRepository = new KeyValueUserDataRepository({
  store: new RedisKeyValueStore(env.getOrThrow("REDIS_URL")),
  // Old lists contain ambiguous project names and omit configured repositories in collisions.
  baseKey: "projectList-v2"
})

const projectListRepository = new ProjectListRepository({
  userIDReader: session,
  repository: projectListUserDataRepository
})

export const projectListDataSource = new CachingProjectListDataSource({
  dataSource: gitHubProjectListDataSource,
  repository: projectListRepository
})

export const projectDetailsDataSource = new GitHubProjectDetailsDataSource({
  graphQlClient: userGitHubClient,
  commitComparer: userGitHubClient,
  repositoryNameSuffix: isMockMode
    ? (env.get("REPOSITORY_NAME_SUFFIX") || "-openapi")
    : env.getOrThrow("REPOSITORY_NAME_SUFFIX"),
  projectConfigurationFilename: isMockMode
    ? (env.get("FRAMNA_DOCS_PROJECT_CONFIGURATION_FILENAME") || ".framna-docs.yml")
    : env.getOrThrow("FRAMNA_DOCS_PROJECT_CONFIGURATION_FILENAME"),
  encryptionService: encryptionService,
  remoteConfigEncoder: remoteConfigEncoder
})

export const logOutHandler = new ErrorIgnoringLogOutHandler(
  new CompositeLogOutHandler([
    new UserDataCleanUpLogOutHandler(session, projectUserDataRepository),
    new UserDataCleanUpLogOutHandler(session, projectListUserDataRepository)
  ])
)

const webhookSecret = isMockMode
  ? (env.get("GITHUB_WEBHOOK_SECRET") || "mock-secret")
  : env.getOrThrow("GITHUB_WEBHOOK_SECRET")

export const gitHubHookHandler = new GitHubHookHandler({
  secret: webhookSecret,
  pullRequestEventHandler: new FilteringPullRequestEventHandler({
    filter: new RepositoryNameEventFilter({
      allowlist: listFromCommaSeparatedString(env.get("GITHUB_WEBHOK_REPOSITORY_ALLOWLIST")),
      disallowlist: listFromCommaSeparatedString(env.get("GITHUB_WEBHOK_REPOSITORY_DISALLOWLIST"))
    }),
    eventHandler: new PostCommentPullRequestEventHandler({
      pullRequestCommenter: new PullRequestCommenter({
        siteName: isMockMode
          ? (env.get("FRAMNA_DOCS_TITLE") || "Local Dev")
          : env.getOrThrow("FRAMNA_DOCS_TITLE"),
        domain: isMockMode
          ? (env.get("FRAMNA_DOCS_BASE_URL") || "http://localhost:3000")
          : env.getOrThrow("FRAMNA_DOCS_BASE_URL"),
        repositoryNameSuffix: isMockMode
          ? (env.get("REPOSITORY_NAME_SUFFIX") || "-openapi")
          : env.getOrThrow("REPOSITORY_NAME_SUFFIX"),
        projectConfigurationFilename: isMockMode
          ? (env.get("FRAMNA_DOCS_PROJECT_CONFIGURATION_FILENAME") || ".framna-docs.yml")
          : env.getOrThrow("FRAMNA_DOCS_PROJECT_CONFIGURATION_FILENAME"),
        gitHubAppId: isMockMode ? "0" : env.getOrThrow("GITHUB_APP_ID"),
        gitHubClient
      })
    })
  })
})

export const diffCalculator: IOasDiffCalculator = new CachingOasDiffCalculator({
  calculator: new OasDiffCalculator(userGitHubClient),
  gitHubClient: userGitHubClient,
  store: new RedisKeyValueStore(env.getOrThrow("REDIS_URL"))
})
