export const mondayBoardAccessQuery = "query ($board: ID!) { boards(ids: [$board], hierarchy_types: [classic, multi_level]) { id name access_level groups { id title } } }";

const MONDAY_API_URL = "https://api.monday.com/v2";

type MondayResponse<T> = {
  data?: T;
  errors?: Array<{
    message: string;
    extensions?: { code?: string };
  }>;
  extensions?: { request_id?: string };
};

export class MondayRequestError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string, readonly requestId?: string) {
    super(message);
    this.name = "MondayRequestError";
  }
}

export async function mondayRequest<T>(
  query: string,
  variables: Record<string, unknown> = {},
  options?: { idempotencyKey?: string; signal?: AbortSignal },
): Promise<T> {
  const token = process.env.MONDAY_API_TOKEN;

  if (!token) {
    throw new Error("Falta MONDAY_API_TOKEN");
  }

  const response = await fetch(MONDAY_API_URL, {
    method: "POST",
    headers: {
      Authorization: token,
      "Content-Type": "application/json",
      "API-Version": "2026-07",
      ...(options?.idempotencyKey ? { "Idempotency-Key": options.idempotencyKey } : {}),
    },
    body: JSON.stringify({
      query,
      variables,
    }),
    cache: "no-store",
    signal: options?.signal,
  });

  const result = await response.json().catch(() => null) as MondayResponse<T> | null;
  const requestId = result?.extensions?.request_id ?? response.headers.get("x-request-id") ?? undefined;

  if (!response.ok || result?.errors?.length || !result?.data) {
    const message =
      result?.errors?.map((error) => error.message).join(", ") ||
      `Monday respondió con HTTP ${response.status}`;

    throw new MondayRequestError(
      message.replaceAll(token, "[credencial omitida]"),
      response.status,
      result?.errors?.[0]?.extensions?.code,
      requestId,
    );
  }

  return result.data;
}