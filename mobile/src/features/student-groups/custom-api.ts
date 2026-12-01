import { isGroupAttachment, parseAttachmentContent } from './attachment-model';
import type { AttachmentUpload, GroupAttachment } from './attachment-model';
import { isObject, isUtc, studentTransport } from '../student-services/http';
import type { AuthorizedRequest } from '../student-services/http';
import { knownAppearance } from '../student-profile/catalog';
import type { Appearance } from '../student-profile/catalog';
export interface GroupSummary { id: number; name: string; role: string; memberCount: number; taskCount?: number; waitingCount?: number }
export interface GroupMember { userId: number; name: string; role: string; joinedAt: string; appearance?: Appearance }
export interface Contribution { assignmentId: number; userId: number; name: string; completedAt: string | null }
export interface GroupTask { id: number; title: string; description: string | null; dueAt: string | null; dueTimeIsDefault: boolean; priority: 'normal' | 'high'; version: number; createdByUserId: number | null; canManage: boolean; isComplete: boolean; assignees: Contribution[]; attachments?: GroupAttachment[] }
export interface CustomGroup { id: number; name: string; ownerUserId: number; description?: string | null; joinCode: string; members: GroupMember[]; tasks: GroupTask[]; notice: string | null }
const id = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) > 0;
export function parseGroupList(v: unknown): GroupSummary[] { if (!Array.isArray(v) || !v.every(g => isObject(g) && id(g.id) && typeof g.name === 'string' && ['Owner', 'Member'].includes(String(g.role)) && id(g.memberCount) && [g.taskCount, g.waitingCount].every(n => n === undefined || Number.isSafeInteger(n) && (n as number) >= 0))) throw Error('Invalid group list'); return v; }
export function parseCustomGroup(v: unknown): CustomGroup {
 if (!isObject(v) || !id(v.id) || !id(v.ownerUserId) || typeof v.name !== 'string' || (v.description != null && typeof v.description !== 'string') || typeof v.joinCode !== 'string' || !/^[A-F0-9]{12}$/.test(v.joinCode)
 || !Array.isArray(v.members) || !v.members.every(m => isObject(m) && id(m.userId) && typeof m.name === 'string' && ['Owner', 'Member'].includes(String(m.role)) && isUtc(m.joinedAt) && (m.appearance === undefined || knownAppearance(m.appearance)))
 || !Array.isArray(v.tasks) || !v.tasks.every(t => isObject(t) && id(t.id) && id(t.version) && typeof t.title === 'string' && (t.description === null || typeof t.description === 'string') && (isUtc(t.dueAt) || t.dueAt === null && t.dueTimeIsDefault === false)
 && typeof t.dueTimeIsDefault === 'boolean' && ['normal', 'high'].includes(String(t.priority)) && typeof t.canManage === 'boolean' && typeof t.isComplete === 'boolean' && (t.createdByUserId === null || id(t.createdByUserId))
 && (t.attachments === undefined || Array.isArray(t.attachments) && t.attachments.length <= 20 && t.attachments.every(isGroupAttachment))
 && Array.isArray(t.assignees) && t.assignees.every(a => isObject(a) && id(a.assignmentId) && id(a.userId) && typeof a.name === 'string' && (a.completedAt === null || isUtc(a.completedAt))))) throw Error('Invalid group');
 return v as unknown as CustomGroup;
}
export interface SharedTaskInput { title: string; description: string; dueAt: string | null; dueTimeIsDefault: boolean; priority: string; assigneeUserIds: number[]; version: number }
export function createCustomGroupsApi(base: string, authorize: AuthorizedRequest, send: typeof fetch = fetch) {
 const request = studentTransport(base, authorize, {
   invalid_group_attachment: 'Choose a supported file up to 5 MiB or enter a valid HTTPS link.',
   group_attachment_limit: 'This task has reached its attachment limit.',
   group_attachment_unavailable: 'This attachment is no longer available.', group_unavailable: 'You no longer have access to this group.', group_code_unavailable: "This code isn't valid or is no longer available.", group_operation_known: 'Check status for this change.', group_changed: 'This task or membership changed. Refresh and review it again.', invalid_group: 'Check the name, deadline and selected current members.', group_owner_required: 'Only the current owner can do that.', group_task_owner: 'Only the creator or owner can edit or delete this task.', group_owner_leave: 'The owner cannot leave the group.', too_many_requests: 'Too many invitation attempts. Please wait a minute.' }, send, { 'X-LearnDO-Optional-Group-Deadlines': '1' });
 const g = (n: number) => { if (!id(n)) throw Error('Invalid group'); return '/custom-groups/' + n; };
 return {
  attachment: (n: number, task: number, attachment: number) => {
    if (!id(task) || !id(attachment)) throw Error('Invalid attachment');
    return request(g(n) + '/tasks/' + task + '/attachments/' + attachment, 'GET', parseAttachmentContent, undefined, undefined, 7_005_000);
  },
  addAttachments: (n: number, task: number, items: AttachmentUpload[], op: string) => {
    if (!id(task)) throw Error('Invalid task');
    return request(g(n) + '/tasks/' + task + '/attachments', 'POST', parseCustomGroup, { items }, op);
  },
  list: () => request('/custom-groups', 'GET', parseGroupList),
  read: (n: number) => request(g(n), 'GET', parseCustomGroup),
  status: (op: string) => request('/custom-groups/operations/' + op, 'GET', parseOperation),
  create: (name: string, description: string, op: string) => request('/custom-groups', 'POST', parseCustomGroup, { name, description }, op),
  join: (code: string, op: string) => request('/custom-groups/join', 'POST', parseCustomGroup, { code }, op),
  rename: (n: number, name: string, description: string, op: string) => request(g(n), 'PUT', parseCustomGroup, { name, description }, op),
  removeMember: (n: number, userId: number, op: string) => request(g(n) + '/remove', 'POST', parseCustomGroup, { userId }, op),
  leave: (n: number, op: string) => request(g(n) + '/leave', 'POST', parseGroupList, undefined, op),
  remove: (n: number, op: string) => request(g(n), 'DELETE', parseGroupList, undefined, op),
  saveTask: (n: number, task: number | null, input: SharedTaskInput, op?: string) => request(g(n) + '/tasks' + (task ? '/' + task : ''), task ? 'PUT' : 'POST', parseCustomGroup, input, op),
  deleteTask: (n: number, task: GroupTask, op?: string) => request(g(n) + '/tasks/' + task.id + '/delete', 'POST', parseCustomGroup, { version: task.version }, op),
  complete: (n: number, task: number, assignmentId: number, completed: boolean, op?: string) => request(g(n) + '/tasks/' + task + '/completion', 'POST', parseCustomGroup, { assignmentId, completed }, op),
 };
}
function parseOperation(value: unknown): { status: 'unknown' } | { status: 'committed'; groupId: number | null } {
 if (!isObject(value)) throw Error('Invalid operation status');
 if (value.status === 'unknown') return { status: 'unknown' };
 if (value.status === 'committed' && (value.groupId === null || id(value.groupId))) return { status: 'committed', groupId: value.groupId };
 throw Error('Invalid operation status');
}
