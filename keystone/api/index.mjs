// Vercel function entry. The real handler is bundled at build time (bun run build:api)
// into server/handler.mjs; this thin wrapper only exists so Vercel detects the function.
export {
  GET,
  POST,
  PUT,
  PATCH,
  DELETE,
  OPTIONS,
} from "../server/handler.mjs";
