import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const profileDir = dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(await readFile(resolve(profileDir, 'config.json'), 'utf8'));
const token = process.env.GITHUB_TOKEN;

if (!token) {
  console.log('GITHUB_TOKEN is not set; skipping GitHub data fetch.');
  process.exit(0);
}

const today = new Date();
const from = new Date(today);
from.setUTCFullYear(from.getUTCFullYear() - 1);

const query = `
  query ProfileData($login: String!, $from: DateTime!, $to: DateTime!) {
    user(login: $login) {
      login
      name
      avatarUrl
      url
      location
      followers { totalCount }
      contributionsCollection(from: $from, to: $to) {
        totalCommitContributions
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays {
              date
              contributionCount
              weekday
            }
          }
        }
      }
      pullRequests(first: 1) { totalCount }
      issues(first: 1) { totalCount }
      repositories(
        first: 100
        ownerAffiliations: OWNER
        isFork: false
        orderBy: { field: PUSHED_AT, direction: DESC }
      ) {
        totalCount
        nodes {
          name
          url
          description
          stargazerCount
          primaryLanguage { name }
          languages(first: 20, orderBy: { field: SIZE, direction: DESC }) {
            edges {
              size
              node { name }
            }
          }
          defaultBranchRef {
            target {
              ... on Commit {
                history(first: 5) {
                  nodes {
                    oid
                    messageHeadline
                    committedDate
                  }
                }
              }
            }
          }
        }
      }
    }
  }
`;

const response = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    'User-Agent': 'profile-cards-generator'
  },
  body: JSON.stringify({
    query,
    variables: {
      login: config.username,
      from: from.toISOString(),
      to: today.toISOString()
    }
  })
});

if (!response.ok) {
  throw new Error(`GitHub GraphQL request failed (${response.status} ${response.statusText}).`);
}

const result = await response.json();
if (result.errors?.length) {
  throw new Error(`GitHub GraphQL error: ${result.errors.map((error) => error.message).join('; ')}`);
}

const user = result.data?.user;
if (!user) {
  throw new Error(`GitHub user "${config.username}" was not found or is not accessible.`);
}

const languages = new Map();
const commits = [];
for (const repository of user.repositories.nodes) {
  for (const { size, node } of repository.languages.edges) {
    languages.set(node.name, (languages.get(node.name) ?? 0) + size);
  }
  for (const commit of repository.defaultBranchRef?.target?.history?.nodes ?? []) {
    commits.push({
      repository: repository.name,
      oid: commit.oid,
      message: commit.messageHeadline,
      date: commit.committedDate
    });
  }
}

commits.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
const days = user.contributionsCollection.contributionCalendar.weeks.flatMap(
  (week) => week.contributionDays
);
const languageBytes = [...languages.entries()]
  .map(([name, bytes]) => ({ name, bytes }))
  .sort((a, b) => b.bytes - a.bytes);

const data = {
  fetchedAt: today.toISOString(),
  sample: false,
  user: {
    login: user.login,
    name: user.name,
    avatarUrl: user.avatarUrl,
    url: user.url,
    location: user.location,
    followers: user.followers.totalCount
  },
  stats: {
    commits: user.contributionsCollection.totalCommitContributions,
    pullRequests: user.pullRequests.totalCount,
    issues: user.issues.totalCount,
    stars: user.repositories.nodes.reduce((total, repo) => total + repo.stargazerCount, 0),
    repositories: user.repositories.totalCount
  },
  contributions: {
    total: user.contributionsCollection.contributionCalendar.totalContributions,
    days
  },
  languages: languageBytes,
  repositories: user.repositories.nodes.map((repository) => ({
    name: repository.name,
    url: repository.url,
    description: repository.description,
    stars: repository.stargazerCount,
    language: repository.primaryLanguage?.name ?? null
  })),
  commitsRecent: commits.slice(0, 25)
};

const outputPath = resolve(profileDir, 'data/github.json');
await mkdir(dirname(outputPath), { recursive: true });
await writeFile(outputPath, `${JSON.stringify(data, null, 2)}\n`);
console.log(`Saved public GitHub data to ${outputPath}`);
