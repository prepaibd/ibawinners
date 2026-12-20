/**
 * Backwards-compatible re-exports of the unified FastAPI HTTP client.
 */
export {
  API_PUBLIC_URL as API_BASE_URL,
  ApiError,
  apiDelete,
  apiGet,
  apiPatch,
  apiPost,
  apiPut,
  apiRequest,
} from "./http";

export const USE_MOCK = false;
