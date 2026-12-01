import { AuthError } from '../auth/contracts';
import type { TaskInput, TaskRecord } from '../tasks/model';
export interface RewardReset { currentTime:string; pendingTime:string|null; effectiveAt:string|null }
export interface Workspace { rewardReset?: RewardReset | null; tasks: TaskRecord[]; pointsBalance: number; taskPointsThisPeriod: number; rewardDate: string; serverNow: string; notice: string | null }
type Authorized = <T>(send: (token: string) => Promise<T>) => Promise<T>;
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const timestamp = (v: unknown) => typeof v === 'string' && v.endsWith('Z') && Number.isFinite(Date.parse(v));
export function parseWorkspace(value: unknown): Workspace {
  if (!object(value) || !Array.isArray(value.tasks) || !Number.isSafeInteger(value.pointsBalance)
    || !Number.isSafeInteger(value.taskPointsThisPeriod) || (value.taskPointsThisPeriod as number) < 0 || (value.taskPointsThisPeriod as number) > 200
    || typeof value.rewardDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.rewardDate) || !timestamp(value.serverNow)
    || !(value.notice === null || typeof value.notice === 'string')) throw new AuthError('invalid_tasks', 'LearnDO returned an unexpected task list. Please refresh.');
  const ids = new Set<string>();
  for (const task of value.tasks) {
    if (!object(task) || typeof task.id !== 'string' || !/^((custom|section):)?[1-9]\d*$/.test(task.id) || ids.has(task.id)
      || typeof task.title !== 'string' || !task.title.trim() || !['normal', 'high'].includes(String(task.priority))
      || !['pending', 'inProgress', 'completed'].includes(String(task.status)) || typeof task.timeZone !== 'string'
      || !(task.dueAt === null
        ? task.id.startsWith('custom:') && task.originalDueAt === null && task.originalDueWeekStart === null && task.dueTimeIsDefault === false
        : timestamp(task.dueAt) && timestamp(task.originalDueAt) && typeof task.originalDueWeekStart === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(task.originalDueWeekStart))
      || !timestamp(task.createdAt) || !timestamp(task.updatedAt)
      || typeof task.dueTimeIsDefault !== 'boolean' || task.deletedAt !== null
      || !(task.completedAt === null || timestamp(task.completedAt))
      || !['description', 'subjectCode', 'subjectName'].every(key => task[key] === null || typeof task[key] === 'string'))
      throw new AuthError('invalid_tasks', 'LearnDO returned an unexpected task. Please refresh.');
    if (task.id.includes(':') ? !object(task.sharedSource) || task.sharedSource.kind !== task.id.split(':')[0] || !Number.isSafeInteger(task.sharedSource.groupId) || (task.sharedSource.groupId as number) < 1 || !Number.isSafeInteger(task.sharedSource.assignmentId) || (task.sharedSource.assignmentId as number) < 1 || typeof task.sharedSource.groupName !== 'string' : task.sharedSource != null)
      throw new AuthError('invalid_tasks', 'LearnDO returned an unexpected shared task. Please refresh.');
    ids.add(task.id);
  }
  // Older servers omit this optional read projection. Never derive a reset time from the phone.
  const reset = value.rewardReset;
  const time = (t:unknown) => typeof t === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(t);
  if (reset != null && (!object(reset) || !time(reset.currentTime) ||
    !(reset.pendingTime === null && reset.effectiveAt === null || time(reset.pendingTime) && timestamp(reset.effectiveAt)))) {
    return { ...value, rewardReset: null } as unknown as Workspace;
  }
  return value as unknown as Workspace;
}
export function createStudentTasksApi(baseUrl: string, authorize: Authorized, send: typeof fetch = fetch) {
  const base = new URL(baseUrl);
  if (base.protocol !== 'https:' || base.username || base.password || base.pathname !== '/' || base.search || base.hash) throw Error('A trusted HTTPS backend is required.');
  async function request(path: string, method: string, input?: object) {
    return authorize(async token => {
      const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 35_000);
      try {
        const response = await send(base.origin + '/api/tasks' + path, { method, headers: { Accept: 'application/json', Authorization: 'Bearer ' + token, 'X-LearnDO-Linked-Tasks': '1', 'X-LearnDO-Optional-Group-Deadlines': '1',
          ...(input ? { 'Content-Type': 'application/json' } : {}) }, body: input ? JSON.stringify(input) : undefined,
          cache: 'no-store', credentials: 'omit', redirect: 'error', signal: controller.signal });
        if (response.status === 401) throw new AuthError('invalid_session', 'Your session ended. Please sign in again.', 401);
        const raw = await response.text(); if (raw.length > 2_000_000) throw new AuthError('invalid_tasks', 'Your task list could not be read. Please refresh.');
        let data: unknown; try { data = JSON.parse(raw); } catch { throw new AuthError('invalid_tasks', 'LearnDO returned an unexpected response. Please refresh.'); }
        if (!response.ok) {
          const messages: Record<string, string> = { invalid_task: 'Please check the task fields and date, then try again.', task_unavailable: 'This task is no longer available. Refresh your list.',
            task_history_unavailable: 'This task’s reward history needs checking. No extra reward was granted.', invalid_session: 'Your session ended. Please sign in again.' };
          const code = object(data) && typeof data.code === 'string' ? data.code : 'tasks_unavailable';
          throw new AuthError(code, messages[code] ?? 'Tasks could not be confirmed. Reconnect and refresh before trying again.', response.status);
        }
        return parseWorkspace(data);
      } catch (e) { if (e instanceof AuthError) throw e; throw new AuthError('network', 'Cannot reach LearnDO securely. Reconnect and refresh before trying again.'); }
      finally { clearTimeout(timer); }
    });
  }
  const idPath = (id: string) => { if (!/^[1-9]\d*$/.test(id)) throw Error('Invalid task.'); return '/' + id; };
  return { list: () => request('', 'GET'), create: (input: TaskInput) => request('', 'POST', input),
    update: (id: string, input: TaskInput) => request(idPath(id), 'PUT', input),
    complete: (id: string, completed: boolean, shared?: TaskRecord['sharedSource']) => shared?.kind === 'custom'
      ? request('/custom/' + shared.groupId + '/' + id.replace(/^custom:/, '') + '/completion', 'POST', { completed, assignmentId: shared.assignmentId })
      : shared?.kind === 'section' ? request('/section/' + shared.groupId + '/' + shared.assignmentId + '/' + id.replace(/^section:/, '') + '/completion', 'POST', { completed })
      : request(idPath(id) + '/completion', 'POST', { completed }),
    remove: (id: string) => request(idPath(id), 'DELETE') };
}
