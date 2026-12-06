import type {
  CreateRobotRequest,
  FieldErrors,
  ProblemDetails,
  Robot,
  UpdateRobotRequest,
} from "./types";

const BASE_URL = "/api/robots";

/** Error thrown for any non-2xx response or network failure. */
export class ApiError extends Error {
  readonly status: number;
  readonly fieldErrors: FieldErrors;

  constructor(message: string, status: number, fieldErrors: FieldErrors = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

/**
 * Normalizes ProblemDetails error keys to camelCase field names so they can be
 * matched against form fields. "Name" -> "name", "$.operatingTemperature" ->
 * "operatingTemperature", "OperatingTemperature" -> "operatingTemperature".
 */
export function normalizeFieldErrors(
  errors: Record<string, string[]> | undefined
): FieldErrors {
  const result: FieldErrors = {};
  if (!errors) return result;
  for (const [rawKey, messages] of Object.entries(errors)) {
    const key =
      rawKey
        .replace(/^\$\.?/, "")
        .split(".")
        .pop() ?? rawKey;
    const normalized =
      key.length > 0 ? key[0].toLowerCase() + key.slice(1) : key;
    result[normalized] = [...(result[normalized] ?? []), ...messages];
  }
  return result;
}

async function toApiError(response: Response): Promise<ApiError> {
  let problem: ProblemDetails | undefined;
  try {
    const text = await response.text();
    problem = text ? (JSON.parse(text) as ProblemDetails) : undefined;
  } catch {
    problem = undefined;
  }
  const message =
    problem?.detail ??
    problem?.title ??
    `Request failed with status ${response.status}`;
  return new ApiError(
    message,
    response.status,
    normalizeFieldErrors(problem?.errors)
  );
}

async function request(path: string, init?: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      ...init,
      headers: {
        Accept: "application/json",
        ...(init?.body !== undefined
          ? { "Content-Type": "application/json" }
          : {}),
        ...init?.headers,
      },
    });
  } catch {
    throw new ApiError("Unable to reach the server. Is the API running?", 0);
  }
  if (!response.ok) throw await toApiError(response);
  return response;
}

function jsonBody(body: unknown): RequestInit["body"] {
  return JSON.stringify(body);
}

export const robotsClient = {
  async getAll(): Promise<Robot[]> {
    const response = await request("", { method: "GET" });
    return (await response.json()) as Robot[];
  },

  async create(robot: CreateRobotRequest): Promise<Robot> {
    const response = await request("", {
      method: "POST",
      body: jsonBody(robot),
    });
    return (await response.json()) as Robot;
  },

  async update(id: number, robot: UpdateRobotRequest): Promise<void> {
    await request(`/${id}`, { method: "PUT", body: jsonBody(robot) });
  },

  async setStatus(id: number, isOnline: boolean): Promise<void> {
    await request(`/${id}/status`, {
      method: "PATCH",
      body: jsonBody({ isOnline }),
    });
  },

  async remove(id: number): Promise<void> {
    await request(`/${id}`, { method: "DELETE" });
  },
};

export type RobotsClient = typeof robotsClient;
