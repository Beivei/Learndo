import type { PropsWithChildren } from 'react';
import { StyleSheet, View } from 'react-native';
import { Feedback } from '../../components/ui';
import { space } from '../../theme/ui-tokens';
import type { TaskNotice } from './feedback';

// Feedback is a normal-flow sibling of the scroll region, above the bottom navigation.
export function TaskListArea({ children, notice, onDismiss }: PropsWithChildren<{ notice: TaskNotice | null; onDismiss(): void }>) {
  return <View style={styles.fill} testID="task-list-area">
    {children}
    {notice && <View key={notice.id} style={styles.feedback} testID="task-feedback-region">
      <Feedback message={notice.message} error={notice.kind === 'error'} onDismiss={onDismiss} />
    </View>}
  </View>;
}

const styles = StyleSheet.create({ fill: { flex: 1 }, feedback: { marginTop: space.sm } });
