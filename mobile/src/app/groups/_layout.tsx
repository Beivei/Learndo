import { Stack } from 'expo-router';
import { GroupsProvider } from '../../features/groups/groups-provider';
export default function GroupsLayout() { return <GroupsProvider><Stack screenOptions={{ headerShown: false }} /></GroupsProvider>; }
