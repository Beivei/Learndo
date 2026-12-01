// Display labels only. Wire statuses and permission checks retain their exact values.
export function requestLabel(status: string) {
  const labels: Record<string, string> = { Pending: 'Waiting for the President', NeedsReview: 'Approved · review subjects to join', Approved: 'Admission approved', Rejected: 'Request rejected', Expired: 'Request expired', Withdrawn: 'Request cancelled', JoinedDirectly: 'Joined without overflow approval', Member: 'You have joined. Open the section.' };
  return labels[status] ?? 'Request changed. Refresh to see the latest status.';
}
export function roleLabel(role: string) { return role === 'VicePresident' ? 'Vice President' : role; }
export function proposalLabel(action: string, kind: string) {
  return `${action === 'add' ? 'Add' : action === 'edit' ? 'Edit' : action === 'delete' ? 'Remove' : 'Review'} ${kind === 'task' ? 'assignment' : kind === 'meet' ? 'meeting link' : 'study material'}`;
}
