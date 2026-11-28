export type ApiTargetCheck = { ok: true; apiUrl: string; port: number } | { ok: false; reason: string };

export interface ApiTargetInput {
  project: string;
  composePortOutput: string;
  apiUrl?: string;
}

const LOOPBACK_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
const PUBLISHED_ADDRESS = /^(\[[0-9a-fA-F:]+\]|[0-9.]+):(\d{1,5})$/;

function isValidPort(port: number): boolean {
  return Number.isInteger(port) && port >= 1 && port <= 65535;
}

// `docker compose port` prints one host:port line per bound address (IPv4 and IPv6 both appear).
function parsePublishedPort(output: string): number | undefined {
  const lines = output
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
  if (lines.length === 0) return undefined;

  let publishedPort: number | undefined;
  for (const line of lines) {
    const match = PUBLISHED_ADDRESS.exec(line);
    if (!match) return undefined;
    const port = Number(match[2]);
    if (!isValidPort(port)) return undefined;
    if (publishedPort !== undefined && publishedPort !== port) return undefined;
    publishedPort = port;
  }
  return publishedPort;
}

function portOfUrl(url: URL): number {
  if (url.port !== '') return Number(url.port);
  return url.protocol === 'https:' ? 443 : 80;
}

export function checkApiTarget(input: ApiTargetInput): ApiTargetCheck {
  const { project, composePortOutput } = input;
  const publishedPort = parsePublishedPort(composePortOutput);
  if (publishedPort === undefined) {
    return {
      ok: false,
      reason:
        `Refusing to run: could not read the API port that compose project "${project}" publishes ` +
        `(docker compose -p ${project} port api 3001 printed "${composePortOutput.trim()}"). ` +
        `Start that project, or set COMPOSE_PROJECT to the project that is running.`,
    };
  }

  if (input.apiUrl === undefined || input.apiUrl.trim() === '') {
    return { ok: true, apiUrl: `http://localhost:${publishedPort}`, port: publishedPort };
  }

  const requestedUrl = input.apiUrl.trim().replace(/\/$/, '');
  let url: URL;
  try {
    url = new URL(requestedUrl);
  } catch {
    return { ok: false, reason: `Refusing to run: API_URL "${input.apiUrl}" is not a valid URL.` };
  }

  const isHttp = url.protocol === 'http:' || url.protocol === 'https:';
  if (!isHttp || !LOOPBACK_HOSTS.includes(url.hostname) || url.username !== '' || url.password !== '') {
    return {
      ok: false,
      reason:
        `Refusing to run: API_URL "${input.apiUrl}" is not a plain loopback address ` +
        `(localhost, 127.0.0.1 or [::1]), so it may not be the stack of compose project "${project}". ` +
        `Unset API_URL to use http://localhost:${publishedPort}.`,
    };
  }

  const urlPort = portOfUrl(url);
  if (urlPort !== publishedPort) {
    return {
      ok: false,
      reason:
        `Refusing to run: API_URL "${input.apiUrl}" uses port ${urlPort}, but compose project "${project}" ` +
        `(the one whose worker was checked for LLM_PROVIDER=fake) publishes the API on port ${publishedPort}. ` +
        `Set API_URL=http://localhost:${publishedPort}, or point COMPOSE_PROJECT at the stack that owns port ${urlPort}.`,
    };
  }

  return { ok: true, apiUrl: requestedUrl, port: publishedPort };
}
