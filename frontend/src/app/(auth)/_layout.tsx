import { Stack } from 'expo-router';
import { screenTransitions } from '@/components/motion';
import { colors } from '@/theme';

export default function AuthLayout() {
  return <Stack screenOptions={{ headerShown: false, ...screenTransitions.push, contentStyle: { backgroundColor: colors.bg } }} />;
}
