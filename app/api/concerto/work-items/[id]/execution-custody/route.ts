import {executionHandlers} from '@/lib/observatory/execution-defaults';
// Read-only reconciliation; never replays a mutation.
export const POST=executionHandlers.POST_CUSTODY;
