import { demoApi } from './demo';
import { httpApi } from './http';
import type { SupportApi } from './types';

/** `__DEMO__` is a build-time constant, so the unused implementation is tree-shaken away. */
export const api: SupportApi = __DEMO__ ? demoApi : httpApi;
export { ApiError } from './types';
export type { DocSummary, Insights } from './types';
