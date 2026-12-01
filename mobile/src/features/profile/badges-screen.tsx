import { badgeGroups } from './model';
import { Card, Copy, Line, ProfilePage } from './profile-ui';

export function BadgesScreen() {
  return <ProfilePage title="Badge Collection" subtitle="Milestones to work toward. Always earned, never sold.">
    <Card title="Learner"><Line label="Default badge" value="Equipped · Free" /><Copy>Available to everyone without claiming. No other earned or claimed badge is verified in this local demo.</Copy></Card>
    <Card title="Achievement progress — Coming with backend"><Copy>The approved collection is shown below. Eligibility, free manual claims, equipment and locked status need verified history. These are not earned badges or live progress.</Copy><Copy>Claimed streak badges can temporarily lock when the current streak falls below their requirement. Task, Focus, weekly and on-time badges remain earned after claiming. Returning eligibility never automatically equips a badge.</Copy></Card>
    {badgeGroups.map(group => <Card key={group.title} title={group.title}>{group.tiers.map(([count, name]) => <Line key={name} label={name} value={`${count} ${group.unit}`} />)}<Copy>Coming with backend · No purchase or claim in the demo</Copy></Card>)}
  </ProfilePage>;
}
