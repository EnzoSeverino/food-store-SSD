/**
 * App-level entry point for post-session navigation. The pure helpers live in
 * `shared/lib` so features and pages can use them without importing `app`.
 */
export { postAuthPath, safeRedirectPath } from '@/shared/lib/redirect'
