import { AuthError, requireLearner, type CurrentUser } from "@/lib/auth";

type ApiLearnerResult =
  | { ok: true; user: CurrentUser }
  | { ok: false; response: Response };

export async function apiLearner(): Promise<ApiLearnerResult> {
  try {
    return { ok: true, user: await requireLearner() };
  } catch (error) {
    if (!(error instanceof AuthError)) throw error;
    const status = error.code === "UNAUTHENTICATED" ? 401 : 403;
    return {
      ok: false,
      response: Response.json(
        { error: error.message },
        { status, headers: { "Cache-Control": "no-store" } },
      ),
    };
  }
}
